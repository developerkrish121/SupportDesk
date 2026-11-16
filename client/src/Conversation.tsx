import {
  type FormEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { api, apiUrl } from "./api";
import { realtime } from "./realtime";

export type ConversationAttachment = {
  id: string;
  filename: string;
  contentType: string;
  size: number;
  createdAt: string;
};
export type ConversationMessage = {
  id: string;
  author: { name: string };
  authorRole: "admin" | "agent" | "customer";
  type: "PUBLIC_REPLY" | "INTERNAL_NOTE";
  body: string;
  createdAt: string;
  attachments: ConversationAttachment[];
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
  const [messages, setMessages] = useState<ConversationMessage[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [sending, setSending] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [messageType, setMessageType] = useState<
    "PUBLIC_REPLY" | "INTERNAL_NOTE"
  >("PUBLIC_REPLY");
  const sendingRef = useRef(false);
  const polling = useRef(false);
  const cursorRef = useRef<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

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
          messages: ConversationMessage[];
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
              ).sort(
                (left, right) =>
                  new Date(left.createdAt).getTime() -
                  new Date(right.createdAt).getTime(),
              ),
        );
        setHasMore(result.hasMore);
        cursorRef.current = result.nextCursor;
        setError("");
      } catch (caught) {
        if (!older)
          setError(
            caught instanceof Error
              ? caught.message
              : "Unable to refresh messages.",
          );
      } finally {
        polling.current = false;
        setLoading(false);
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
    const receive = (event: {
      ticketId: string;
      message: ConversationMessage;
    }) => {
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
    setSuccess("");
    const form = event.currentTarget;
    try {
      const values = new FormData(form);
      for (const file of files) values.append("attachments", file);
      const result = await api<{
        message: ConversationMessage;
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
      setSuccess(
        result.message.type === "INTERNAL_NOTE"
          ? "Internal note added."
          : "Reply sent.",
      );
      window.setTimeout(
        () => endRef.current?.scrollIntoView?.({ behavior: "smooth" }),
        0,
      );
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Unable to send message.",
      );
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }

  function selectFiles(selected: File[]) {
    const allowed = new Set(["pdf", "png", "jpg", "jpeg", "txt"]);
    if (
      selected.length > 5 ||
      selected.some((file) => {
        const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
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
      return false;
    }
    setError("");
    setFiles(selected);
    return true;
  }

  const canPublicReply =
    status !== "Closed" && !(status === "Resolved" && role !== "customer");
  const canInternalNote = role !== "customer" && status !== "Closed";
  const composerType =
    !canPublicReply && canInternalNote ? "INTERNAL_NOTE" : messageType;

  return (
    <section
      className="rounded-xl border border-slate-200 bg-white shadow-sm"
      aria-labelledby="conversation-title"
    >
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 sm:px-6">
        <div>
          <h2 id="conversation-title" className="font-semibold">
            Conversation
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            {messages.length} {messages.length === 1 ? "message" : "messages"}
          </p>
        </div>
        {hasMore && (
          <button
            className="text-sm font-semibold text-indigo-700 hover:text-indigo-900"
            onClick={() => void load(true)}
          >
            Load older
          </button>
        )}
      </div>
      <div className="max-h-[42rem] overflow-y-auto px-4 py-5 sm:px-6">
        {loading ? (
          <div
            className="space-y-4"
            aria-label="Loading conversation"
            role="status"
          >
            {[1, 2, 3].map((item) => (
              <div
                className="h-24 animate-pulse rounded-xl bg-slate-100"
                key={item}
              />
            ))}
          </div>
        ) : messages.length === 0 ? (
          <div className="py-12 text-center">
            <h3 className="font-semibold">No conversation yet</h3>
            <p className="mt-1 text-sm text-slate-500">
              The first reply will begin the conversation.
            </p>
          </div>
        ) : (
          <ol className="space-y-5">
            {messages.map((message) => (
              <MessageItem
                key={message.id}
                message={message}
                workspaceId={workspaceId}
                ticketId={ticketId}
              />
            ))}
          </ol>
        )}
        <div ref={endRef} />
      </div>
      {(canPublicReply || canInternalNote) && (
        <form
          onSubmit={send}
          className={`border-t p-4 sm:p-6 ${composerType === "INTERNAL_NOTE" ? "border-amber-200 bg-amber-50/60" : "border-slate-200"}`}
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-sm font-semibold">
                {composerType === "INTERNAL_NOTE"
                  ? "Add an internal note"
                  : "Write a public reply"}
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                {composerType === "INTERNAL_NOTE"
                  ? "Only workspace staff can see this note."
                  : "This message is visible to the customer."}
              </p>
            </div>
            {role !== "customer" && (
              <select
                aria-label="Message visibility"
                name="type"
                value={composerType}
                onChange={(event) =>
                  setMessageType(
                    event.target.value as "PUBLIC_REPLY" | "INTERNAL_NOTE",
                  )
                }
                className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="PUBLIC_REPLY" disabled={!canPublicReply}>
                  Public reply
                </option>
                {canInternalNote && (
                  <option value="INTERNAL_NOTE">Internal note</option>
                )}
              </select>
            )}
          </div>
          {role === "customer" && (
            <input type="hidden" name="type" value="PUBLIC_REPLY" />
          )}
          <label className="sr-only" htmlFor="conversation-message">
            Message
          </label>
          <textarea
            id="conversation-message"
            required
            maxLength={10_000}
            name="body"
            className="mt-4 min-h-32 w-full resize-y rounded-lg border border-slate-300 bg-white p-3 text-sm leading-6 shadow-sm"
            placeholder={
              composerType === "INTERNAL_NOTE"
                ? "Share context with your support team"
                : "Write your reply"
            }
          />
          <div className="mt-3 rounded-lg border border-dashed border-slate-300 bg-white p-3">
            <label
              className="text-sm font-semibold text-slate-700"
              htmlFor="message-attachments"
            >
              Add attachments
            </label>
            <p className="mt-0.5 text-xs text-slate-500">
              Up to 5 PDF, PNG, JPG, JPEG, or TXT files · 5 MB each
            </p>
            <input
              id="message-attachments"
              type="file"
              multiple
              accept=".pdf,.png,.jpg,.jpeg,.txt"
              className="mt-2 block w-full text-sm file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:font-semibold file:text-slate-700"
              onChange={(event) => {
                const valid = selectFiles(Array.from(event.target.files ?? []));
                if (!valid) event.target.value = "";
              }}
            />
            {files.length > 0 && (
              <ul className="mt-3 divide-y divide-slate-100 text-sm">
                {files.map((file, index) => (
                  <li
                    key={`${file.name}-${file.size}-${index}`}
                    className="flex items-center justify-between gap-3 py-2"
                  >
                    <span className="min-w-0 break-all text-slate-700">
                      {file.name} · {formatSize(file.size)}
                    </span>
                    <button
                      type="button"
                      className="shrink-0 font-semibold text-red-700"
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
          <div className="mt-4 flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div aria-live="polite">
              {error && (
                <p role="alert" className="text-sm text-red-700">
                  {error}
                </p>
              )}
              {success && (
                <p role="status" className="text-sm text-emerald-700">
                  {success}
                </p>
              )}
            </div>
            <button
              disabled={sending || (!canPublicReply && role === "customer")}
              className="h-10 rounded-lg bg-indigo-600 px-5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:cursor-wait disabled:opacity-50"
            >
              {sending
                ? "Sending…"
                : composerType === "INTERNAL_NOTE"
                  ? "Add internal note"
                  : "Send reply"}
            </button>
          </div>
        </form>
      )}
      {!canPublicReply && !canInternalNote && (
        <div className="border-t border-slate-200 bg-slate-50 px-5 py-4 text-sm text-slate-600">
          This conversation is closed and cannot receive new messages.
        </div>
      )}
    </section>
  );
}

function MessageItem({
  message,
  workspaceId,
  ticketId,
}: {
  message: ConversationMessage;
  workspaceId: string;
  ticketId: string;
}) {
  const internal = message.type === "INTERNAL_NOTE";
  const customer = message.authorRole === "customer";
  return (
    <li
      className={`rounded-xl border p-4 ${internal ? "border-amber-300 bg-amber-50" : customer ? "border-slate-200 bg-slate-50" : "border-indigo-100 bg-indigo-50/50"}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span
            aria-hidden="true"
            className={`inline-flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ${internal ? "bg-amber-200 text-amber-900" : customer ? "bg-slate-200 text-slate-700" : "bg-indigo-100 text-indigo-700"}`}
          >
            {message.author.name.charAt(0).toUpperCase()}
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-slate-900">
              {message.author.name}
            </p>
            <p className="text-xs capitalize text-slate-500">
              {internal ? "Internal note" : `${message.authorRole} reply`}
            </p>
          </div>
        </div>
        <time className="text-xs text-slate-500">
          {new Date(message.createdAt).toLocaleString()}
        </time>
      </div>
      <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-slate-800">
        {message.body}
      </p>
      {message.attachments?.length > 0 && (
        <ul className="mt-4 grid gap-2 sm:grid-cols-2">
          {message.attachments.map((attachment) => (
            <li key={attachment.id}>
              <a
                className="flex min-w-0 items-center gap-3 rounded-lg border border-slate-200 bg-white p-3 text-sm transition hover:border-indigo-300 hover:bg-indigo-50"
                href={apiUrl(
                  `/workspaces/${workspaceId}/tickets/${ticketId}/messages/attachments/${attachment.id}`,
                )}
                download
              >
                <span aria-hidden="true" className="text-lg">
                  ↧
                </span>
                <span className="min-w-0">
                  <span className="block break-all font-semibold text-indigo-700">
                    {attachment.filename}
                  </span>
                  <span className="text-xs text-slate-500">
                    {attachmentLabel(attachment.contentType)} ·{" "}
                    {formatSize(attachment.size)}
                  </span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}
function attachmentLabel(contentType: string) {
  if (contentType === "application/pdf") return "PDF";
  if (contentType.startsWith("image/")) return "Image";
  return "Text file";
}
function formatSize(bytes: number): string {
  return bytes < 1024
    ? `${bytes} B`
    : `${(bytes / 1024).toFixed(bytes < 1024 * 1024 ? 1 : 0)} ${bytes < 1024 * 1024 ? "KB" : "MB"}`;
}
