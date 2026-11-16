import { type FormEvent, useMemo, useState } from "react";
import { api } from "./api";
import type { TicketCategory } from "./TicketManagement";
import { Badge } from "./ui";

type StatusFilter = "all" | "active" | "inactive";

export function CategoryAdmin({
  workspaceId,
  categories,
  onChanged,
}: {
  workspaceId: string;
  categories: TicketCategory[];
  onChanged: () => void;
}) {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [editingId, setEditingId] = useState<string>();
  const [busyId, setBusyId] = useState<string>();
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return categories.filter(
      (category) =>
        (!query || category.name.toLowerCase().includes(query)) &&
        (status === "all" ||
          (status === "active" ? category.isActive : !category.isActive)),
    );
  }, [categories, search, status]);

  async function mutate(
    path: string,
    method: "POST" | "PATCH",
    body: Record<string, unknown>,
    success: string,
    busy = "new",
  ) {
    setBusyId(busy);
    setError("");
    setMessage("");
    try {
      await api(path, { method, body: JSON.stringify(body) });
      setMessage(success);
      setEditingId(undefined);
      onChanged();
      return true;
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Unable to update category.",
      );
      return false;
    } finally {
      setBusyId(undefined);
    }
  }

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const name = String(new FormData(form).get("name") ?? "");
    if (
      await mutate(
        `/workspaces/${workspaceId}/categories`,
        "POST",
        { name },
        "Category created.",
      )
    )
      form.reset();
  }

  async function rename(event: FormEvent<HTMLFormElement>, categoryId: string) {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get("name") ?? "");
    await mutate(
      `/workspaces/${workspaceId}/categories/${categoryId}`,
      "PATCH",
      { name },
      "Category updated.",
      categoryId,
    );
  }

  return (
    <section
      id="ticket-categories"
      className="rounded-2xl border border-slate-200 bg-white shadow-sm"
    >
      <header className="border-b border-slate-200 px-5 py-5 sm:px-6">
        <p className="text-xs font-bold uppercase tracking-wider text-indigo-600">
          Workspace settings
        </p>
        <h2 className="mt-1 text-xl font-bold tracking-tight text-slate-950">
          Ticket categories
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          Organize new requests without changing historical tickets.
        </p>
      </header>

      <div className="grid gap-5 border-b border-slate-200 p-5 sm:p-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_10rem]">
          <label className="text-sm font-semibold text-slate-700">
            Search categories
            <input
              aria-label="Search categories"
              className="ui-focus mt-1.5 min-h-11 w-full rounded-lg border border-slate-300 px-3 font-normal"
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search by name"
              type="search"
              value={search}
            />
          </label>
          <label className="text-sm font-semibold text-slate-700">
            Status
            <select
              className="ui-focus mt-1.5 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 font-normal"
              onChange={(event) =>
                setStatus(event.target.value as StatusFilter)
              }
              value={status}
            >
              <option value="all">All</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </label>
        </div>
        <form className="flex items-end gap-2" onSubmit={create}>
          <label className="min-w-0 flex-1 text-sm font-semibold text-slate-700">
            New category
            <input
              className="ui-focus mt-1.5 min-h-11 w-full rounded-lg border border-slate-300 px-3 font-normal"
              maxLength={80}
              minLength={2}
              name="name"
              placeholder="e.g. Billing"
              required
            />
          </label>
          <button
            className="ui-focus min-h-11 rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            disabled={busyId === "new"}
          >
            {busyId === "new" ? "Adding…" : "Add"}
          </button>
        </form>
      </div>

      {error && (
        <p
          role="alert"
          className="mx-5 mt-5 rounded-lg bg-red-50 p-3 text-sm text-red-700 sm:mx-6"
        >
          {error}
        </p>
      )}
      {message && (
        <p
          role="status"
          className="mx-5 mt-5 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700 sm:mx-6"
        >
          {message}
        </p>
      )}

      {filtered.length ? (
        <ul className="divide-y divide-slate-200">
          {filtered.map((category) => {
            const id = category.id ?? category._id ?? "";
            return (
              <li className="p-5 sm:px-6" key={id}>
                {editingId === id ? (
                  <form
                    className="flex flex-col gap-3 sm:flex-row sm:items-end"
                    onSubmit={(event) => void rename(event, id)}
                  >
                    <label className="flex-1 text-sm font-semibold text-slate-700">
                      Category name
                      <input
                        autoFocus
                        className="ui-focus mt-1.5 min-h-11 w-full rounded-lg border border-slate-300 px-3 font-normal"
                        defaultValue={category.name}
                        maxLength={80}
                        minLength={2}
                        name="name"
                        required
                      />
                    </label>
                    <div className="flex gap-2">
                      <button
                        className="ui-focus min-h-11 rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white disabled:opacity-50"
                        disabled={busyId === id}
                      >
                        Save
                      </button>
                      <button
                        className="ui-focus min-h-11 rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-700"
                        onClick={() => setEditingId(undefined)}
                        type="button"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="break-words font-semibold text-slate-900">
                          {category.name}
                        </p>
                        <Badge tone={category.isActive ? "success" : "neutral"}>
                          {category.isActive ? "Active" : "Inactive"}
                        </Badge>
                      </div>
                      <p className="mt-1 text-sm text-slate-500">
                        {category.ticketCount ?? 0}{" "}
                        {category.ticketCount === 1 ? "ticket" : "tickets"}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        className="ui-focus min-h-10 rounded-lg border border-slate-300 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                        onClick={() => setEditingId(id)}
                        type="button"
                      >
                        Edit
                      </button>
                      <button
                        className="ui-focus min-h-10 rounded-lg border border-slate-300 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                        disabled={busyId === id}
                        onClick={() =>
                          void mutate(
                            `/workspaces/${workspaceId}/categories/${id}`,
                            "PATCH",
                            { isActive: !category.isActive },
                            category.isActive
                              ? "Category deactivated. Existing tickets are unchanged."
                              : "Category activated.",
                            id,
                          )
                        }
                        type="button"
                      >
                        {category.isActive ? "Deactivate" : "Activate"}
                      </button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="px-5 py-12 text-center sm:px-6">
          <p className="font-semibold text-slate-800">No categories found</p>
          <p className="mt-1 text-sm text-slate-500">
            Adjust the search or status filter.
          </p>
        </div>
      )}
    </section>
  );
}
