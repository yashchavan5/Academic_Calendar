"use client";
import { useState } from "react";
import { PERIODS, TERM } from "@/lib/data";
import { DAYS, sessions, useStore, weekday } from "@/lib/store";
import { ClassCard } from "../shared/ClassCard";
import "../shared/TeacherCalendar.css";

const YEARS = ["1st Year", "2nd Year"];
const DIVISIONS = [
  ["A", "B"],
  ["A", "B"],
];
const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII"];
// Reads year and division from names like "B.Tech AIDS Sem III Div A"
const yearOf = (program: string) =>
  Math.ceil((ROMAN.indexOf(program.match(/Sem ([IVX]+)/)?.[1] ?? "") + 1) / 2);
const divisionOf = (program: string) => program.match(/Div ([A-E])/)?.[1];

export default function LiveToday() {
  const { data, user, today } = useStore();
  const [year, setYear] = useState(1);
  const [division, setDivision] = useState("A");
  const [all, setAll] = useState(false);
  const term = sessions(data, TERM.from, TERM.to).filter(
    (s) => s.school === user.school,
  );
  const l = term.filter((s) => {
    const div = divisionOf(s.program);
    // a class with no division is for the whole batch
    return (
      s.on === today &&
      (all || (yearOf(s.program) === year && (!div || div === division)))
    );
  });
  return (
    <div className="tc tc-live">
      <div className="tc-top">
        <div>
          <h2>Live today</h2>
          <p>
            {DAYS[weekday(today)]}, {today}
          </p>
        </div>
        <div className="tc-box">
          <button className={all ? "on" : ""} onClick={() => setAll(!all)}>
            All
          </button>
          <select
            aria-label="Year"
            value={year}
            onChange={(e) => {
              setAll(false);
              setYear(Number(e.target.value));
              setDivision("A");
            }}
          >
            {YEARS.map((y, i) => (
              <option key={y} value={i + 1}>
                {y}
              </option>
            ))}
          </select>
          <select
            aria-label="Division"
            value={division}
            onChange={(e) => {
              setAll(false);
              setDivision(e.target.value);
            }}
          >
            {DIVISIONS[year - 1].map((d) => (
              <option key={d} value={d}>
                Division {d}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="tc-box tc-row">
        {["Started", "Completed", "Not marked", "Cancelled"]
          .map(
            (k) =>
              `${l.filter((s) => s.status === k).length} ${k.toLowerCase()}`,
          )
          .join(" · ")}
        <span className="tc-grow" />
        <span className="tc-key Lecture">Lecture</span>
        <span className="tc-key Lab">Lab</span>
        <span className="tc-key Event">Event</span>
        <span className="tc-key Exam">Exam</span>
        <button className="tc-export" onClick={() => window.print()}>
          🖨 Export PDF / Print
        </button>
      </div>
      <div className="tc-box tc-scroll">
        <div
          className="tc-grid"
          style={{
            gridTemplateColumns: "100px minmax(260px, 1fr)",
            minWidth: 0,
          }}
        >
          <div className="tc-head">Period</div>
          <div className="tc-head tc-now">
            {DAYS[weekday(today)]} <small>Today</small>
            {data.items
              .filter((i) => i.date === today)
              .map((i) => (
                <span
                  key={i.id}
                  className="tc-tag"
                  style={
                    i.kind === "Exam"
                      ? { background: "#fff1f2", color: "#be123c" }
                      : undefined
                  }
                >
                  {i.kind}: {i.title}
                  {i.info && ` · ${i.info}`}
                </span>
              ))}
            {!data.items.some((i) => i.date === today) && (
              <small> · No events or exams today</small>
            )}
          </div>
          {PERIODS.map((p, i) => [
            <div key={p} className="tc-period">
              <b>Period {i + 1}</b>
              <small>{p}</small>
            </div>,
            <div
              key={p + "cell"}
              className="tc-cell tc-now"
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))",
                gap: 8,
                alignContent: "start",
              }}
            >
              {l
                .filter((s) => s.at.slice(0, 2) === p.slice(0, 2))
                .map((s) => (
                  <ClassCard key={s.key} s={s} fancy />
                ))}
            </div>,
          ])}
        </div>
      </div>
    </div>
  );
}
