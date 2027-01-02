"use client";
import { useState } from "react";
import { classInfo, getSessionStudentInfo } from "@/lib/academic";
import { TERM, PERIODS } from "@/lib/data";
import {
  clashes,
  fullDayItems,
  lectureEvent,
  sessions,
  useStore,
  weekday,
} from "@/lib/store";
import type { Change, Data, Rec, Session } from "@/lib/types";

export function apply(d: Data, s: Session, c: Change) {
  const r: Rec = (d.records[s.key] ??= { status: "Not marked" });
  if (c.action === "Cancel") r.status = "Cancelled";
  if (c.action === "Move") {
    r.date = c.date;
    r.start = c.start;
  }
  if (c.action === "Sub") r.sub = c.sub;
}

export function ClassCard({
  s,
  readOnly,
  clash,
  fancy,
}: {
  s: Session;
  readOnly?: boolean;
  clash?: boolean;
  fancy?: boolean; // card design used on Live today
}) {
  const { data, allData, user, today, update } = useStore();
  const [form, setForm] = useState("");
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const label = `${s.subject}, ${s.program}, ${s.on} ${s.at}`;
  const set = (text: string, patch: Partial<Rec>) =>
    update(`${text}: ${label}`, (d) => {
      d.records[s.key] = {
        ...(d.records[s.key] ?? { status: "Not marked" }),
        ...patch,
      };
    });
  const open = (f: string) => {
    setForm(f);
    setA(f === "Move" ? s.on : "");
    setB(f === "Move" ? s.at : "");
  };
  const sameDay = sessions(allData, s.on, s.on);
  const free = data.users
    .filter(
      (u) =>
        u.role === "Professor" &&
        u.name !== s.who &&
        !sameDay.some(
          (o) => o.who === u.name && o.at === s.at && o.status !== "Cancelled",
        ),
    )
    .map((u) => u.name);

  const studentInfo = getSessionStudentInfo(s);
  const submit = () => {
    if (form === "Done") {
      const autoTotal = studentInfo.count;
      const presentTrim = a.trim();
      if (presentTrim) {
        if (autoTotal === null) {
          return alert("Student strength data is unavailable for this division/batch.");
        }
        const present = Number(presentTrim);
        if (!Number.isInteger(present) || present < 0 || present > autoTotal) {
          return alert(`Present must be between 0 and ${autoTotal}`);
        }
        set("Completed", {
          status: "Completed",
          request: undefined,
          present,
          total: autoTotal,
        });
      } else {
        set("Completed", {
          status: "Completed",
          request: undefined,
          ...(autoTotal !== null ? { total: autoTotal } : {}),
        });
      }
    } else {
      const c: Change =
        form === "Move"
          ? { action: "Move", date: a, start: b }
          : form === "Sub"
            ? { action: "Sub", sub: a }
            : { action: "Cancel" };
      if (c.action === "Sub" && !c.sub) return alert("Choose a professor");
      if (c.action === "Move") {
        if (
          !a ||
          a < today ||
          a > TERM.to ||
          weekday(a) === 0 ||
          fullDayItems(data, a).length > 0
        )
          return alert("Choose a working day in the term");
        if (
          sessions(allData, a, a).some((o) =>
            clashes({ ...s, on: a, at: b }, o),
          )
        )
          return alert("Room, faculty or class is busy then");
      }
      if (user.role === "Professor")
        set(`${c.action} requested`, { request: c });
      else update(`${c.action}: ${label}`, (d) => {
        apply(d, s, c);
        // a teacher assigned from this card has no chosen subject, so drop any old one
        if (c.action === "Sub") delete (d.records[s.key] as Rec & { subSubject?: string }).subSubject;
      });
    }
    setForm("");
  };

  const actions = (
    <>
      {!readOnly && s.status !== "Completed" && s.status !== "Cancelled" && (
        <div style={fancy ? { display: "contents" } : undefined}>
          {s.status === "Not marked" && s.on === today && (
            <button
              className="go"
              onClick={() => set("Started", { status: "Started" })}
            >
              ▶ Start
            </button>
          )}
          {s.on <= today && (
            <button className="ok" onClick={() => open("Done")}>
              ✓ Done
            </button>
          )}
          {s.status === "Not marked" &&
            ["Cancel", "Move", "Sub"].map((x) => (
              <button key={x} onClick={() => open(x)}>
                {x}
              </button>
            ))}
        </div>
      )}
      {!readOnly &&
        (s.status === "Completed" ||
          (s.status === "Cancelled" && user.role !== "Professor")) && (
          <button
            onClick={() =>
              set("Reopened", {
                status: "Not marked",
                present: undefined,
                total: undefined,
              })
            }
          >
            {fancy ? "Undo" : "Reopen"}
          </button>
        )}
    </>
  );
  const fields = (
    <>
      {form && (
        <div className="form">
          {form === "Done" && (
            <>
              <input
                type="number"
                min={0}
                max={studentInfo.count ?? undefined}
                placeholder="Present"
                value={a}
                onChange={(e) => setA(e.target.value)}
              />
              <input
                type="text"
                readOnly
                aria-readonly="true"
                aria-label="Total students"
                value={studentInfo.displayText}
                style={{ background: "#f8fafc", color: "#334155" }}
              />
            </>
          )}
          {form === "Move" && (
            <>
              <input
                type="date"
                aria-label="New date"
                value={a}
                onChange={(e) => setA(e.target.value)}
              />
              <select
                aria-label="New time"
                value={b}
                onChange={(e) => setB(e.target.value)}
              >
                {PERIODS.map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </select>
            </>
          )}
          {form === "Sub" && (
            <select
              aria-label="Substitute"
              value={a}
              onChange={(e) => setA(e.target.value)}
            >
              <option value="">Free faculty</option>
              {free.map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          )}
          <button className="on" onClick={submit}>
            Confirm {form}
          </button>
          <button onClick={() => setForm("")}>Close</button>
        </div>
      )}
    </>
  );

    const event = lectureEvent(data, s);

  if (fancy) {
    const begins = new Date(`${s.on}T${s.at}`).getTime();
    const status =
      s.status !== "Not marked"
        ? s.status
        : Date.now() < begins
          ? "Upcoming"
          : "Not marked";
    return (
      <article
        className={`tc-card ${s.type === "Lab" ? "lab" : ""} ${clash ? "clash" : ""}`}
      >
        <div className="tc-head-row">
          <span>
            <b className="tc-type">{s.type}</b>
            {s.labBatch && <span className="tc-batch-pill">Batch {s.labBatch}</span>}
          </span>
          <span>
            {classInfo(s.program).div && <b style={{ color: "#770c31", fontWeight: 800, marginRight: 5 }}>{classInfo(s.program).div}</b>}
            <time>{s.at}</time>
          </span>
        </div>
        <h4>{s.subject}</h4>
        <p>{classInfo(s.program).name}</p>
        <p>📍 Room {s.room}</p>
        <p>👤 <span style={s.sub ? { fontWeight: 800, color: "#0f172a" } : undefined}>{s.who}</span>{s.sub && ` (for ${s.teacher})`}</p>
        <p>👥 {studentInfo.displayText}</p>
        {s.sub && s.subSubject && (
          <p style={{ fontWeight: 800, color: "#0f172a" }}>📘 Substitute subject: {s.subSubject}</p>
        )}
        <div className="tc-foot">
          <span className={`tc-status ${status.replace(" ", "")}`}>
            {status}
          </span>
          {s.total ? (
            <p>
              <b>
                {s.present}/{s.total}
              </b>{" "}
              present
            </p>
          ) : null}
          {s.request && <p>{s.request.action} awaiting HOD</p>}
          <div className="tc-acts">{actions}</div>
          {fields}
        </div>
      </article>
    );
  }

  return (
    <div
      className={`card ${s.type === "Lab" ? "lab" : ""} ${clash ? "clash" : ""} ${s.status.replace(" ", "")}`}
    >
      <b>{s.subject}</b> {s.type === "Lab" && <em>LAB{s.labBatch ? ` · ${s.labBatch}` : ""}</em>}
      <div className="red">{classInfo(s.program).name}{classInfo(s.program).div && <b style={{ color: "#166534", fontWeight: 800 }}> · {classInfo(s.program).div}</b>}</div>
      <div>
        {s.who}
        {s.sub && " (substitute)"}
      </div>
      <small>
        {!readOnly && `${s.on} · ${s.at} · `}
        {event ? `Venue: ${event.venue}` : `Room ${s.room}`}
        {event?.agenda && ` · Agenda: ${event.agenda}`}
        <br />● {s.status}
        {s.total ? ` · ${s.present}/${s.total}` : ""}
        {s.request && ` · ${s.request.action} awaiting HOD`}
      </small>
      {actions}
      {fields}
    </div>
  );
}