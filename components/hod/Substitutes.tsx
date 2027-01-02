"use client";
import { useEffect, useState } from "react";
import { PERIODS } from "@/lib/data";
import { add, DAYS, iso, sessions, uniq, useStore, weekday } from "@/lib/store";
import type { Rec, Session } from "@/lib/types";
import "../shared/TeacherCalendar.css";

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII"];
const YEARS = ["1st Year", "2nd Year"];
// "B.Tech AIDS Sem V Div A" -> 3rd Year, Division A
const yearOf = (p: string) =>
  YEARS[Math.floor(ROMAN.indexOf(p.match(/Sem ([IVX]+)/)?.[1] ?? "") / 2)];
const divOf = (p: string) => p.match(/Div ([A-Z])/)?.[1];
// The subject chosen for the substitute is saved on the class record
const subjectOf = (s: Session) => (s as { subSubject?: string }).subSubject;
// "MCA Sem I Div A" -> { name: "MCA 1st Year (Sem I)", div: "Div A" }
const classInfo = (program: string) => {
  const m = program.match(/^(.*?) Sem ([IVX]+)(?: Div ([A-E]))?$/);
  if (!m) return { name: program, div: "" };
  const year = ["1st", "2nd", "3rd", "4th"][Math.ceil((ROMAN.indexOf(m[2]) + 1) / 2) - 1];
  return { name: `${m[1]} ${year} Year (Sem ${m[2]})`, div: m[3] ? `Div ${m[3]}` : "" };
};
// A class is locked from the minute it starts
const hasStarted = (s: Session, now: Date) =>
  `${s.on}T${s.at}` <= `${iso(now)}T${now.toTimeString().slice(0, 5)}`;

