import type { Server as HttpServer } from "node:http";
import { Server, type Socket } from "socket.io";
import { z } from "zod";
import type { Environment } from "./config/env.js";
import { Membership } from "./models/membership.js";
import { Session } from "./models/session.js";
import { Ticket } from "./models/ticket.js";
import { User } from "./models/user.js";
import { SESSION_COOKIE, sessionSecret } from "./middleware/auth.js";
import { hashToken } from "./utils/security.js";

type Identity = { userId: string; sessionId: string };
let io: Server | undefined;

const userRoom = (id: string) => `user:${id}`;
const sessionRoom = (id: string) => `session:${id}`;
const workspaceRoom = (id: string) => `workspace:${id}`;
const ticketRoom = (id: string, staff = false) =>
  `ticket:${id}:${staff ? "staff" : "public"}`;

function cookie(header: string | undefined, name: string) {
  return header
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`))
    ?.slice(name.length + 1);
}

export async function runSocketOperation(
  event: string,
  operation: () => Promise<void>,
  onFailure: () => void,
): Promise<void> {
  try {
    await operation();
  } catch {
    console.error(JSON.stringify({ level: "error", event }));
    onFailure();
  }
}

async function identity(socket: Socket, environment: Environment) {
  const token = cookie(socket.handshake.headers.cookie, SESSION_COOKIE);
  if (!token) return null;
  const session = await Session.findOne({
    tokenHash: hashToken(decodeURIComponent(token), sessionSecret(environment)),
    revokedAt: null,
    expiresAt: { $gt: new Date() },
  });
  if (!session) return null;
  const user = await User.findOne({ _id: session.userId, status: "active" });
  return user ? { userId: user.id, sessionId: session.id } : null;
}

async function authorizedTicket(
  userId: string,
  workspaceId: string,
  ticketId: string,
) {
  const membership = await Membership.findOne({
    workspaceId,
    userId,
    status: "active",
  });
  if (!membership) return null;
  const scope =
    membership.role === "agent"
      ? { assigneeId: membership._id }
      : membership.role === "customer"
        ? { customerId: membership._id }
        : {};
  const ticket = await Ticket.findOne({ _id: ticketId, workspaceId, ...scope });
  return ticket ? { ticket, membership } : null;
}

export function attachRealtime(server: HttpServer, environment: Environment) {
  io = new Server(server, {
    path: "/api/v1/socket.io",
    cors: { origin: environment.APP_ORIGIN, credentials: true },
    maxHttpBufferSize: 16_384,
    pingInterval: 25_000,
    pingTimeout: 20_000,
  });
  io.use(async (socket, next) => {
    try {
      const authenticated = await identity(socket, environment);
      if (!authenticated) return next(new Error("UNAUTHENTICATED"));
      socket.data.identity = authenticated;
      next();
    } catch {
      next(new Error("UNAUTHENTICATED"));
    }
  });
  io.on("connection", (socket) => {
    const authenticated = socket.data.identity as Identity;
    void socket.join(userRoom(authenticated.userId));
    void socket.join(sessionRoom(authenticated.sessionId));
    let attempts = 0;
    const permit = () => ++attempts <= 30;
    socket.on("workspace:subscribe", (raw, acknowledge) => {
      if (!permit()) return socket.disconnect(true);
      const parsed = z
        .object({ workspaceId: z.string().length(24) })
        .safeParse(raw);
      if (!parsed.success) return acknowledge?.({ ok: false });
      void runSocketOperation(
        "socket_workspace_subscription_failed",
        async () => {
          const membership = await Membership.findOne({
            workspaceId: parsed.data.workspaceId,
            userId: authenticated.userId,
            role: "admin",
            status: "active",
          });
          if (!membership) return acknowledge?.({ ok: false });
          await socket.join(workspaceRoom(parsed.data.workspaceId));
          acknowledge?.({ ok: true });
        },
        () => acknowledge?.({ ok: false }),
      );
    });
    socket.on("ticket:subscribe", (raw, acknowledge) => {
      if (!permit()) return socket.disconnect(true);
      const parsed = z
        .object({
          workspaceId: z.string().length(24),
          ticketId: z.string().length(24),
        })
        .safeParse(raw);
      if (!parsed.success) return acknowledge?.({ ok: false });
      void runSocketOperation(
        "socket_ticket_subscription_failed",
        async () => {
          const access = await authorizedTicket(
            authenticated.userId,
            parsed.data.workspaceId,
            parsed.data.ticketId,
          );
          if (!access) return acknowledge?.({ ok: false });
          await socket.join(ticketRoom(access.ticket.id));
          if (access.membership.role !== "customer")
            await socket.join(ticketRoom(access.ticket.id, true));
          acknowledge?.({ ok: true });
        },
        () => acknowledge?.({ ok: false }),
      );
    });
    socket.on("ticket:unsubscribe", (raw) => {
      const parsed = z
        .object({ ticketId: z.string().length(24) })
        .safeParse(raw);
      if (parsed.success) {
        void socket.leave(ticketRoom(parsed.data.ticketId));
        void socket.leave(ticketRoom(parsed.data.ticketId, true));
      }
    });
    const validation = setInterval(() => {
      void runSocketOperation(
        "socket_session_validation_failed",
        async () => {
          const session = await Session.exists({
            _id: authenticated.sessionId,
            revokedAt: null,
            expiresAt: { $gt: new Date() },
          });
          if (!session) socket.disconnect(true);
        },
        () => socket.disconnect(true),
      );
    }, 60_000);
    validation.unref();
    socket.on("disconnect", () => clearInterval(validation));
  });
  return io;
}

export function closeRealtime() {
  io?.disconnectSockets(true);
  io = undefined;
}

export function emitMessage(
  ticketId: string,
  internal: boolean,
  message: unknown,
) {
  io?.to(ticketRoom(ticketId, internal)).emit("message:created", {
    ticketId,
    message,
  });
}

export async function emitTicket(
  workspaceId: string,
  ticketId: string,
  kind: string,
) {
  io?.to(workspaceRoom(workspaceId))
    .to(ticketRoom(ticketId))
    .emit("ticket:updated", { ticketId, kind });
  try {
    const ticket = await Ticket.findById(ticketId).select(
      "customerId assigneeId",
    );
    const memberships = await Membership.find({
      _id: { $in: [ticket?.customerId, ticket?.assigneeId].filter(Boolean) },
      status: "active",
    }).select("userId");
    for (const membership of memberships)
      io?.to(userRoom(membership.userId.toString())).emit("ticket:updated", {
        ticketId,
        kind,
      });
  } catch {
    console.error(
      JSON.stringify({
        level: "error",
        event: "socket_ticket_delivery_failed",
      }),
    );
  }
}

export function emitNotification(userIds: string[]) {
  for (const id of userIds)
    io?.to(userRoom(id)).emit("notification:updated", { refresh: true });
}

export async function revokeTicketMembership(
  ticketId: string,
  membershipId: unknown,
) {
  if (!io || !membershipId) return;
  const membership = await Membership.findById(membershipId).select("userId");
  if (!membership) return;
  const sockets = await io
    .in(userRoom(membership.userId.toString()))
    .fetchSockets();
  for (const socket of sockets) {
    await socket.leave(ticketRoom(ticketId));
    await socket.leave(ticketRoom(ticketId, true));
  }
}

export function revokeSessionSockets(sessionId: string) {
  io?.in(sessionRoom(sessionId)).disconnectSockets(true);
}

export function revokeUserSockets(userId: string) {
  io?.in(userRoom(userId)).disconnectSockets(true);
}
