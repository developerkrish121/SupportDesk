import { useEffect, useState } from "react";
import { api } from "./api";
import { realtime } from "./realtime";

type Notification = { _id: string; type: string; isRead: boolean };

export function Notifications() {
  const [items, setItems] = useState<Notification[]>([]);
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const result = await api<{
          notifications: Notification[];
          unread: number;
        }>("/notifications?limit=10");
        if (active) {
          setItems(result.notifications);
          setUnread(result.unread);
        }
      } catch {
        /* Notification refresh must not block ticket work. */
      }
    }
    void load();
    const socket = realtime();
    const synchronize = () => void load();
    socket.on("connect", synchronize);
    socket.on("notification:updated", synchronize);
    return () => {
      active = false;
      socket.off("connect", synchronize);
      socket.off("notification:updated", synchronize);
    };
  }, []);
  async function markRead(id: string) {
    await api(`/notifications/${id}/read`, { method: "PATCH", body: "{}" });
    setItems((current) =>
      current.map((item) =>
        item._id === id ? { ...item, isRead: true } : item,
      ),
    );
    setUnread((value) => Math.max(0, value - 1));
  }
  return (
    <section className="mt-8 rounded-xl border bg-white p-5">
      <h2 className="font-semibold">Notifications ({unread} unread)</h2>
      {items.length === 0 ? (
        <p className="mt-3 text-sm text-slate-500">No notifications.</p>
      ) : (
        <ul className="mt-3 divide-y">
          {items.map((item) => (
            <li
              key={item._id}
              className="flex items-center justify-between py-2 text-sm"
            >
              <span>
                {{
                  INTERNAL_NOTE: "New internal note",
                  PUBLIC_REPLY: "New public reply",
                  SLA_FIRST_RESPONSE_WARNING: "First-response SLA warning",
                  SLA_FIRST_RESPONSE_BREACH: "First-response SLA breached",
                  SLA_RESOLUTION_WARNING: "Resolution SLA warning",
                  SLA_RESOLUTION_BREACH: "Resolution SLA breached",
                }[item.type] ?? "Notification"}
              </span>
              {!item.isRead && (
                <button
                  className="text-blue-700"
                  onClick={() => void markRead(item._id)}
                >
                  Mark read
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