export default function Substitutes() {
  const { data, allData, user, today, update } = useStore();
  const [date, setDate] = useState(
    weekday(today) === 0 ? add(today, 1) : today,
  );
  const [year, setYear] = useState("");
  const [div, setDiv] = useState("");
  // The change waiting for Yes / No. An empty sub means "remove the substitute".
  const [pending, setPending] = useState<{ key: string; sub?: string } | null>(
    null,
  );
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(timer);
  }, []);

  // Monday to Saturday of this week (next week if today is Sunday)
  const monday = add(today, weekday(today) === 0 ? 1 : 1 - weekday(today));
  const dates = [0, 1, 2, 3, 4, 5].map((i) => add(monday, i));
  const day = sessions(data, date, date);
  const list = day.filter(
    (s) =>
      s.school === user.school &&
      (!year || yearOf(s.program) === year) &&
      (!div || divOf(s.program) === div),
  );
  const divisions = uniq(
    data.slots
      .filter((s) => s.school === user.school)
      .map((s) => divOf(s.program) ?? ""),
  ).filter(Boolean);

  const save = (s: Session, text: string, change: Partial<Rec> & { subSubject?: string }) =>
    update(`${text}: ${s.subject}, ${s.on} ${s.at}`, (d) => {
      d.records[s.key] = {
        ...(d.records[s.key] ?? { status: "Not marked" }),
        ...change,
      };
    });
  // Checked again on click, because the class may have started while the page was open
  const locked = (s: Session) => {
    if (!hasStarted(s, new Date())) return false;
    setNow(new Date());
    setPending(null);
    alert("This class time has passed. No changes can be made.");
    return true;
  };
  const free = (s: Session) =>
    data.users.filter(
      (u) =>
        u.role === "Professor" &&
        u.name !== s.who &&
        u.name !== s.teacher &&
        !sessions(allData, date, date).some(
          (o) => o.at === s.at && o.who === u.name && o.status !== "Cancelled",
        ),
    );

  const card = (s: Session) => {
    const asked = s.request?.action === "Sub" ? s.request.sub : undefined;
    const past = hasStarted(s, now);
    const open = s.status === "Not marked" && !past;
    const confirming = pending?.key === s.key ? pending : null;

    const accept = () => {
      if (locked(s) || !asked) return;
      // The requested teacher may already be the current substitute
      if (asked !== s.sub && !free(s).some((u) => u.name === asked))
        return alert("That teacher is not free. Reject the request.");
      save(s, "Substitute accepted", { sub: asked, request: undefined });
    };
    const reject = () => {
      if (locked(s)) return;
      save(s, "Substitute rejected", { request: undefined, ...(s.sub ? {} : { subSubject: undefined }) });
    };
    const yes = () => {
      if (!confirming || locked(s)) return;
      const { sub } = confirming;
      if (sub && !free(s).some((u) => u.name === sub)) {
        setPending(null);
        return alert("That teacher is now busy. Choose someone else.");
      }
      const text = !sub ? "Substitute removed" : s.sub ? `Substitute changed from ${s.sub} to ${sub}` : `Substitute ${sub} assigned`;
      save(s, text, { sub, subSubject: undefined });
      setPending(null);
    };

    return (
      <article key={s.key} className={`tc-card ${s.type === "Lab" ? "lab" : ""}`}>
        <div className="tc-head-row"><b className="tc-type">{s.type}</b><b style={{ color:  "#770c31", fontWeight: 800 }}>{classInfo(s.program).div || s.at}</b></div>
        <h4>{s.subject}</h4>
        <p>{classInfo(s.program).name}</p>
        <p>📍 Room {s.room}</p>
        <p>👤 <span style={s.sub ? { fontWeight: 800, color: "#0f172a" } : undefined}>{s.who}</span>{s.sub && ` (for ${s.teacher})`}</p>
        {(s.sub || asked) && subjectOf(s) && <p style={{ fontWeight: 800, color: "#0f172a" }}>📘 Substitute subject: {subjectOf(s)}</p>}
        <div className="tc-foot">
          <span className={`tc-status ${s.status.replace(" ", "")}`}>
            {s.sub ? "Substituted" : s.status}
          </span>
          {past && <p>🔒 Time passed, no changes allowed</p>}
          {open && (
            <div className="tc-acts">
              {asked ? (
                <>
                  <p>Requested: {asked}</p>
                  <button className="ok" onClick={accept}>
                    Accept
                  </button>
                  <button onClick={reject}>Reject</button>
                </>
              ) : confirming ? (
                <>
                  <p>
                    {!confirming.sub
                      ? `Remove ${s.sub} as substitute?`
                      : s.sub
                        ? `Change substitute from ${s.sub} to ${confirming.sub}?`
                        : `Assign ${confirming.sub} as substitute?`}
                  </p>
                  <button className="ok" onClick={yes}>
                    Yes
                  </button>
                  <button onClick={() => setPending(null)}>No</button>
                </>
              ) : (
                <>
                  <select
                    aria-label={`Substitute for ${s.subject}`}
                    value=""
                    onChange={(e) => {
                      if (!locked(s))
                        setPending({ key: s.key, sub: e.target.value });
                    }}
                  >
                    <option value="" disabled>
                      {s.sub ? "Change substitute…" : "Assign substitute…"}
                    </option>
                    {free(s).map((u) => (
                      <option key={u.name}>{u.name}</option>
                    ))}
                  </select>
                  {s.sub && (
                    <button
                      onClick={() => {
                        if (!locked(s)) setPending({ key: s.key });
                      }}
                    >
                      Remove
                    </button>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </article>
    );
  };

  return (
    <div className="tc">
      <div className="tc-top">
        <div>
          <h2>Substitutes</h2>
          <p>
            {DAYS[weekday(date)]}, {date}
          </p>
        </div>
        <div className="tc-box">
          <select
            aria-label="Year"
            value={year}
            onChange={(e) => setYear(e.target.value)}
          >
            <option value="">All years</option>
            {YEARS.map((y) => (
              <option key={y}>{y}</option>
            ))}
          </select>
          <select
            aria-label="Division"
            value={div}
            onChange={(e) => setDiv(e.target.value)}
          >
            <option value="">All divisions</option>
            {divisions.map((d) => (
              <option key={d} value={d}>
                Division {d}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="tc-box tc-row">
        <span>
          {list.length} classes · {list.filter((s) => s.sub).length} substituted
          · {list.filter((s) => s.request?.action === "Sub").length} requests
          pending
        </span>
        <span className="tc-grow" />
        {["Lecture", "Lab", "Event", "Exam"].map((k) => (
          <span key={k} className={`tc-key ${k}`}>
            {k}
          </span>
        ))}
        <button className="tc-export" onClick={() => window.print()}>
          🖨 Export PDF / Print
        </button>
      </div>

      <div className="tc-row">
        {dates.map((d) => (
          <button
            key={d}
            className={d === date ? "on" : ""}
            onClick={() => setDate(d)}
          >
            {DAYS[weekday(d)]}{" "}
            {new Date(d).toLocaleDateString("en-GB", {
              day: "numeric",
              month: "short",
              timeZone: "UTC",
            })}
          </button>
        ))}
      </div>

      <div className="tc-box tc-scroll">
        <div
          className="tc-grid"
          style={{ gridTemplateColumns: "100px minmax(240px, 1fr)" }}
        >
          <div className="tc-head">Period</div>
          <div className={date === today ? "tc-head tc-now" : "tc-head"}>
            {DAYS[weekday(date)]} {date === today && <small>Today</small>}
            {data.items
              .filter((i) => i.date === date)
              .map((i) => (
                <span key={i.id} className="tc-tag">
                  {i.kind}: {i.title}
                </span>
              ))}
          </div>
          {PERIODS.map((p, i) => {
            const here = list.filter((s) => s.at.slice(0, 2) === p.slice(0, 2));
            return [
              <div key={p} className="tc-period">
                <b>Period {i + 1}</b>
                <small>{p}</small>
              </div>,
              <div
                key={p + date}
                className={date === today ? "tc-cell tc-now" : "tc-cell"}
              >
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns:
                      "repeat(auto-fill, minmax(260px, 290px))",
                    gap: 8,
                  }}
                >
                  {here.map(card)}
                </div>
              </div>,
            ];
          })}
        </div>
      </div>
    </div>
  );
}
