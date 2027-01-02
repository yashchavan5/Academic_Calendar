"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { DAYS, useStore, weekday } from "@/lib/store";
import type { Item } from "@/lib/types";
import "../hod/Syllabus.css";

type EventCategory = "all" | "Event" | "Holiday";
type EventStatusFilter = "all" | "upcoming" | "today" | "completed";

type EventRow = Item & {
  weekdayLabel: string;
  timeLabel: string;
  venueLabel: string;
  statusKey: "upcoming" | "today" | "completed";
  statusLabel: "Upcoming" | "Today" | "Completed";
};

type FormState = {
  kind: "Event" | "Holiday";
  date: string;
  title: string;
  time: string;
  venue: string;
  details: string;
};

function parseEventInfo(info: string): {
  timeLabel: string;
  venueLabel: string;
} {
  const parts = info
    .split("·")
    .map((p) => p.trim())
    .filter(Boolean);
  if (!parts.length) return { timeLabel: "All day", venueLabel: "Campus" };

  let timeLabel = "All day";
  const rest: string[] = [];
  for (const part of parts) {
    if (
      /^\d{1,2}:\d{2}(\s*[–-]\s*\d{1,2}:\d{2})?$/.test(part) ||
      /\b(AM|PM|24h|Afternoon|Morning)\b/i.test(part)
    ) {
      if (timeLabel === "All day") timeLabel = part;
      else rest.push(part);
    } else {
      rest.push(part);
    }
  }
  return {
    timeLabel,
    venueLabel: rest.join(" · ") || "Campus",
  };
}

function buildInfoString(time: string, venue: string, details: string): string {
  return [time.trim(), venue.trim(), details.trim()]
    .filter(Boolean)
    .join(" · ");
}

function splitInfoForEdit(info: string): {
  time: string;
  venue: string;
  details: string;
} {
  const parts = info
    .split("·")
    .map((p) => p.trim())
    .filter(Boolean);
  if (!parts.length) return { time: "", venue: "", details: "" };
  const firstIsTime =
    /^\d{1,2}:\d{2}(\s*[–-]\s*\d{1,2}:\d{2})?$/.test(parts[0]) ||
    /\b(AM|PM|24h|Afternoon|Morning)\b/i.test(parts[0]);
  if (firstIsTime) {
    return {
      time: parts[0],
      venue: parts[1] ?? "",
      details: parts.slice(2).join(" · "),
    };
  }
  return {
    time: "",
    venue: parts[0] ?? "",
    details: parts.slice(1).join(" · "),
  };
}

