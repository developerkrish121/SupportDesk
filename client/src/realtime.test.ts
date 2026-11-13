import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  io: vi.fn(),
  disconnect: vi.fn(),
}));

vi.mock("socket.io-client", () => ({
  io: mocks.io,
}));

describe("real-time client lifecycle", () => {
  beforeEach(async () => {
    vi.resetModules();
    mocks.io.mockReset();
    mocks.disconnect.mockReset();
    mocks.io.mockReturnValue({
      connected: true,
      active: true,
      disconnect: mocks.disconnect,
    });
  });

  it("reuses one credentialed socket and can discard it on logout", async () => {
    const { disconnectRealtime, realtime } = await import("./realtime");
    expect(realtime()).toBe(realtime());
    expect(mocks.io).toHaveBeenCalledOnce();
    expect(mocks.io).toHaveBeenCalledWith(
      "http://localhost:4000",
      expect.objectContaining({
        path: "/api/v1/socket.io",
        withCredentials: true,
        autoConnect: false,
      }),
    );
    disconnectRealtime();
    expect(mocks.disconnect).toHaveBeenCalledOnce();
    realtime();
    expect(mocks.io).toHaveBeenCalledTimes(2);
  });
});
