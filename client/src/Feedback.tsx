import { type FormEvent, useRef, useState } from "react";
import { api } from "./api";

export type TicketFeedback = {
  rating: number;
  comment?: string;
  createdAt: string;
};

export function CustomerFeedback({
  workspaceId,
  ticketId,
  status,
  feedback,
  onSubmitted,
}: {
  workspaceId: string;
  ticketId: string;
  status: string;
  feedback: TicketFeedback | null;
  onSubmitted: (feedback: TicketFeedback) => void;
}) {
  const [rating, setRating] = useState(0);
  const [error, setError] = useState("");
  const busy = useRef(false);
  if (feedback)
    return <FeedbackCard feedback={feedback} title="Your feedback" />;
  if (status !== "Resolved") return null;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current || !rating) {
      setError("Choose a rating from 1 to 5.");
      return;
    }
    busy.current = true;
    setError("");
    try {
      const values = Object.fromEntries(new FormData(event.currentTarget));
      const result = await api<{ feedback: TicketFeedback }>(
        `/workspaces/${workspaceId}/tickets/${ticketId}/feedback`,
        {
          method: "POST",
          body: JSON.stringify({
            rating,
            ...(values.comment ? { comment: values.comment } : {}),
          }),
        },
      );
      onSubmitted(result.feedback);
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Unable to submit feedback.",
      );
    } finally {
      busy.current = false;
    }
  }
  return (
    <form
      onSubmit={submit}
      className="mt-5 rounded-lg border border-blue-200 bg-blue-50 p-4"
    >
      <h3 className="font-semibold">Rate your support experience</h3>
      <fieldset className="mt-3">
        <legend className="sr-only">Rating</legend>
        {[1, 2, 3, 4, 5].map((value) => (
          <button
            type="button"
            aria-label={`${value} star rating`}
            aria-pressed={rating === value}
            className={`mr-1 text-2xl ${value <= rating ? "text-amber-500" : "text-slate-300"}`}
            onClick={() => setRating(value)}
            key={value}
          >
            ★
          </button>
        ))}
      </fieldset>
      <textarea
        name="comment"
        maxLength={2000}
        className="mt-3 w-full rounded-lg border px-3 py-2"
        placeholder="Optional comment"
      />
      <button className="mt-2 rounded-lg bg-blue-700 px-4 py-2 text-white">
        Submit feedback
      </button>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {error}
        </p>
      )}
    </form>
  );
}

export function FeedbackCard({
  feedback,
  title = "Customer feedback",
}: {
  feedback: TicketFeedback;
  title?: string;
}) {
  return (
    <section className="mt-5 rounded-lg border bg-slate-50 p-4">
      <h3 className="font-semibold">{title}</h3>
      <p
        className="mt-1 text-amber-600"
        aria-label={`${feedback.rating} out of 5 stars`}
      >
        {"★".repeat(feedback.rating)}
        {"☆".repeat(5 - feedback.rating)}
      </p>
      {feedback.comment && (
        <p className="mt-2 whitespace-pre-wrap text-sm">{feedback.comment}</p>
      )}
      <time className="mt-2 block text-xs text-slate-500">
        {new Date(feedback.createdAt).toLocaleString()}
      </time>
    </section>
  );
}
