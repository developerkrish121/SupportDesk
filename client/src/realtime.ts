import { io, type Socket } from "socket.io-client";
import { API_ORIGIN } from "./api";

let socket: Socket | undefined;

export function realtime() {
  if (!socket)
    socket = io(API_ORIGIN, {
      path: "/api/v1/socket.io",
      withCredentials: true,
      autoConnect: false,
      reconnection: true,
      transports: ["websocket", "polling"],
    });
  if (!socket.connected && !socket.active) socket.connect();
  return socket;
}

export function disconnectRealtime() {
  socket?.disconnect();
  socket = undefined;
}
