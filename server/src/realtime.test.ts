import assert from "node:assert/strict";
import { createServer } from "node:http";
import { describe, it } from "node:test";
import { io as client, type Socket } from "socket.io-client";
import { parseEnvironment } from "./config/env.js";
import { Membership } from "./models/membership.js";
import { Session } from "./models/session.js";
import { Ticket } from "./models/ticket.js";
import { User } from "./models/user.js";
import {
  attachRealtime,
  closeRealtime,
  emitMessage,
  revokeSessionSockets,
  runSocketOperation,
} from "./realtime.js";
import { hashToken } from "./utils/security.js";

describe("Socket.IO failure containment", () => {
  it("reports a fixed event and fails closed without logging error details", async (context) => {
    const original = console.error;
    context.after(() => {
      console.error = original;
    });
    const logs: string[] = [];
    console.error = (value?: unknown) => logs.push(String(value));
    let failedClosed = false;

    await runSocketOperation(
      "socket_ticket_subscription_failed",
      async () => {
        throw new Error("mongodb://username:password@example.invalid");
      },
      () => {
        failedClosed = true;
      },
    );

    assert.equal(failedClosed, true);
    assert.equal(logs.length, 1);
    assert.match(logs[0]!, /socket_ticket_subscription_failed/);
    assert.doesNotMatch(logs[0]!, /username|password|mongodb/);
  });

  it("does not invoke the failure path after a successful operation", async () => {
    let failedClosed = false;
    await runSocketOperation(
      "socket_session_validation_failed",
      async () => undefined,
      () => {
        failedClosed = true;
      },
    );
    assert.equal(failedClosed, false);
  });

  it("enforces authenticated rooms and separates public and staff delivery", async () => {
    type Find = (filter: Record<string, unknown>) => Promise<unknown>;
    const sessionModel = Session as unknown as { findOne: Find };
    const userModel = User as unknown as { findOne: Find };
    const membershipModel = Membership as unknown as { findOne: Find };
    const ticketModel = Ticket as unknown as { findOne: Find };
    const originals = {
      session: sessionModel.findOne,
      user: userModel.findOne,
      membership: membershipModel.findOne,
      ticket: ticketModel.findOne,
    };
    const secret = "realtime-test-session-secret-over-32-characters";
    const workspaceId = "100000000000000000000001";
    const otherWorkspaceId = "100000000000000000000002";
    const ticketId = "200000000000000000000001";
    const identities = {
      admin: {
        token: "admin-token",
        userId: "300000000000000000000001",
        sessionId: "400000000000000000000001",
        role: "admin",
        membershipId: "500000000000000000000001",
      },
      agent: {
        token: "agent-token",
        userId: "300000000000000000000002",
        sessionId: "400000000000000000000002",
        role: "agent",
        membershipId: "500000000000000000000002",
      },
      customer: {
        token: "customer-token",
        userId: "300000000000000000000003",
        sessionId: "400000000000000000000003",
        role: "customer",
        membershipId: "500000000000000000000003",
      },
    } as const;
    const values = Object.values(identities);
    sessionModel.findOne = async (filter) => {
      const value = values.find(
        ({ token }) => hashToken(token, secret) === filter.tokenHash,
      );
      return value ? { userId: value.userId, id: value.sessionId } : null;
    };
    userModel.findOne = async (filter) => {
      const value = values.find(({ userId }) => userId === filter._id);
      return value ? { id: value.userId, status: "active" } : null;
    };
    membershipModel.findOne = async (filter) => {
      const value = values.find(({ userId }) => userId === filter.userId);
      if (
        !value ||
        filter.workspaceId !== workspaceId ||
        (filter.role && filter.role !== value.role)
      )
        return null;
      return { _id: value.membershipId, role: value.role };
    };
    ticketModel.findOne = async (filter) => {
      if (filter._id !== ticketId || filter.workspaceId !== workspaceId)
        return null;
      if (
        filter.assigneeId &&
        filter.assigneeId !== identities.agent.membershipId
      )
        return null;
      if (
        filter.customerId &&
        filter.customerId !== identities.customer.membershipId
      )
        return null;
      return { id: ticketId };
    };

    const server = createServer();
    const environment = parseEnvironment({
      NODE_ENV: "test",
      MONGODB_URI: "mongodb://127.0.0.1/supportdesk_test",
      APP_ORIGIN: "http://127.0.0.1:5173",
      API_ORIGIN: "http://127.0.0.1:4000",
      SESSION_SECRET: secret,
    });
    const sockets: Socket[] = [];
    try {
      attachRealtime(server, environment);
      await new Promise<void>((resolve) =>
        server.listen(0, "127.0.0.1", resolve),
      );
      const address = server.address();
      assert.ok(address && typeof address !== "string");
      const origin = `http://127.0.0.1:${address.port}`;
      const connect = (token?: string) => {
        const socket = client(origin, {
          path: "/api/v1/socket.io",
          transports: ["websocket"],
          forceNew: true,
          reconnection: false,
          ...(token
            ? {
                extraHeaders: {
                  Cookie: `supportdesk_session=${token}`,
                  Origin: environment.APP_ORIGIN,
                },
              }
            : { extraHeaders: { Origin: environment.APP_ORIGIN } }),
        });
        sockets.push(socket);
        return socket;
      };
      const connected = (socket: Socket) =>
        new Promise<void>((resolve, reject) => {
          socket.once("connect", resolve);
          socket.once("connect_error", reject);
        });
      const subscribe = (
        socket: Socket,
        event: "workspace:subscribe" | "ticket:subscribe",
        value: Record<string, string>,
      ) =>
        new Promise<{ ok: boolean }>((resolve) =>
          socket.emit(event, value, resolve),
        );

      await assert.rejects(connected(connect()), /UNAUTHENTICATED/);
      const admin = connect(identities.admin.token);
      const agent = connect(identities.agent.token);
      const customer = connect(identities.customer.token);
      await Promise.all([
        connected(admin),
        connected(agent),
        connected(customer),
      ]);
      assert.deepEqual(
        await subscribe(admin, "workspace:subscribe", { workspaceId }),
        { ok: true },
      );
      assert.deepEqual(
        await subscribe(admin, "workspace:subscribe", {
          workspaceId: otherWorkspaceId,
        }),
        { ok: false },
      );
      assert.deepEqual(
        await subscribe(agent, "workspace:subscribe", { workspaceId }),
        { ok: false },
      );
      for (const socket of [agent, customer])
        assert.deepEqual(
          await subscribe(socket, "ticket:subscribe", {
            workspaceId,
            ticketId,
          }),
          { ok: true },
        );

      const customerPublic = new Promise<unknown>((resolve) =>
        customer.once("message:created", resolve),
      );
      const agentPublic = new Promise<unknown>((resolve) =>
        agent.once("message:created", resolve),
      );
      emitMessage(ticketId, false, { visibility: "public" });
      const publicMessage = {
        ticketId,
        message: { visibility: "public" },
      };
      assert.deepEqual(await customerPublic, publicMessage);
      assert.deepEqual(await agentPublic, publicMessage);
      let customerReceivedInternal = false;
      customer.once("message:created", () => {
        customerReceivedInternal = true;
      });
      const agentInternal = new Promise<unknown>((resolve) =>
        agent.once("message:created", resolve),
      );
      emitMessage(ticketId, true, { visibility: "internal" });
      assert.deepEqual(await agentInternal, {
        ticketId,
        message: { visibility: "internal" },
      });
      await new Promise((resolve) => setTimeout(resolve, 25));
      assert.equal(customerReceivedInternal, false);

      const disconnected = new Promise<void>((resolve) =>
        admin.once("disconnect", () => resolve()),
      );
      revokeSessionSockets(identities.admin.sessionId);
      await disconnected;
    } finally {
      for (const socket of sockets) socket.disconnect();
      closeRealtime();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      sessionModel.findOne = originals.session;
      userModel.findOne = originals.user;
      membershipModel.findOne = originals.membership;
      ticketModel.findOne = originals.ticket;
    }
  });
});