export default function EventsPage() {
  const { data, user, today, update } = useStore();
  const canManage = user.role !== "Professor";

  const [categoryFilter, setCategoryFilter] = useState<EventCategory>("all");
  const [statusFilter, setStatusFilter] = useState<EventStatusFilter>("all");
  const [search, setSearch] = useState("");
  const [openMenu, setOpenMenu] = useState<"category" | "status" | null>(null);

  const [modalMode, setModalMode] = useState<"create" | "edit" | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>({
    kind: "Event",
    date: today,
    title: "",
    time: "",
    venue: "",
    details: "",
  });
  const [formError, setFormError] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<EventRow | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const filtersRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpenMenu(null);
        setModalMode(null);
        setDeleteTarget(null);
      }
    };
    const onClickOutside = (e: MouseEvent) => {
      if (
        filtersRef.current &&
        !filtersRef.current.contains(e.target as Node)
      ) {
        setOpenMenu(null);
      }
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClickOutside);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClickOutside);
    };
  }, []);

  const events = useMemo<EventRow[]>(() => {
    return data.items
      .filter((i) => i.kind === "Event" || i.kind === "Holiday")
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((item) => {
        const { timeLabel, venueLabel } = parseEventInfo(item.info);
        const statusKey: EventRow["statusKey"] =
          item.date === today
            ? "today"
            : item.date > today
              ? "upcoming"
              : "completed";
        const statusLabel: EventRow["statusLabel"] =
          statusKey === "today"
            ? "Today"
            : statusKey === "upcoming"
              ? "Upcoming"
              : "Completed";
        return {
          ...item,
          weekdayLabel: DAYS[weekday(item.date)] ?? "",
          timeLabel,
          venueLabel,
          statusKey,
          statusLabel,
        };
      });
  }, [data.items, today]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return events.filter((e) => {
      const matchCategory =
        categoryFilter === "all" || e.kind === categoryFilter;
      const matchStatus =
        statusFilter === "all" || e.statusKey === statusFilter;
      const matchQuery =
        !q ||
        e.title.toLowerCase().includes(q) ||
        e.info.toLowerCase().includes(q) ||
        e.date.includes(q) ||
        e.kind.toLowerCase().includes(q);
      return matchCategory && matchStatus && matchQuery;
    });
  }, [events, categoryFilter, statusFilter, search]);

  const openCreateModal = () => {
    setForm({
      kind: "Event",
      date: today,
      title: "",
      time: "",
      venue: "",
      details: "",
    });
    setEditingId(null);
    setFormError("");
    setModalMode("create");
  };

  const openEditModal = (row: EventRow) => {
    const parsed = splitInfoForEdit(row.info);
    setForm({
      kind: row.kind === "Holiday" ? "Holiday" : "Event",
      date: row.date,
      title: row.title,
      time: parsed.time,
      venue: parsed.venue,
      details: parsed.details,
    });
    setEditingId(row.id);
    setFormError("");
    setModalMode("edit");
  };

  const handleSave = () => {
    if (!form.date) {
      setFormError("Please select an event date.");
      return;
    }
    if (!form.title.trim()) {
      setFormError("Please enter an event name.");
      return;
    }
    const info = buildInfoString(form.time, form.venue, form.details);
    if (modalMode === "create") {
      update(`Added ${form.kind}: ${form.title.trim()}`, (d) => {
        d.items.push({
          id: crypto.randomUUID(),
          kind: form.kind,
          date: form.date,
          title: form.title.trim(),
          info,
        });
      });
      setToast(`Added ${form.kind.toLowerCase()} "${form.title.trim()}"`);
    } else if (modalMode === "edit" && editingId) {
      update(`Updated ${form.kind}: ${form.title.trim()}`, (d) => {
        d.items = d.items.map((item) =>
          item.id === editingId
            ? {
                ...item,
                kind: form.kind,
                date: form.date,
                title: form.title.trim(),
                info,
              }
            : item,
        );
      });
      setToast(`Updated "${form.title.trim()}"`);
    }
    setModalMode(null);
    setEditingId(null);
  };

  const handleDelete = (row: EventRow) => {
    update(`Removed ${row.title}`, (d) => {
      d.items = d.items.filter((x) => x.id !== row.id);
    });
    setDeleteTarget(null);
    setToast(`Deleted "${row.title}"`);
  };

  const exportCsv = () => {
    const q = (v: unknown) =>
      `"${String(v ?? "")
        .replace(/^[=+\-@]/, "'$&")
        .replace(/"/g, '""')}"`;
    const rows = filtered.map((e) =>
      [
        e.date,
        e.weekdayLabel,
        e.kind,
        e.title,
        e.timeLabel,
        e.venueLabel,
        e.statusLabel,
      ]
        .map(q)
        .join(","),
    );
    const csv = [
      "date,day,category,title,time,venue_details,status",
      ...rows,
    ].join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "events-report.csv";
    a.click();
    setToast(`Exported ${filtered.length} item(s) to events-report.csv`);
  };

  return (
    <div className="syl">
      {/* Page Header */}
      <section className="syl-header">
        <div className="syl-title-wrap">
          <h2 className="syl-title">Academic Events &amp; Holidays</h2>
          <p className="syl-subtitle">
            University calendar ·{" "}
            <span className="syl-mono">{events.length}</span> scheduled events
            &amp; holidays · Today is <span className="syl-mono">{today}</span>
          </p>
        </div>
        <div className="syl-header-actions">
          <button type="button" className="syl-btn" onClick={exportCsv}>
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" y1="15" x2="12" y2="3" />
            </svg>
            Export report
          </button>
          {canManage && (
            <button
              type="button"
              className="syl-btn syl-btn-primary"
              onClick={openCreateModal}
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true"
              >
                <line x1="12" y1="5" x2="12" y2="19" />
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
              Add Event
            </button>
          )}
        </div>
      </section>

      {/* Toolbar & Table */}
      <section className="syl-table-section">
        <div className="syl-toolbar">
          <div className="syl-filters" ref={filtersRef}>
            {/* Category Filter */}
            <div className="syl-menu-wrap">
              <button
                type="button"
                className={`syl-btn syl-filter-btn ${categoryFilter !== "all" ? "active" : ""}`}
                aria-haspopup="listbox"
                aria-expanded={openMenu === "category"}
                onClick={() =>
                  setOpenMenu((m) => (m === "category" ? null : "category"))
                }
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  aria-hidden="true"
                >
                  <rect x="3" y="4" width="18" height="18" rx="2" />
                  <line x1="16" y1="2" x2="16" y2="6" />
                  <line x1="8" y1="2" x2="8" y2="6" />
                  <line x1="3" y1="10" x2="21" y2="10" />
                </svg>
                <span>
                  Category: {categoryFilter === "all" ? "All" : categoryFilter}
                </span>
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  aria-hidden="true"
                >
                  <polyline points="6 9 12 15 18 9" />
                </svg>
              </button>
              {openMenu === "category" && (
                <div
                  className="syl-menu"
                  role="listbox"
                  aria-label="Filter by category"
                >
                  {(["all", "Event", "Holiday"] as EventCategory[]).map(
                    (cat) => {
                      const count =
                        cat === "all"
                          ? events.length
                          : events.filter((e) => e.kind === cat).length;
                      return (
                        <button
                          key={cat}
                          type="button"
                          role="option"
                          aria-selected={categoryFilter === cat}
                          className={`syl-menu-item ${categoryFilter === cat ? "selected" : ""}`}
                          onClick={() => {
                            setCategoryFilter(cat);
                            setOpenMenu(null);
                          }}
                        >
                          <span>{cat === "all" ? "All categories" : cat}</span>
                          <span className="syl-mono syl-menu-count">
                            {count}
                          </span>
                        </button>
                      );
                    },
                  )}
                </div>
              )}
            </div>

            {/* Status Filter */}
            <div className="syl-menu-wrap">
              <button
                type="button"
                className={`syl-btn syl-filter-btn ${statusFilter !== "all" ? "active" : ""}`}
                aria-haspopup="listbox"
                aria-expanded={openMenu === "status"}
                onClick={() =>
                  setOpenMenu((m) => (m === "status" ? null : "status"))
                }
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="12" r="10" />
                  <polyline points="12 6 12 12 16 14" />
                </svg>
                <span>
                  Status:{" "}
                  {statusFilter === "all"
                    ? "All"
                    : statusFilter === "today"
                      ? "Today"
                      : statusFilter === "upcoming"
                        ? "Upcoming"
                        : "Completed"}
                </span>
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  aria-hidden="true"
                >
                  <polyline points="6 9 12 15 18 9" />
                </svg>
              </button>
              {openMenu === "status" && (
                <div
                  className="syl-menu"
                  role="listbox"
                  aria-label="Filter by status"
                >
                  {(
                    [
                      ["all", "All statuses"],
                      ["upcoming", "Upcoming"],
                      ["today", "Today"],
                      ["completed", "Completed"],
                    ] as [EventStatusFilter, string][]
                  ).map(([key, label]) => {
                    const count =
                      key === "all"
                        ? events.length
                        : events.filter((e) => e.statusKey === key).length;
                    return (
                      <button
                        key={key}
                        type="button"
                        role="option"
                        aria-selected={statusFilter === key}
                        className={`syl-menu-item ${statusFilter === key ? "selected" : ""}`}
                        onClick={() => {
                          setStatusFilter(key);
                          setOpenMenu(null);
                        }}
                      >
                        <span>{label}</span>
                        <span className="syl-mono syl-menu-count">{count}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <form
            className="syl-search-form"
            onSubmit={(e) => {
              e.preventDefault();
              setSearch((s) => s.trim());
            }}
          >
            <div className="syl-search-wrap">
              <span className="syl-search-icon" aria-hidden="true">
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <circle cx="11" cy="11" r="8" />
                  <line x1="21" y1="21" x2="16.65" y2="16.65" />
                </svg>
              </span>
              <input
                type="search"
                className="syl-search"
                aria-label="Search event, venue, or date"
                placeholder="Search event or venue..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <button type="submit" className="syl-btn syl-btn-primary">
              Search
            </button>
          </form>
        </div>

        <div className="syl-card-table">
          {filtered.length > 0 ? (
            <div className="syl-table-scroll">
              <table className="syl-table">
                <thead>
                  <tr>
                    <th scope="col">Event</th>
                    <th scope="col">Date</th>
                    <th scope="col">Time</th>
                    <th scope="col">Venue / Details</th>
                    <th scope="col">Category</th>
                    <th scope="col">Status</th>
                    {canManage && <th scope="col">Actions</th>}
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((item) => {
                    const statusBadge =
                      item.statusKey === "upcoming"
                        ? "ontrack"
                        : item.statusKey === "today"
                          ? "behind"
                          : "neutral";
                    const catBadge =
                      item.kind === "Holiday" ? "behind" : "info";
                    return (
                      <tr key={item.id}>
                        <td>
                          <span className="syl-subj-name">{item.title}</span>
                          {item.info && (
                            <span className="syl-subj-meta">{item.info}</span>
                          )}
                        </td>
                        <td className="syl-nowrap">
                          <span className="syl-mono">{item.date}</span>
                          <span className="syl-subj-meta">
                            {item.weekdayLabel}
                          </span>
                        </td>
                        <td className="syl-nowrap">
                          <span className="syl-mono">{item.timeLabel}</span>
                        </td>
                        <td>{item.venueLabel}</td>
                        <td>
                          <span className={`syl-badge ${catBadge}`}>
                            {item.kind}
                          </span>
                        </td>
                        <td>
                          <span className={`syl-badge ${statusBadge}`}>
                            {item.statusKey !== "completed" && (
                              <span
                                className={`syl-dot-sm syl-dot ${item.statusKey === "upcoming" ? "ontrack" : "behind"}`}
                                aria-hidden="true"
                              />
                            )}
                            {item.statusLabel}
                          </span>
                        </td>
                        {canManage && (
                          <td>
                            <div className="syl-row-actions">
                              <button
                                type="button"
                                className="syl-btn syl-btn-sm"
                                aria-label={`Edit ${item.title}`}
                                onClick={() => openEditModal(item)}
                              >
                                <svg
                                  width="14"
                                  height="14"
                                  viewBox="0 0 24 24"
                                  fill="none"
                                  stroke="currentColor"
                                  strokeWidth="2"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  aria-hidden="true"
                                >
                                  <path d="M12 20h9" />
                                  <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                                </svg>
                                Edit
                              </button>
                              <button
                                type="button"
                                className="syl-btn syl-btn-sm syl-btn-danger syl-btn-icon-only"
                                aria-label={`Delete ${item.title}`}
                                title="Delete"
                                onClick={() => setDeleteTarget(item)}
                              >
                                <svg
                                  width="14"
                                  height="14"
                                  viewBox="0 0 24 24"
                                  fill="none"
                                  stroke="currentColor"
                                  strokeWidth="2"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  aria-hidden="true"
                                >
                                  <polyline points="3 6 5 6 21 6" />
                                  <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                                  <line x1="10" y1="11" x2="10" y2="17" />
                                  <line x1="14" y1="11" x2="14" y2="17" />
                                </svg>
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="syl-empty">
              <h3>No matching events found</h3>
              <p>
                Clear your search, category, or status filter to view all{" "}
                {events.length} item(s).
              </p>
              <button
                type="button"
                className="syl-btn syl-btn-subtle"
                onClick={() => {
                  setCategoryFilter("all");
                  setStatusFilter("all");
                  setSearch("");
                }}
              >
                Reset filters
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Add / Edit Event Modal */}
      {modalMode && (
        <div
          className="syl-modal-wrap"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalMode(null);
          }}
        >
          <div
            className="syl-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ev-modal-title"
          >
            <header className="syl-drawer-head">
              <div>
                <h2 id="ev-modal-title" className="syl-drawer-title">
                  {modalMode === "create"
                    ? "Add Event / Holiday"
                    : "Edit Event / Holiday"}
                </h2>
                <p className="syl-drawer-sub">
                  Updates appear on calendars and holiday checks immediately.
                </p>
              </div>
              <button
                type="button"
                className="syl-icon-btn"
                aria-label="Close modal"
                onClick={() => setModalMode(null)}
              >
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  aria-hidden="true"
                >
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </header>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSave();
              }}
            >
              <div className="syl-modal-body">
                {formError && (
                  <div className="syl-form-error" role="alert">
                    {formError}
                  </div>
                )}

                <div className="syl-form-grid">
                  <div className="syl-field">
                    <label htmlFor="ev-kind">Category</label>
                    <select
                      id="ev-kind"
                      value={form.kind}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          kind: e.target.value as "Event" | "Holiday",
                        })
                      }
                    >
                      <option value="Event">Event</option>
                      <option value="Holiday">Holiday</option>
                    </select>
                  </div>
                  <div className="syl-field">
                    <label htmlFor="ev-date">Date</label>
                    <input
                      id="ev-date"
                      type="date"
                      value={form.date}
                      onChange={(e) => {
                        setForm({ ...form, date: e.target.value });
                        setFormError("");
                      }}
                    />
                  </div>
                </div>

                <div className="syl-field">
                  <label htmlFor="ev-title">Event Name</label>
                  <input
                    id="ev-title"
                    type="text"
                    placeholder="e.g. Faculty Research Colloquium"
                    value={form.title}
                    onChange={(e) => {
                      setForm({ ...form, title: e.target.value });
                      setFormError("");
                    }}
                  />
                </div>

                <div className="syl-form-grid">
                  <div className="syl-field">
                    <label htmlFor="ev-time">Time (optional)</label>
                    <input
                      id="ev-time"
                      type="text"
                      placeholder="e.g. 16:00 or All day"
                      value={form.time}
                      onChange={(e) =>
                        setForm({ ...form, time: e.target.value })
                      }
                    />
                  </div>
                  <div className="syl-field">
                    <label htmlFor="ev-venue">Venue (optional)</label>
                    <input
                      id="ev-venue"
                      type="text"
                      placeholder="e.g. Auditorium"
                      value={form.venue}
                      onChange={(e) =>
                        setForm({ ...form, venue: e.target.value })
                      }
                    />
                  </div>
                </div>

                <div className="syl-field">
                  <label htmlFor="ev-details">
                    Additional Details (optional)
                  </label>
                  <input
                    id="ev-details"
                    type="text"
                    placeholder="e.g. All schools · Mandatory attendance"
                    value={form.details}
                    onChange={(e) =>
                      setForm({ ...form, details: e.target.value })
                    }
                  />
                </div>
              </div>

              <footer className="syl-drawer-foot">
                <button
                  type="button"
                  className="syl-btn"
                  onClick={() => setModalMode(null)}
                >
                  Cancel
                </button>
                <button type="submit" className="syl-btn syl-btn-primary">
                  {modalMode === "create" ? "Save Event" : "Save Changes"}
                </button>
              </footer>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className="syl-modal-wrap"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDeleteTarget(null);
          }}
        >
          <div
            className="syl-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ev-del-title"
          >
            <header className="syl-drawer-head">
              <div>
                <h2 id="ev-del-title" className="syl-drawer-title">
                  Delete {deleteTarget.kind}
                </h2>
                <p className="syl-drawer-sub">
                  {deleteTarget.date} · {deleteTarget.title}
                </p>
              </div>
              <button
                type="button"
                className="syl-icon-btn"
                aria-label="Close modal"
                onClick={() => setDeleteTarget(null)}
              >
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  aria-hidden="true"
                >
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </header>
            <div className="syl-modal-body">
              <div className="syl-detail-box">
                Are you sure you want to remove{" "}
                <strong>{deleteTarget.title}</strong> on{" "}
                <span className="syl-mono">{deleteTarget.date}</span>?
              </div>
            </div>
            <footer className="syl-drawer-foot">
              <button
                type="button"
                className="syl-btn"
                onClick={() => setDeleteTarget(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="syl-btn syl-btn-danger"
                onClick={() => handleDelete(deleteTarget)}
              >
                Confirm Delete
              </button>
            </footer>
          </div>
        </div>
      )}

      {toast && (
        <div className="syl-toast" role="status" aria-live="polite">
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="#8ad6b6"
            strokeWidth="2"
            aria-hidden="true"
          >
            <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
            <polyline points="22 4 12 14.01 9 11.01" />
          </svg>
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}
