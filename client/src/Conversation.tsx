import {
  type FormEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { api, apiUrl } from "./api";
import { realtime } from "./realtime";

type Attachment = {
  id: string;
  filename: string;
  contentType: string;
  size: number;
  createdAt: string;
};

type Message = {
  id: string;
  author: { name: string };
  authorRole: string;
  type: "PUBLIC_REPLY" | "INTERNAL_NOTE";
  body: string;
  createdAt: string;
  attachments: Attachment[];
};

export function Conversation({
  workspaceId,
  ticketId,
  role,
  status,
  onStatusChange,
}: {
  workspaceId: string;
  ticketId: string;
  role: "admin" | "agent" | "customer";
  status: string;
  onStatusChange: (status: string) => void;
}) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const sendingRef = useRef(false);
  const polling = useRef(false);
  const cursorRef = useRef<string | null>(null);

  const load = useCallback(
    async (older = false) => {
      if (polling.current) return;
      polling.current = true;
      try {
        const query =
          older && cursorRef.current
            ? `?limit=20&before=${encodeURIComponent(cursorRef.current)}`
            : "?limit=20";
        const result = await api<{
          messages: Message[];
          hasMore: boolean;
          nextCursor: string | null;
        }>(`/workspaces/${workspaceId}/tickets/${ticketId}/messages${query}`);
        setMessages((current) =>
          older
            ? [...result.messages, ...current]
            : Array.from(
                new Map(
                  [...current, ...result.messages].map((message) => [
                    message.id,
                    message,
                  ]),
                ).values(),
              ),
        );
        setHasMore(result.hasMore);
        cursorRef.current = result.nextCursor;
      } catch (caught) {
        if (!older)
          setError(
            caught instanceof Error
              ? caught.message
              : "Unable to refresh messages.",
          );
      } finally {
        polling.current = false;
      }
    },
    [ticketId, workspaceId],
  );

  useEffect(() => {
    const socket = realtime();
    const subscription = { workspaceId, ticketId };
    const subscribe = () => {
      socket.emit("ticket:subscribe", subscription);
      void load();
    };
    const receive = (event: { ticketId: string; message: Message }) => {
      if (event.ticketId !== ticketId) return;
      setMessages((current) =>
        current.some((message) => message.id === event.message.id)
          ? current
          : [...current, event.message].sort(
              (left, right) =>
                new Date(left.createdAt).getTime() -
                new Date(right.createdAt).getTime(),
            ),
      );
    };
    socket.on("connect", subscribe);
    socket.on("message:created", receive);
    if (socket.connected) subscribe();
    const initial = window.setTimeout(() => void load(), 0);
    const timer = window.setInterval(() => {
      if (!socket.connected && document.visibilityState === "visible")
        void load();
    }, 10_000);
    return () => {
      socket.emit("ticket:unsubscribe", { ticketId });
      socket.off("connect", subscribe);
      socket.off("message:created", receive);
      window.clearTimeout(initial);
      window.clearInterval(timer);
    };
  }, [load, ticketId, workspaceId]);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sendingRef.current) return;
    sendingRef.current = true;
    setSending(true);
    setError("");
    try {
      const form = event.currentTarget;
      const values = new FormData(form);
      for (const file of files) values.append("attachments", file);
      const result = await api<{
        message: Message;
        ticket: { status: string };
      }>(`/workspaces/${workspaceId}/tickets/${ticketId}/messages`, {
        method: "POST",
        body: files.length
          ? values
          : JSON.stringify(Object.fromEntries(values)),
      });
      setMessages((current) =>
        current.some((message) => message.id === result.message.id)
          ? current
          : [...current, result.message],
      );
      onStatusChange(result.ticket.status);
      form.reset();
      setFiles([]);
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Unable to send message.",
      );
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }

  const canPublicReply =
    status !== "Closed" && !(status === "Resolved" && role !== "customer");
  const canInternalNote = role !== "customer" && status !== "Closed";
  return (
    <div className="mt-6 border-t pt-5">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold">Conversation</h3>
        {hasMore && (
          <button
            className="text-sm text-blue-700"
            onClick={() => void load(true)}
          >
            Load older
          </button>
        )}
      </div>
      {messages.length === 0 ? (
        <p className="mt-3 text-sm text-slate-500">No messages yet.</p>
      ) : (
        <ol className="mt-4 space-y-3">
          {messages.map((message) => (
            <li
              key={message.id}
              className={`rounded-lg border p-3 text-sm ${message.type === "INTERNAL_NOTE" ? "border-amber-300 bg-amber-50" : "bg-slate-50"}`}
            >
              <div className="font-medium">
                {message.author.name} ·{" "}
                {message.type === "INTERNAL_NOTE"
                  ? "Internal note"
                  : "Public reply"}
              </div>
              <p className="mt-1 whitespace-pre-wrap">{message.body}</p>
              {message.attachments?.length > 0 && (
                <ul className="mt-3 space-y-1">
                  {message.attachments.map((attachment) => (
                    <li key={attachment.id}>
                      <a
                        className="text-blue-700 underline"
                        href={apiUrl(
                          `/workspaces/${workspaceId}/tickets/${ticketId}/messages/attachments/${attachment.id}`,
                        )}
                        download
                      >
                        {attachment.contentType === "application/pdf"
                          ? "PDF"
                          : attachment.contentType.startsWith("image/")
                            ? "Image"
                            : "Text"}{" "}
                        · {attachment.filename} ({formatSize(attachment.size)})
                      </a>
                    </li>
                  ))}
                </ul>
              )}
              <time className="mt-2 block text-xs text-slate-500">
                {new Date(message.createdAt).toLocaleString()}
              </time>
            </li>
          ))}
        </ol>
      )}
      {(canPublicReply || canInternalNote) && (
        <form onSubmit={send} className="mt-4 space-y-3">
          <textarea
            required
            maxLength={10_000}
            name="body"
            className="w-full rounded-lg border px-3 py-2"
            placeholder="Write a message"
          />
          <div>
            <label
              className="block text-sm font-medium"
              htmlFor="message-attachments"
            >
              Attachments
            </label>
            <input
              id="message-attachments"
              type="file"
              multiple
              accept=".pdf,.png,.jpg,.jpeg,.txt"
              className="mt-1 block w-full text-sm"
              onChange={(event) => {
                const selected = Array.from(event.target.files ?? []);
                const allowed = new Set(["pdf", "png", "jpg", "jpeg", "txt"]);
                if (
                  selected.length > 5 ||
                  selected.some((file) => {
                    const extension =
                      file.name.split(".").pop()?.toLowerCase() ?? "";
                    return (
                      !allowed.has(extension) ||
                      file.size === 0 ||
                      file.size > 5 * 1024 * 1024
                    );
                  })
                ) {
                  setError(
                    "Select up to five PDF, PNG, JPG, JPEG, or TXT files, each non-empty and no larger than 5 MB.",
                  );
                  event.target.value = "";
                  return;
                }
                setError("");
                setFiles(selected);
              }}
            />
            {files.length > 0 && (
              <ul className="mt-2 space-y-1 text-sm">
                {files.map((file, index) => (
                  <li
                    key={`${file.name}-${file.size}-${index}`}
                    className="flex items-center justify-between"
                  >
                    <span>
                      {file.name} ({formatSize(file.size)})
                    </span>
                    <button
                      type="button"
                      className="text-red-700"
                      onClick={() =>
                        setFiles((current) =>
                          current.filter((_, item) => item !== index),
                        )
                      }
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="flex gap-2">
            {role === "customer" ? (
              <input type="hidden" name="type" value="PUBLIC_REPLY" />
            ) : (
              <select name="type" className="rounded-lg border px-3 py-2">
                <option value="PUBLIC_REPLY" disabled={!canPublicReply}>
                  Public reply
                </option>
                {canInternalNote && (
                  <option value="INTERNAL_NOTE">Internal note</option>
                )}
              </select>
            )}
            <button
              disabled={sending || (!canPublicReply && role === "customer")}
              className="rounded-lg bg-blue-700 px-4 py-2 text-white disabled:opacity-50"
            >
              {sending ? "Sending..." : "Send"}
            </button>
          </div>
        </form>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

function formatSize(bytes: number): string {
  return bytes < 1024
    ? `${bytes} B`
    : `${(bytes / 1024).toFixed(bytes < 1024 * 1024 ? 1 : 0)} ${bytes < 1024 * 1024 ? "KB" : "MB"}`;
}
