"use client";
import { useState } from "react";
import { useStore } from "@/lib/store";
import type { Item } from "@/lib/types";
import "./Exams.css";

const TYPES = ["Internal", "Mid semester", "End semester", "Other"];
// The category is read from the exam title
const typeOf = (title: string) =>
  /internal/i.test(title)
    ? "Internal"
    : /mid/i.test(title)
      ? "Mid semester"
      : /end sem/i.test(title)
        ? "End semester"
        : "Other";
const dayOf = (d: string) =>
  new Date(d).toLocaleDateString("en-GB", {
    weekday: "short",
    timeZone: "UTC",
  });
const blank = { id: "", date: "", title: "", info: "", endDate: "" };
type Exam = Item & { endDate?: string }; // date is the starting date
const endOf = (e: Exam) => e.endDate || e.date;

export default function Exams() {
  const { data, user, today, update } = useStore();
  const [type, setType] = useState("");
  const [status, setStatus] = useState("");
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  const [form, setForm] = useState<typeof blank | null>(null);
  const [error, setError] = useState("");
  const canEdit = user.role !== "Professor";

  const statusOf = (e: Exam) =>
    endOf(e) < today ? "Completed" : e.date <= today ? "Today" : "Upcoming";
  const exams = (data.items as Exam[])
    .filter((i) => i.kind === "Exam")
    .sort((a, b) => a.date.localeCompare(b.date));
  const shown = exams.filter(
    (i) =>
      (!type || typeOf(i.title) === type) &&
      (!status || statusOf(i) === status) &&
      i.title.toLowerCase().includes(query.trim().toLowerCase()),
  );

  const exportCsv = () => {
    const quote = (v: string) =>
      `"${v.replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;
    const rows = shown.map((i) =>
      [i.title, i.date, endOf(i), typeOf(i.title), statusOf(i)]
        .map(quote)
        .join(","),
    );
    const link = document.createElement("a");
    link.href = URL.createObjectURL(
      new Blob(
        [
          ["Exam,Starting date,Ending date,Category,Status", ...rows].join(
            "\n",
          ),
        ],
        { type: "text/csv" },
      ),
    );
    link.download = "exams.csv";
    link.click();
    URL.revokeObjectURL(link.href);
  };

  const save = () => {
    if (!form) return;
    const { id, date, info, endDate } = form;
    const title = form.title.trim();
    if (!title || !date || !endDate)
      return setError("Enter an exam name, starting date and ending date.");
    if (endDate < date)
      return setError("The ending date can't be before the starting date.");
    const exam: Exam = {
      id: id || crypto.randomUUID(),
      kind: "Exam",
      date,
      title,
      info,
      endDate,
    };
    update(`${id ? "Edited" : "Added"} Exam: ${title}`, (d) => {
      if (id)
        d.items = d.items.map((i) => (i.id === id ? { ...i, ...exam } : i));
      else d.items.push(exam);
    });
    setForm(null);
  };

  const remove = (exam: Item) => {
    if (!confirm(`Delete ${exam.title}?`)) return;
    update(`Removed ${exam.title}`, (d) => {
      d.items = d.items.filter((i) => i.id !== exam.id);
    });
  };

  const open = (value: typeof blank) => {
    setForm(value);
    setError("");
  };

  return (
    <div className="ex">
      <div className="ex-top">
        <div>
          <h2>Academic Exams</h2>
          <p>
            University calendar · {exams.length} scheduled exams · Today is{" "}
            {today}
          </p>
        </div>
        <div>
          <button onClick={exportCsv}>⤓ Export report</button>
          {canEdit && (
            <button className="ex-main" onClick={() => open(blank)}>
              + Add Exam
            </button>
          )}
        </div>
      </div>

      <form
        className="ex-top"
        onSubmit={(e) => {
          e.preventDefault();
          setQuery(text);
        }}
      >
        <div>
          <select
            aria-label="Category"
            value={type}
            onChange={(e) => setType(e.target.value)}
          >
            <option value="">Category: All</option>
            {TYPES.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
          <select
            aria-label="Status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="">Status: All</option>
            {["Upcoming", "Today", "Completed"].map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </div>
        <div>
          <input
            aria-label="Search"
            placeholder="Search exam..."
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <button className="ex-main">Search</button>
        </div>
      </form>

      <div className="ex-card">
        <table>
          <thead>
            <tr>
              {[
                "Exam",
                "Starting date",
                "Ending date",
                "Time",
                "Category",
                "Status",
              ].map((h) => (
                <th key={h}>{h}</th>
              ))}
              {canEdit && <th className="ex-end">Actions</th>}
            </tr>
          </thead>
          <tbody>
            {shown.map((i) => (
              <tr key={i.id}>
                <td>
                  <b>{i.title}</b>
                </td>
                <td className="ex-mono">
                  {i.date}
                  <small>{dayOf(i.date)}</small>
                </td>
                <td className="ex-mono">
                  {endOf(i)}
                  <small>{dayOf(endOf(i))}</small>
                </td>
                <td className="ex-mono">All day</td>
                <td>
                  <span className="ex-pill ex-type">{typeOf(i.title)}</span>
                </td>
                <td>
                  <span className={`ex-pill ex-${statusOf(i)}`}>
                    {statusOf(i)}
                  </span>
                </td>
                {canEdit && (
                  <td className="ex-end">
                    <button
                      onClick={() =>
                        open({
                          id: i.id,
                          date: i.date,
                          title: i.title,
                          info: i.info,
                          endDate: endOf(i),
                        })
                      }
                    >
                      Edit
                    </button>
                    <button className="ex-delete" onClick={() => remove(i)}>
                      Delete
                    </button>
                  </td>
                )}
              </tr>
            ))}
            {!shown.length && (
              <tr>
                <td colSpan={canEdit ? 7 : 6}>No exams match these filters.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {form && (
        <div className="ex-shade">
          <div className="ex-dialog" role="dialog" aria-modal="true">
            <h3>{form.id ? "Edit exam" : "Add exam"}</h3>
            <label>
              Exam name
              <input
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
              />
            </label>
            <label>
              Starting date
              <input
                type="date"
                value={form.date}
                onChange={(e) => setForm({ ...form, date: e.target.value })}
              />
            </label>
            <label>
              Ending date
              <input
                type="date"
                min={form.date}
                value={form.endDate}
                onChange={(e) => setForm({ ...form, endDate: e.target.value })}
              />
            </label>
            {error && <p role="alert">{error}</p>}
            <button className="ex-main" onClick={save}>
              Save
            </button>
            <button onClick={() => setForm(null)}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}
