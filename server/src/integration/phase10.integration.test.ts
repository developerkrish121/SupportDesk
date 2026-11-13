import assert from "node:assert/strict";
import { createServer, type Server as HttpServer } from "node:http";
import { after, before, describe, it } from "node:test";
import dotenv from "dotenv";
import mongoose from "mongoose";
import { io as client, type Socket } from "socket.io-client";
import request from "supertest";
import { createApp } from "../app.js";
import { parseEnvironment } from "../config/env.js";
import { Category } from "../models/category.js";
import { Membership } from "../models/membership.js";
import { Session } from "../models/session.js";
import { Ticket } from "../models/ticket.js";
import { User } from "../models/user.js";
import { Workspace } from "../models/workspace.js";
import { attachRealtime, closeRealtime } from "../realtime.js";
import { hashPassword } from "../utils/security.js";

dotenv.config({ path: ".env", quiet: true });
dotenv.config({ path: ".env.test", override: true, quiet: true });
if (
  process.env.TEST_DATABASE_NAME !== "supportdesk_test" ||
  !process.env.MONGODB_URI
)
  throw new Error("Phase 10 tests require supportdesk_test.");
const uri = new URL(process.env.MONGODB_URI);
uri.pathname = "/supportdesk_test";
const environment = parseEnvironment({
  ...process.env,
  MONGODB_URI: uri.toString(),
});
const password = "StrongPassword123";

describe("Phase 10 real-time integration", { concurrency: false }, () => {
  let server: HttpServer;
  let origin: string;
  let workspace: InstanceType<typeof Workspace>;
  let ticket: InstanceType<typeof Ticket>;
  let customer: Awaited<ReturnType<typeof identity>>;
  let otherCustomer: Awaited<ReturnType<typeof identity>>;
  let agent: Awaited<ReturnType<typeof identity>>;
  let unassigned: Awaited<ReturnType<typeof identity>>;
  const sockets: Socket[] = [];

  async function identity(email: string, role: "admin" | "agent" | "customer") {
    const user = await User.create({
      name: email.split("@")[0],
      email,
      passwordHash: await hashPassword(password),
      emailVerifiedAt: new Date(),
    });
    const membership = await Membership.create({
      workspaceId: workspace._id,
      userId: user._id,
      role,
      status: "active",
    });
    const login = await request(server)
      .post("/api/v1/auth/login")
      .send({ email, password });
    const cookies = login.headers["set-cookie"] as unknown as string[];
    return {
      user,
      membership,
      cookie: cookies.map((value) => value.split(";")[0]).join("; "),
      csrf: login.body.csrfToken as string,
    };
  }

  function connect(cookie?: string) {
    const socket = client(origin, {
      path: "/api/v1/socket.io",
      transports: ["websocket"],
      forceNew: true,
      reconnection: false,
      ...(cookie ? { extraHeaders: { Cookie: cookie } } : {}),
    });
    sockets.push(socket);
    return socket;
  }

  function connected(socket: Socket) {
    return new Promise<void>((resolve, reject) => {
      socket.once("connect", resolve);
      socket.once("connect_error", reject);
    });
  }

  function subscribe(
    socket: Socket,
    membershipWorkspace: string,
    ticketId: string,
  ) {
    return new Promise<{ ok: boolean }>((resolve) =>
      socket.emit(
        "ticket:subscribe",
        { workspaceId: membershipWorkspace, ticketId },
        resolve,
      ),
    );
  }

  before(async () => {
    await mongoose.connect(uri.toString());
    if (mongoose.connection.name !== "supportdesk_test")
      throw new Error("Unsafe database.");
    await Promise.all([
      Ticket.deleteMany({}),
      Category.deleteMany({}),
      Membership.deleteMany({}),
      Workspace.deleteMany({}),
      Session.deleteMany({}),
      User.deleteMany({}),
    ]);
    const seed = await User.create({
      name: "Seed",
      email: "phase10-seed@example.test",
      passwordHash: await hashPassword(password),
      emailVerifiedAt: new Date(),
    });
    workspace = await Workspace.create({
      name: "Phase 10",
      slug: "phase10",
      createdBy: seed._id,
    });
    server = createServer(createApp(environment));
    attachRealtime(server, environment);
    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", resolve),
    );
    const address = server.address();
    if (!address || typeof address === "string")
      throw new Error("Test server failed to listen.");
    origin = `http://127.0.0.1:${address.port}`;
    customer = await identity("phase10-customer@example.test", "customer");
    otherCustomer = await identity("phase10-other@example.test", "customer");
    agent = await identity("phase10-agent@example.test", "agent");
    unassigned = await identity("phase10-unassigned@example.test", "agent");
    const category = await Category.create({
      workspaceId: workspace._id,
      name: "Realtime",
      normalizedName: "realtime",
    });
    ticket = await Ticket.create({
      workspaceId: workspace._id,
      ticketNumber: 1000,
      subject: "Live updates",
      description: "Database-backed real-time authorization.",
      categoryId: category._id,
      customerId: customer.membership._id,
      assigneeId: agent.membership._id,
    });
  });

  after(async () => {
    for (const socket of sockets) socket.disconnect();
    closeRealtime();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    if (mongoose.connection.name !== "supportdesk_test")
      throw new Error("Unsafe cleanup.");
    await Promise.all([
      Ticket.deleteMany({}),
      Category.deleteMany({}),
      Membership.deleteMany({}),
      Workspace.deleteMany({}),
      Session.deleteMany({}),
      User.deleteMany({}),
    ]);
    await mongoose.disconnect();
  });

  it("authenticates sessions and enforces ticket authorization and logout", async () => {
    const anonymous = connect();
    await assert.rejects(connected(anonymous), /UNAUTHENTICATED/);

    const customerSocket = connect(customer.cookie);
    const agentSocket = connect(agent.cookie);
    const otherSocket = connect(otherCustomer.cookie);
    const unassignedSocket = connect(unassigned.cookie);
    await Promise.all([
      connected(customerSocket),
      connected(agentSocket),
      connected(otherSocket),
      connected(unassignedSocket),
    ]);
    assert.equal(
      (await subscribe(customerSocket, workspace.id, ticket.id)).ok,
      true,
    );
    assert.equal(
      (await subscribe(agentSocket, workspace.id, ticket.id)).ok,
      true,
    );
    assert.equal(
      (await subscribe(otherSocket, workspace.id, ticket.id)).ok,
      false,
    );
    assert.equal(
      (await subscribe(unassignedSocket, workspace.id, ticket.id)).ok,
      false,
    );

    const disconnected = new Promise<void>((resolve) =>
      customerSocket.once("disconnect", () => resolve()),
    );
    const logout = await request(server)
      .post("/api/v1/auth/logout")
      .set("Cookie", customer.cookie)
      .set("X-CSRF-Token", customer.csrf);
    assert.equal(logout.status, 204);
    await disconnected;
  });
});
