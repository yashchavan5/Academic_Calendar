"use client";

import { useState } from "react";
import { PERIODS, TERM } from "@/lib/data";
import {
  add,
  clashes,
  DAYS,
  fullDayItems,
  lectureEvent,
  sessions,
  useStore,
  weekday,
} from "@/lib/store";
import type { Change, Rec, Session } from "@/lib/types";
import "../shared/TeacherCalendar.css";

// "MCA Sem I Div A" -> { name: "MCA 1st Year (Sem I)", div: "Div A" }
const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII"];
const classInfo = (program: string) => {
  const m = program.match(/^(.*?) Sem ([IVX]+)(?: Div ([A-E]))?$/);
  if (!m) return { name: program, div: "" };
  const year = ["1st", "2nd", "3rd", "4th"][Math.ceil((ROMAN.indexOf(m[2]) + 1) / 2) - 1];
  return { name: `${m[1]} ${year} Year (Sem ${m[2]})`, div: m[3] ? `Div ${m[3]}` : "" };
};

const VIEWS = ["Week", "Day", "Month", "Lab timetable"];
const monday = (d: string) => add(d, -((weekday(d) + 6) % 7));
const short = (d: string) =>
  new Date(d).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
const shiftMonth = (d: string, n: number) =>
  new Date(Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1 + n, 1))
    .toISOString()
    .slice(0, 10);

