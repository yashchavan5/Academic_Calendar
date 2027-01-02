"use client";
import { useState } from "react";
import { TERM, PERIODS } from "@/lib/data";
import { clashes, sessions, useStore, weekday } from "@/lib/store";
import type { Change, Data, Rec, Session } from "@/lib/types";

// "MCA Sem I Div A" -> { name: "MCA 1st Year (Sem I)", div: "Div A" }
const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII"];
const classInfo = (program: string) => {
  const m = program.match(/^(.*?) Sem ([IVX]+)(?: Div ([A-E]))?$/);
  if (!m) return { name: program, div: "" };
  const year = ["1st", "2nd", "3rd", "4th"][Math.ceil((ROMAN.indexOf(m[2]) + 1) / 2) - 1];
  return { name: `${m[1]} ${year} Year (Sem ${m[2]})`, div: m[3] ? `Div ${m[3]}` : "" };
};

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

  const submit = () => {
    if (form === "Done") {
      const present = Number(a),
        total = Number(b);
      if (a || b)
        if (
          !(
            Number.isInteger(present) &&
            Number.isInteger(total) &&
            total > 0 &&
            present >= 0 &&
            present <= total
          )
        )
          return alert("Check the present and total numbers");
      set("Completed", {
        status: "Completed",
        request: undefined,
        ...(b ? { present, total } : {}),
      });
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
          data.items.some((i) => i.kind === "Holiday" && i.date === a)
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
                placeholder="Present"
                value={a}
                onChange={(e) => setA(e.target.value)}
              />
              <input
                type="number"
                placeholder="Total"
                value={b}
                onChange={(e) => setB(e.target.value)}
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
          <b className="tc-type">{s.type}</b>
          <b style={{ color: "#770c31", fontWeight: 800 }}>{classInfo(s.program).div || s.at}</b>
        </div>
        <h4>{s.subject}</h4>
        <p>{classInfo(s.program).name}</p>
        <p>📍 Room {s.room}</p>

        <p>👤 <span style={s.sub ? { fontWeight: 800, color: "#0f172a" } : undefined}>{s.who}</span>{s.sub && ` (for ${s.teacher})`}</p>
        {s.sub && (s as { subSubject?: string }).subSubject && (
          <p style={{ fontWeight: 800, color: "#0f172a" }}>📘 Substitute subject: {(s as { subSubject?: string }).subSubject}</p>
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
      <b>{s.subject}</b> {s.type === "Lab" && <em>LAB</em>}
      <div className="red">{classInfo(s.program).name}{classInfo(s.program).div && <b style={{ color: "#166534", fontWeight: 800 }}> · {classInfo(s.program).div}</b>}</div>
      <div>
        {s.who}
        {s.sub && " (substitute)"}
      </div>
      <small>
        {!readOnly && `${s.on} · ${s.at} · `}Room {s.room}
        <br />● {s.status}
        {s.total ? ` · ${s.present}/${s.total}` : ""}
        {s.request && ` · ${s.request.action} awaiting HOD`}
      </small>
      {actions}
      {fields}
    </div>
  );
}
