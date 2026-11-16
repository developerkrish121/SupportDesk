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
  const [submitting, setSubmitting] = useState(false);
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
    setSubmitting(true);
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
      setSubmitting(false);
    }
  }
  return (
    <form
      onSubmit={submit}
      className="mt-5 rounded-xl border border-indigo-200 bg-indigo-50/60 p-5"
    >
      <h3 className="font-semibold text-slate-950">
        How was your support experience?
      </h3>
      <p className="mt-1 text-sm text-slate-600">
        Your rating helps the support team improve. You can submit once.
      </p>
      <fieldset className="mt-3">
        <legend className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          Satisfaction rating
        </legend>
        <div className="mt-2 flex gap-1">
          {[1, 2, 3, 4, 5].map((value) => (
            <button
              type="button"
              aria-label={`${value} star rating`}
              aria-pressed={rating === value}
              className={`ui-focus inline-flex size-11 items-center justify-center rounded-lg text-2xl transition-colors ${value <= rating ? "bg-amber-100 text-amber-500" : "text-slate-300 hover:bg-white hover:text-amber-400"}`}
              disabled={submitting}
              onClick={() => setRating(value)}
              key={value}
            >
              ★
            </button>
          ))}
        </div>
      </fieldset>
      <label className="mt-4 block text-sm font-semibold text-slate-700">
        Additional feedback{" "}
        <span className="font-normal text-slate-500">(optional)</span>
        <textarea
          name="comment"
          maxLength={2000}
          className="ui-focus mt-1.5 min-h-28 w-full resize-y rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal"
          disabled={submitting}
          placeholder="Tell us what went well or what could be better"
        />
      </label>
      <button
        disabled={submitting}
        className="ui-focus mt-3 min-h-11 rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
      >
        {submitting ? "Submitting…" : "Submit feedback"}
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