export default function TeacherCalendar() {
  const { data, user, today, update } = useStore();
  const [edit, setEdit] = useState<{ s: Session; action: "Move" | "Sub" | "Done" } | null>(null);
  const [form, setForm] = useState({ date: "", start: "", sub: "", subject: "", present: "", total: "" });
  const [note, setNote] = useState({ key: "", text: "" });
  const [view, setView] = useState("Week");
  const [date, setDate] = useState(today);

  const week = [0, 1, 2, 3, 4, 5].map((i) => add(monday(date), i));
  const days = view === "Day" ? [date] : week;
  const first = monday(date.slice(0, 8) + "01");
  const month = Array.from({ length: 42 }, (_, i) => add(first, i));
  const all =
    view === "Month"
      ? sessions(data, first, add(first, 41))
      : sessions(data, week[0], week[5]);
  const mine = (s: Session) => s.who === user.name; // who = the person actually taking the class
  const shown = all.filter(
    (s) => mine(s) && (view !== "Lab timetable" || s.type === "Lab"),
  );
  const clash = (s: Session) => all.some((o) => clashes(s, o));
  const own = all.filter(
    (s) =>
      s.who === user.name && s.status !== "Cancelled" && week.includes(s.on),
  );
  const holiday = (d: string) => data.items.filter((i) => i.date === d);

  const move = (n: number) =>
    setDate(
      view === "Month"
        ? shiftMonth(date, n)
        : add(date, n * (view === "Day" ? 1 : 7)),
    );
  const openDay = (d: string) => {
    setDate(d);
    setView("Day");
  };

  const time = new Date().toTimeString().slice(0, 5);
  const stamp = `${today}T${time}`;
  const end = (t: string) =>
    `${String(Number(t.slice(0, 2)) + 1).padStart(2, "0")}${t.slice(2)}`;
  // Saves into the same records your store already keeps
  const save = (s: Session, text: string, change: Partial<Rec>) =>
    update(`${text}: ${s.subject}, ${s.on}`, (d) => {
      d.records[s.key] = {
        ...(d.records[s.key] ?? { status: "Not marked" }),
        ...change,
      };
    });
  const busyAt = (day: string, start: string) =>
    sessions(data, day, day).filter(
      (o) => o.at === start && o.status !== "Cancelled",
    );
  const submit = () => {
    if (!edit) return;
    const { s, action } = edit;
    const fail = (text: string) => setNote({ key: "form", text });
    let request: Change;
    if (action === "Done") {
      const present = Number(form.present),
        total = Number(form.total);
      const filled = form.present !== "" || form.total !== "";
      if (
        filled &&
        !(
          Number.isInteger(present) &&
          Number.isInteger(total) &&
          total > 0 &&
          present >= 0 &&
          present <= total
        )
      )
        return fail("Check the present and total numbers.");
      save(s, "Completed", {
        status: "Completed",
        request: undefined,
        ...(filled ? { present, total } : {}),
      });
      return setEdit(null);
    }
    if (action === "Sub") {
      if (!form.subject) return fail("Choose a subject.");
      if (!form.sub) return fail("Choose a substitute teacher.");
      request = { action, sub: form.sub };
      // Saved on the record itself, so the subject stays after the HOD approves
      save(s, "Sub requested", { request, subSubject: form.subject } as Partial<Rec>);
      return setEdit(null);
    } else {
      if (
        !form.date ||
        form.date < TERM.from ||
        form.date > TERM.to ||
        weekday(form.date) === 0 ||
        fullDayItems(data, form.date).length > 0
      )
        return fail("Choose a working day within the term.");
      if (`${form.date}T${form.start}` <= stamp)
        return fail("Choose a time in the future.");
      if (
        sessions(data, form.date, form.date).some((o) =>
          clashes({ ...s, on: form.date, at: form.start }, o),
        )
      )
        return fail("The room, teacher or class is already booked then.");
      request = { action, date: form.date, start: form.start };
    }
    save(s, `${action} requested`, { request });
    setEdit(null);
  };
  const open = (s: Session, action: "Move" | "Sub" | "Done") => {
    setEdit({ s, action });
    setForm({ date: s.on, start: s.at, sub: "", subject: "", present: "", total: "" });
    setNote({ key: "", text: "" });
  };

  const card = (s: Session) => {
    const from = `${s.on}T${s.at}`;
    const ended = stamp >= `${s.on}T${end(s.at)}`;
    const closed = s.status === "Completed" || s.status === "Cancelled";
    const label =
      s.status !== "Not marked"
        ? s.status
        : ended
          ? "Not marked"
          : stamp >= from
            ? "Ongoing"
            : "Upcoming";
    const mark = (status: Rec["status"]) => {
      if (stamp < from)
        return setNote({
          key: s.key,
          text: `Available from ${s.at} on ${short(s.on)}.`,
        });
      setNote({ key: "", text: "" });
      if (status === "Completed") return open(s, "Done");
      save(s, status, { status });
    };
    const event = lectureEvent(data, s);
    return (
      <article
        key={s.key}
        className={`tc-card ${s.type === "Lab" ? "lab" : ""} ${clash(s) ? "clash" : ""}`}
      >
        <div className="tc-head-row">
          <b className="tc-type">{s.type}</b>
          {clash(s) ? <b className="tc-warn">⚠ Clash</b> : <time>{s.at}</time>}
          {classInfo(s.program).div && (
            <b style={{ color: "#770c31", fontWeight: 800 }}>
              {classInfo(s.program).div}
            </b>
          )}
        </div>
        <h4>{event?.title ?? s.subject}</h4>
        <p>{classInfo(s.program).name}</p>
        {event ? (
          <>
            <p>📌 Venue: {event.venue}</p>
            {event.agenda && <p>Agenda: {event.agenda}</p>}
          </>
        ) : (
          <p>📍 Room {s.room}</p>
        )}
        <p>👤 {s.who}</p>
        <div className="tc-foot">
          <span className={`tc-status ${label.replace(" ", "")}`}>{label}</span>

          {s.request && <p>{s.request.action} requested, waiting for approval</p>}
          {(s.sub || s.request?.action === "Sub") && (s as { subSubject?: string }).subSubject && <p>📘 Substitute subject: {(s as { subSubject?: string }).subSubject}</p>}
          {s.who === user.name && s.status !== "Cancelled" && (
            <div className="tc-acts">
              {closed ? (
                <button
                  onClick={() =>
                    save(s, "Reopened", {
                      status: "Not marked",
                      present: undefined,
                      total: undefined,
                    })
                  }
                >
                  Undo
                </button>
              ) : (
                <>
                  {s.status === "Not marked" && !ended && (
                    <button className="go" onClick={() => mark("Started")}>
                      ▶ Start
                    </button>
                  )}
                  <button className="ok" onClick={() => mark("Completed")}>
                    ✓ Done
                  </button>
                  {s.status !== "Not marked" ? null : s.request ? (
                    <button
                      onClick={() =>
                        save(s, "Request withdrawn", { request: undefined })
                      }
                    >
                      Withdraw request
                    </button>
                  ) : (
                    <>
                      <button
                        onClick={() =>
                          save(s, "Cancel requested", {
                            request: { action: "Cancel" },
                          })
                        }
                      >
                        Cancel
                      </button>
                      <button onClick={() => open(s, "Move")}>Move</button>
                      <button onClick={() => open(s, "Sub")}>Sub</button>
                    </>
                  )}
                </>
              )}
            </div>
          )}
          {note.key === s.key && (
            <p className="tc-warn" role="status">
              {note.text}
            </p>
          )}
        </div>
      </article>
    );
  };

  return (
    <div className="tc">
      <div className="tc-top">
        <div>
          <h2>
            {view === "Lab timetable"
              ? "Lab timetable"
              : "My teaching timetable"}
          </h2>
          <p>
            {view === "Lab timetable"
              ? `Lab sessions this week for ${user.name}.`
              : `Classes and rooms for ${user.name}.`}
          </p>
        </div>
        <div className="tc-box">
          {VIEWS.map((v) => (
            <button
              key={v}
              className={v === view ? "on" : ""}
              onClick={() => setView(v)}
            >
              {v}
            </button>
          ))}
        </div>
      </div>

      <div className="tc-box tc-row">
        {view !== "Month" && view !== "Lab timetable" && (
          <span>
            <b>{own.length}</b> classes this week,{" "}
            <b className="red">{own.filter(clash).length}</b> clashing
          </span>
        )}
        <span className="tc-grow" />
        <button aria-label="Previous" onClick={() => move(-1)}>
          ‹
        </button>
        <b>
          {view === "Month"
            ? new Date(date).toLocaleDateString("en-GB", {
                month: "long",
                year: "numeric",
                timeZone: "UTC",
              })
            : view === "Day"
              ? short(date)
              : `${short(week[0])} – ${short(week[5])}`}
        </b>
        <button aria-label="Next" onClick={() => move(1)}>
          ›
        </button>
        <button onClick={() => setDate(today)}>Today</button>
      </div>

      <div className="tc-box tc-row">
        {["Lecture", "Lab", "Event", "Exam"].map((k) => (
          <span key={k} className={`tc-key ${k}`}>
            {k}
          </span>
        ))}
        <span className="tc-grow" />
        <button className="tc-export" onClick={() => window.print()}>
          🖨 Export PDF / Print
        </button>
      </div>

      {view === "Day" && (
        <div className="tc-row">
          {week.map((d) => (
            <button
              key={d}
              className={d === date ? "on" : ""}
              onClick={() => setDate(d)}
            >
              {DAYS[weekday(d)]} {short(d)}
            </button>
          ))}
        </div>
      )}

      <div className="tc-box tc-scroll">
        {view === "Month" ? (
          <div className="tc-month">
            {[1, 2, 3, 4, 5, 6, 0].map((n) => (
              <strong key={n}>{DAYS[n]}</strong>
            ))}
            {month.map((d) => (
              <button
                key={d}
                className={`${d.slice(0, 7) !== date.slice(0, 7) ? "tc-dim" : ""} ${d === today ? "tc-now" : ""}`}
                onClick={() => openDay(d)}
              >
                <b>{Number(d.slice(8))}</b>
                {holiday(d).map((i) => (
                  <span key={i.id} className="tc-tag">
                    {i.title}
                  </span>
                ))}
                {shown
                  .filter((s) => s.on === d)
                  .map((s) => (
                    <span
                      key={s.key}
                      className={s.type === "Lab" ? "tc-chip lab" : "tc-chip"}
                    >
                      {s.at} {s.subject}
                    </span>
                  ))}
              </button>
            ))}
          </div>
        ) : (
          <div
            className="tc-grid"
            style={{
              gridTemplateColumns: `100px repeat(${days.length}, minmax(${view === "Day" ? 240 : 190}px, 1fr))`,
            }}
          >
                        <div className="tc-head">Period</div>
            {days.map((d) => (
              <div
                key={d}
                className={d === today ? "tc-head tc-now" : "tc-head"}
              >
                {DAYS[weekday(d)]}{" "}
                <small>{d === today ? "Today" : short(d)}</small>
                {holiday(d)
                  .filter((i) => !i.slotId && !fullDayItems(data, d).includes(i))
                  .map((i) => (
                    <span key={i.id} className="tc-tag">
                      {i.title}
                    </span>
                  ))}
              </div>
            ))}
            {PERIODS.map((p, i) => [
              <div key={p} className="tc-period">
                <b>Period {i + 1}</b>
                <small>{p}</small>
              </div>,
              ...days.map((d) => {
                const events = fullDayItems(data, d);
                if (events.length)
                  return i === 0 ? (
                    <div
                      key={p + d}
                      className="tc-cell tc-fullday"
                      style={{ gridRow: `span ${PERIODS.length}` }}
                    >
                      {events.map((e) => (
                        <div key={e.id}>
                          <strong>{e.title}</strong>
                          <div style={{ fontSize: 14 }}>{e.info}</div>
                        </div>
                      ))}
                    </div>
                  ) : null;
                return (
                  <div
                    key={p + d}
                    className={d === today ? "tc-cell tc-now" : "tc-cell"}
                  >
                    {shown
                      .filter(
                        (s) => s.on === d && s.at.slice(0, 2) === p.slice(0, 2),
                      )
                      .map(card)}
                  </div>
                );
              }),
            ])}
          </div>
        )}
      </div>

      {edit && (
        <div className="tc-shade">
          <div className="tc-dialog" role="dialog" aria-modal="true">
            <h3>
              {edit.action === "Move"
                ? "Move"
                : edit.action === "Done"
                  ? "Attendance for"
                  : "Substitute for"}{" "}
              {edit.s.subject}
            </h3>
            {edit.action === "Done" ? (
              <>
                <label>
                  Present
                  <input
                    type="number"
                    min="0"
                    value={form.present}
                    onChange={(e) =>
                      setForm({ ...form, present: e.target.value })
                    }
                  />
                </label>
                <label>
                  Total
                  <input
                    type="number"
                    min="1"
                    value={form.total}
                    onChange={(e) =>
                      setForm({ ...form, total: e.target.value })
                    }
                  />
                </label>
              </>
            ) : edit.action === "Move" ? (
              <>
                <label>
                  Date
                  <input
                    type="date"
                    value={form.date}
                    max={TERM.to}
                    onChange={(e) => setForm({ ...form, date: e.target.value })}
                  />
                </label>
                <label>
                  Time
                  <select
                    value={form.start}
                    onChange={(e) =>
                      setForm({ ...form, start: e.target.value })
                    }
                  >
                    {PERIODS.map((p) => (
                      <option key={p}>{p}</option>
                    ))}
                  </select>
                </label>
              </>
            ) : (
              <>
              <label>Subject
                <select value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value, sub: "" })}>
                  <option value="">Choose…</option>
                  {Array.from(new Set(data.slots.filter((x) => x.school === edit.s.school).map((x) => x.subject))).sort().map((n) => <option key={n}>{n}</option>)}
                </select>
              </label>
              <label>Teacher
                <select value={form.sub} onChange={(e) => setForm({ ...form, sub: e.target.value })}>
                  <option value="">Choose…</option>
                  {data.users.filter((u) => u.role === "Professor" && u.school === edit.s.school && u.name !== edit.s.who && !busyAt(edit.s.on, edit.s.at).some((o) => o.who === u.name) && data.slots.some((x) => x.teacher === u.name && x.subject === form.subject)).map((u) => <option key={u.name}>{u.name}</option>)}
                </select>
              </label>
              </>
            )}
            {edit.action === "Sub" && form.subject && !data.users.some((u) => u.role === "Professor" && u.school === edit.s.school && u.name !== edit.s.who && !busyAt(edit.s.on, edit.s.at).some((o) => o.who === u.name) && data.slots.some((x) => x.teacher === u.name && x.subject === form.subject)) && <p>No teacher of this subject is free at this time.</p>}
            {note.key === "form" && <p className="tc-warn" role="alert">{note.text}</p>}
            <button className="on" onClick={submit}>{edit.action === "Done" ? "Confirm Done" : "Send request"}</button>
            <button onClick={() => setEdit(null)}>Close</button>
          </div>
        </div>
      )}
    </div>
  );
}
