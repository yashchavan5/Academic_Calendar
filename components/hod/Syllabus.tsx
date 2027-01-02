"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { TERM } from "@/lib/data";
import { add, DAYS, group, sessions, uniq, useStore } from "@/lib/store";
import type { Session } from "@/lib/types";
import "./Syllabus.css";

type PacingStatus = "critical" | "behind" | "ontrack";
type DrawerTab = "units" | "faculty" | "schedule";

type UnitItem = {
  title: string;
  completed: number;
  planned: number;
  state: "Completed" | "In Progress" | "Pending";
};

type WeekDelivery = {
  week: string;
  range: string;
  planned: number;
  actual: number;
};

type CourseSummary = {
  id: string;
  code: string;
  subject: string;
  program: string;
  degree: string;
  division: string | null;
  year: string;
  yearNumber: number;
  totalYears: number;
  school: string;
  faculty: string;
  scheduleSummary: string;
  completed: number;
  planned: number;
  dueByToday: number;
  percent: number;
  expectedPercent: number;
  lectureDiff: number;
  percentDiff: number;
  status: PacingStatus;
  statusLabel: string;
  varianceText: string;
  lastLogged: string;
  note: string;
  units: UnitItem[];
  weeks: WeekDelivery[];
};

const DEFAULT_UNIT_TITLES = [
  "Unit I: Core Foundations & Framing",
  "Unit II: Applied Doctrines & Case Studies",
  "Unit III: System & Analytical Models",
  "Unit IV: Practice, Labs & Implementation",
  "Unit V: Revision, Assessment & Synthesis",
];

const YEARS = ["1st Year", "2nd Year"];
const DIVISIONS = Array.from({ length: 26 }, (_, i) =>
  String.fromCharCode(65 + i),
);

function extractDivision(program: string): string | null {
  const m = program.match(/\bDiv\s+([A-Z])\b/i);
  return m ? m[1].toUpperCase() : null;
}

function getDegreeInfo(program: string): {
  degree: string;
  totalYears: number;
} {
  if (/\bB\.Arch\b/i.test(program)) return { degree: "B.Arch", totalYears: 5 };
  if (/\b(BBA\s+LLB|BA\s+LLB|LLB)\b/i.test(program))
    return { degree: "BBA LLB", totalYears: 5 };
  if (/\bB\.Tech\b/i.test(program)) return { degree: "B.Tech", totalYears: 4 };
  if (/\bB\.Des\b/i.test(program)) return { degree: "B.Des", totalYears: 4 };
  if (/\bB\.Sc\b/i.test(program)) return { degree: "B.Sc", totalYears: 3 };
  if (/\bBA\s+Film\b/i.test(program))
    return { degree: "BA Film", totalYears: 3 };
  if (/\bBA\b/i.test(program)) return { degree: "BA", totalYears: 3 };
  if (/\bBBA\b/i.test(program)) return { degree: "BBA", totalYears: 3 };
  if (/\bM\.Tech\b/i.test(program)) return { degree: "M.Tech", totalYears: 2 };
  if (/\bMCA\b/i.test(program)) return { degree: "MCA", totalYears: 2 };
  if (/\bMBA\b/i.test(program)) return { degree: "MBA", totalYears: 2 };
  return { degree: program.split(" ")[0] || "Program", totalYears: 4 };
}

function extractYearInfo(program: string): {
  year: string;
  yearNumber: number;
} {
  const m = program.match(/\bSem\s+(I|II|III|IV|V|VI|VII|VIII|IX|X)\b/i);
  if (!m) return { year: "1st Year", yearNumber: 1 };
  const sem = m[1].toUpperCase();
  if (sem === "I" || sem === "II") return { year: "1st Year", yearNumber: 1 };
  if (sem === "III" || sem === "IV") return { year: "2nd Year", yearNumber: 2 };
  if (sem === "V" || sem === "VI") return { year: "3rd Year", yearNumber: 3 };
  if (sem === "VII" || sem === "VIII")
    return { year: "4th Year", yearNumber: 4 };
  return { year: "5th Year", yearNumber: 5 };
}

function formatCode(school: string, slotId: string): string {
  const prefix =
    school
      .replace(/[^A-Za-z]/g, "")
      .slice(0, 3)
      .toUpperCase() || "CRS";
  const num = slotId.replace(/\D/g, "").padStart(3, "0");
  return `${prefix}-${num}`;
}

function initials(name: string): string {
  const parts = name
    .replace(/^(Dr\.|Prof\.|Mr\.|Ms\.|Ar\.|Adv\.)\s+/i, "")
    .trim()
    .split(/\s+/);
  return parts
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

function classifyStatus(
  lectureDiff: number,
  percentDiff: number,
): {
  status: PacingStatus;
  label: string;
} {
  if (lectureDiff <= -2 || percentDiff <= -8) {
    return { status: "critical", label: "Critical Delay" };
  }
  if (lectureDiff < 0 || percentDiff < -2) {
    return { status: "behind", label: "Behind Pace" };
  }
  return { status: "ontrack", label: "On Track" };
}

function buildUnits(list: Session[]): UnitItem[] {
  const plannedTotal = list.length;
  const completedTotal = list.filter((s) => s.status === "Completed").length;
  const loggedTopics = uniq(list.map((s) => s.topic ?? "").filter(Boolean));

  const titles = DEFAULT_UNIT_TITLES.map(
    (fallback, idx) => loggedTopics[idx] ?? fallback,
  );
  const unitCount = Math.min(
    titles.length,
    Math.max(1, Math.min(5, plannedTotal)),
  );
  const base = Math.floor(plannedTotal / unitCount);
  const rem = plannedTotal % unitCount;

  let remainingCompleted = completedTotal;
  return titles.slice(0, unitCount).map((title, idx) => {
    const planned = base + (idx < rem ? 1 : 0);
    const completed = Math.min(planned, remainingCompleted);
    remainingCompleted = Math.max(0, remainingCompleted - completed);
    const state: UnitItem["state"] =
      completed >= planned
        ? "Completed"
        : completed > 0
          ? "In Progress"
          : "Pending";
    return { title, completed, planned, state };
  });
}

function buildWeeks(list: Session[], today: string): WeekDelivery[] {
  const start = TERM.from;
  const endLimit =
    today < TERM.from ? TERM.from : today > TERM.to ? TERM.to : today;
  const weeks: WeekDelivery[] = [];
  let cursor = start;
  let index = 1;

  while (cursor <= endLimit) {
    const weekEnd = add(cursor, 6);
    const inWeek = list.filter(
      (s) => s.on >= cursor && s.on <= weekEnd && s.on <= endLimit,
    );
    if (inWeek.length > 0 || weeks.length < 4) {
      weeks.push({
        week: `Week ${index}`,
        range: `${cursor.slice(5)} – ${weekEnd.slice(5)}`,
        planned: inWeek.length,
        actual: inWeek.filter((s) => s.status === "Completed").length,
      });
    }
    cursor = add(cursor, 7);
    index += 1;
  }
  return weeks;
}

function buildCourseSummary(list: Session[], today: string): CourseSummary {
  const first = list[0];
  const planned = list.length;
  const completed = list.filter((s) => s.status === "Completed").length;
  const dueByToday = list.filter((s) => s.on <= today).length;
  const percent = planned ? Math.round((100 * completed) / planned) : 0;
  const expectedPercent = planned
    ? Math.round((100 * dueByToday) / planned)
    : 0;
  const lectureDiff = completed - dueByToday;
  const percentDiff = percent - expectedPercent;
  const { status, label } = classifyStatus(lectureDiff, percentDiff);

  const absLec = Math.abs(lectureDiff);
  const lecUnit = absLec === 1 ? "lecture" : "lectures";
  const varianceText =
    lectureDiff === 0
      ? `On target (${percentDiff >= 0 ? "+" : ""}${percentDiff}%)`
      : `${lectureDiff > 0 ? "+" : "-"}${absLec} ${lecUnit} (${percentDiff >= 0 ? "+" : ""}${percentDiff}%)`;

  const completedSessions = list.filter((s) => s.status === "Completed");
  const latestDone = completedSessions.at(-1);
  const lastLogged = !latestDone
    ? "No lectures logged yet"
    : latestDone.on === today
      ? `Today · ${latestDone.at}`
      : latestDone.on;

  const pendingReq = list.find((s) => s.request);
  const missedPast = list.filter(
    (s) => s.on < today && s.status === "Not marked",
  ).length;
  const note = pendingReq
    ? `Pending ${pendingReq.request!.action.toLowerCase()} request on ${pendingReq.on}${latestDone?.topic ? ` · Last covered: ${latestDone.topic}` : ""}.`
    : latestDone?.topic
      ? `Latest logged topic: ${latestDone.topic}.${missedPast ? ` ${missedPast} earlier session(s) still unmarked.` : ""}`
      : missedPast
        ? `${missedPast} scheduled session(s) before today are still unmarked.`
        : "Course schedule is initialized for the current semester.";

  const dayTimes = uniq(
    list.map((s) => `${DAYS[s.day]} ${s.at} · Room ${s.room}`),
  );
  const primaryFaculty = list.find((s) => !s.sub)?.who ?? first.who;
  const { degree, totalYears } = getDegreeInfo(first.program);
  const { year, yearNumber } = extractYearInfo(first.program);

  return {
    id: `${first.subject}::${first.program}`,
    code: formatCode(first.school, first.id),
    subject: first.subject,
    program: first.program,
    degree,
    division: extractDivision(first.program),
    year,
    yearNumber,
    totalYears,
    school: first.school,
    faculty: primaryFaculty,
    scheduleSummary: dayTimes.slice(0, 2).join(" | "),
    completed,
    planned,
    dueByToday,
    percent,
    expectedPercent,
    lectureDiff,
    percentDiff,
    status,
    statusLabel: label,
    varianceText,
    lastLogged,
    note,
    units: buildUnits(list),
    weeks: buildWeeks(list, today),
  };
}

export default function Syllabus() {
  const { data, user, today, update } = useStore();
  const [yearFilter, setYearFilter] = useState<string>("all");
  const [divisionFilter, setDivisionFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [openMenu, setOpenMenu] = useState<"year" | "division" | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>("units");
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
        setSelectedId(null);
        setOpenMenu(null);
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

  const courses = useMemo(() => {
    const allTerm = sessions(data, TERM.from, TERM.to).filter(
      (s) => s.status !== "Cancelled",
    );
    const scoped = allTerm.filter(
      (s) =>
        user.role === "Admin" ||
        (user.role === "HOD" ? s.school === user.school : s.who === user.name),
    );
    return Object.values(group(scoped, (s) => `${s.subject}::${s.program}`))
      .map((list) => buildCourseSummary(list, today))
      .sort(
        (a, b) =>
          a.percentDiff - b.percentDiff || a.subject.localeCompare(b.subject),
      );
  }, [data, user, today]);

  const metrics = useMemo(() => {
    const totalPlanned = courses.reduce((n, c) => n + c.planned, 0);
    const totalDue = courses.reduce((n, c) => n + c.dueByToday, 0);
    const benchmarkPct = totalPlanned
      ? Math.round((100 * totalDue) / totalPlanned)
      : 0;
    const weekNum = Math.max(
      1,
      Math.floor(
        (Date.parse(today + "T00:00Z") - Date.parse(TERM.from + "T00:00Z")) /
          (7 * 864e5),
      ) + 1,
    );
    return { benchmarkPct, weekNum };
  }, [courses, today]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return courses.filter((c) => {
      const matchYear = yearFilter === "all" || c.year === yearFilter;
      const matchDiv =
        divisionFilter === "all" || c.division === divisionFilter;
      const matchQuery =
        !q ||
        c.subject.toLowerCase().includes(q) ||
        c.faculty.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        c.program.toLowerCase().includes(q);
      return matchYear && matchDiv && matchQuery;
    });
  }, [courses, yearFilter, divisionFilter, search]);

  const selectedCourse = useMemo(
    () => courses.find((c) => c.id === selectedId) ?? null,
    [courses, selectedId],
  );

  const exportCsv = () => {
    const q = (v: unknown) =>
      `"${String(v ?? "")
        .replace(/^[=+\-@]/, "'$&")
        .replace(/"/g, '""')}"`;
    const rows = filtered.map((c) =>
      [
        c.code,
        c.subject,
        c.year,
        c.division ? `Div ${c.division}` : "-",
        c.program,
        c.faculty,
        c.completed,
        c.planned,
        `${c.percent}%`,
        c.statusLabel,
        c.varianceText,
      ]
        .map(q)
        .join(","),
    );
    const csv = [
      "code,subject,year,division,class,faculty,completed,planned,progress,status,variance",
      ...rows,
    ].join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "syllabus-report.csv";
    a.click();
    setToast(`Exported ${filtered.length} course(s) to syllabus-report.csv`);
  };

  const remindCourse = (course: CourseSummary) => {
    update(
      `Sent pacing reminder to ${course.faculty} for ${course.subject}`,
      () => {},
    );
    setToast(`Pacing reminder sent to ${course.faculty}`);
  };

  const scopeLabel = user.school ? `School of ${user.school}` : "All Schools";

  return (
    <div className="syl">
      {/* Page Header */}
      <section className="syl-header">
        <div className="syl-title-wrap">
          <h2 className="syl-title">Syllabus Progress</h2>
          <p className="syl-subtitle">
            {scopeLabel}
            {yearFilter !== "all" ? ` · ${yearFilter}` : ""}
            {divisionFilter !== "all" ? ` · Div ${divisionFilter}` : ""} · Week{" "}
            {metrics.weekNum} benchmark is{" "}
            <span className="syl-mono">{metrics.benchmarkPct}%</span>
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
        </div>
      </section>

      {/* Toolbar & Table */}
      <section className="syl-table-section">
        <div className="syl-toolbar">
          <div className="syl-filters" ref={filtersRef}>
            {/* Years 1st-4th Button with Dropdown */}
            <div className="syl-menu-wrap">
              <button
                type="button"
                className={`syl-btn syl-filter-btn ${yearFilter !== "all" ? "active" : ""}`}
                aria-haspopup="listbox"
                aria-expanded={openMenu === "year"}
                onClick={() =>
                  setOpenMenu((m) => (m === "year" ? null : "year"))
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
                  Years: {yearFilter === "all" ? "All (1st–4th)" : yearFilter}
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
              {openMenu === "year" && (
                <div
                  className="syl-menu"
                  role="listbox"
                  aria-label="Select year 1st to 4th"
                >
                  <button
                    type="button"
                    role="option"
                    aria-selected={yearFilter === "all"}
                    className={`syl-menu-item ${yearFilter === "all" ? "selected" : ""}`}
                    onClick={() => {
                      setYearFilter("all");
                      setOpenMenu(null);
                    }}
                  >
                    <span>All years</span>
                    <span className="syl-mono syl-menu-count">
                      {courses.length}
                    </span>
                  </button>
                  {YEARS.map((y) => {
                    const count = courses.filter((c) => c.year === y).length;
                    const active = yearFilter === y;
                    return (
                      <button
                        key={y}
                        type="button"
                        role="option"
                        aria-selected={active}
                        className={`syl-menu-item ${active ? "selected" : ""}`}
                        onClick={() => {
                          setYearFilter(y);
                          setOpenMenu(null);
                        }}
                      >
                        <span>{y}</span>
                        <span className="syl-mono syl-menu-count">{count}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Division A-Z Button with Dropdown */}
            <div className="syl-menu-wrap">
              <button
                type="button"
                className={`syl-btn syl-filter-btn ${divisionFilter !== "all" ? "active" : ""}`}
                aria-haspopup="listbox"
                aria-expanded={openMenu === "division"}
                onClick={() =>
                  setOpenMenu((m) => (m === "division" ? null : "division"))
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
                  <rect x="3" y="3" width="7" height="7" rx="1" />
                  <rect x="14" y="3" width="7" height="7" rx="1" />
                  <rect x="3" y="14" width="7" height="7" rx="1" />
                  <rect x="14" y="14" width="7" height="7" rx="1" />
                </svg>
                <span>
                  Division:{" "}
                  {divisionFilter === "all"
                    ? "All (A–Z)"
                    : `Div ${divisionFilter}`}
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
              {openMenu === "division" && (
                <div
                  className="syl-menu syl-div-menu"
                  role="listbox"
                  aria-label="Select division A to Z"
                >
                  <button
                    type="button"
                    role="option"
                    aria-selected={divisionFilter === "all"}
                    className={`syl-menu-item ${divisionFilter === "all" ? "selected" : ""}`}
                    onClick={() => {
                      setDivisionFilter("all");
                      setOpenMenu(null);
                    }}
                  >
                    <span>All divisions</span>
                    <span className="syl-mono syl-menu-count">
                      {courses.length}
                    </span>
                  </button>
                  <div className="syl-div-grid">
                    {DIVISIONS.map((letter) => {
                      const count = courses.filter(
                        (c) => c.division === letter,
                      ).length;
                      const active = divisionFilter === letter;
                      return (
                        <button
                          key={letter}
                          type="button"
                          role="option"
                          aria-selected={active}
                          className={`syl-div-cell ${active ? "selected" : ""} ${count > 0 ? "has-data" : ""}`}
                          onClick={() => {
                            setDivisionFilter(letter);
                            setOpenMenu(null);
                          }}
                          title={`Div ${letter} (${count} subject${count === 1 ? "" : "s"})`}
                        >
                          Div {letter}
                        </button>
                      );
                    })}
                  </div>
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
                aria-label="Search subject or faculty"
                placeholder="Search subject or faculty..."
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
                    <th scope="col">Subject &amp; faculty</th>
                    <th scope="col">Class</th>
                    <th scope="col">Completed / planned</th>
                    <th scope="col">Syllabus progress</th>
                    <th scope="col">Pacing status</th>
                    <th scope="col">Details</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((item) => (
                    <tr
                      key={item.id}
                      tabIndex={0}
                      onClick={() => {
                        setSelectedId(item.id);
                        setDrawerTab("units");
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setSelectedId(item.id);
                          setDrawerTab("units");
                        }
                      }}
                    >
                      <td>
                        <span className="syl-subj-name">{item.subject}</span>
                        <span className="syl-subj-meta">
                          {item.code} · {item.faculty}
                        </span>
                      </td>
                      <td>
                        <span className="syl-class-name">{item.program}</span>
                        <span className="syl-subj-meta">
                          {item.year} · {item.totalYears}-yr {item.degree}
                        </span>
                      </td>
                      <td>
                        <span className="syl-mono">
                          {item.completed} / {item.planned}
                        </span>
                      </td>
                      <td>
                        <div className="syl-prog-wrap">
                          <div
                            className="syl-track"
                            title={`Target pace: ${item.expectedPercent}%`}
                          >
                            <div
                              className={`syl-fill ${item.status}`}
                              style={{ width: `${item.percent}%` }}
                            />
                          </div>
                          <span className="syl-mono">{item.percent}%</span>
                        </div>
                      </td>
                      <td>
                        <span className={`syl-badge ${item.status}`}>
                          <span
                            className={`syl-dot-sm syl-dot ${item.status}`}
                            aria-hidden="true"
                          />
                          {item.statusLabel}
                        </span>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="syl-view-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedId(item.id);
                            setDrawerTab("units");
                          }}
                        >
                          View units
                          <svg
                            width="16"
                            height="16"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            aria-hidden="true"
                          >
                            <polyline points="9 18 15 12 9 6" />
                          </svg>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="syl-empty">
              <h3>No matching subjects found</h3>
              <p>
                Clear your search, division, or year filter to view all{" "}
                {courses.length} course(s).
              </p>
              <button
                type="button"
                className="syl-btn syl-btn-subtle"
                onClick={() => {
                  setYearFilter("all");
                  setDivisionFilter("all");
                  setSearch("");
                }}
              >
                Reset filters
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Slide-Over Detail Drawer */}
      {selectedCourse && (
        <>
          <div className="syl-backdrop" onClick={() => setSelectedId(null)} />
          <aside
            className="syl-drawer"
            role="dialog"
            aria-modal="true"
            aria-labelledby="syl-drawer-title"
          >
            <header className="syl-drawer-head">
              <div>
                <div className="syl-drawer-code-row">
                  <span className="syl-mono syl-drawer-code">
                    {selectedCourse.code}
                  </span>
                  <span className={`syl-badge ${selectedCourse.status}`}>
                    <span
                      className={`syl-dot-sm syl-dot ${selectedCourse.status}`}
                      aria-hidden="true"
                    />
                    {selectedCourse.statusLabel}
                  </span>
                </div>
                <h2 id="syl-drawer-title" className="syl-drawer-title">
                  {selectedCourse.subject}
                </h2>
                <p className="syl-drawer-sub">
                  {selectedCourse.program} · {selectedCourse.year} (
                  {selectedCourse.totalYears}-yr {selectedCourse.degree}) ·{" "}
                  {selectedCourse.faculty}
                </p>
              </div>
              <button
                type="button"
                className="syl-icon-btn"
                aria-label="Close drawer"
                onClick={() => setSelectedId(null)}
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

            <div className="syl-drawer-metrics">
              <div>
                <span className="syl-metric-label">Delivered</span>
                <span className="syl-mono syl-metric-val">
                  {selectedCourse.completed} / {selectedCourse.planned} (
                  {selectedCourse.percent}%)
                </span>
              </div>
              <div>
                <span className="syl-metric-label">Pace variance</span>
                <span
                  className={`syl-mono syl-metric-val ${selectedCourse.status}`}
                >
                  {selectedCourse.varianceText}
                </span>
              </div>
              <div>
                <span className="syl-metric-label">Last logged</span>
                <span className="syl-metric-val">
                  {selectedCourse.lastLogged}
                </span>
              </div>
            </div>

            <div
              role="tablist"
              aria-label="Subject details"
              className="syl-drawer-tabs"
            >
              {(["units", "faculty", "schedule"] as DrawerTab[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  role="tab"
                  aria-selected={drawerTab === t}
                  className={`syl-drawer-tab ${drawerTab === t ? "active" : ""}`}
                  onClick={() => setDrawerTab(t)}
                >
                  {t === "units"
                    ? "Units"
                    : t === "faculty"
                      ? "Faculty"
                      : "Schedule"}
                </button>
              ))}
            </div>

            <div className="syl-drawer-body">
              {drawerTab === "units" && (
                <>
                  <div className="syl-info-box">
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      aria-hidden="true"
                      style={{ flexShrink: 0, marginTop: 1 }}
                    >
                      <circle cx="12" cy="12" r="10" />
                      <line x1="12" y1="16" x2="12" y2="12" />
                      <line x1="12" y1="8" x2="12.01" y2="8" />
                    </svg>
                    <span>{selectedCourse.note}</span>
                  </div>
                  {selectedCourse.units.map((u) => {
                    const pct = u.planned
                      ? Math.round((u.completed / u.planned) * 100)
                      : 0;
                    const badgeType =
                      u.state === "Completed"
                        ? "ontrack"
                        : u.state === "In Progress"
                          ? "behind"
                          : "neutral";
                    return (
                      <div key={u.title} className="syl-unit-card">
                        <div className="syl-unit-head">
                          <span className="syl-unit-title">{u.title}</span>
                          <span className={`syl-badge ${badgeType}`}>
                            {u.state}
                          </span>
                        </div>
                        <div className="syl-unit-bar-row">
                          <div className="syl-unit-track">
                            <div
                              className="syl-unit-fill"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="syl-mono syl-drawer-code">
                            {u.completed} / {u.planned}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </>
              )}

              {drawerTab === "faculty" && (
                <>
                  <div className="syl-faculty-card">
                    <div className="syl-faculty-top">
                      <div className="syl-avatar">
                        {initials(selectedCourse.faculty)}
                      </div>
                      <div>
                        <div className="syl-subj-name">
                          {selectedCourse.faculty}
                        </div>
                        <div className="syl-subj-meta">
                          School of {selectedCourse.school}
                        </div>
                      </div>
                    </div>
                    <div className="syl-kv-list">
                      <div className="syl-kv">
                        <span>Assigned class</span>
                        <span>{selectedCourse.program}</span>
                      </div>
                      <div className="syl-kv">
                        <span>Weekly timetable</span>
                        <span>
                          {selectedCourse.scheduleSummary || "See timetable"}
                        </span>
                      </div>
                      <div className="syl-kv">
                        <span>Last session logged</span>
                        <span>{selectedCourse.lastLogged}</span>
                      </div>
                    </div>
                  </div>
                  <div className="syl-info-box">
                    <span>{selectedCourse.note}</span>
                  </div>
                </>
              )}

              {drawerTab === "schedule" && (
                <>
                  <span className="syl-metric-label">
                    Weekly lecture delivery (up to today)
                  </span>
                  <div className="syl-week-list">
                    {selectedCourse.weeks.map((w) => (
                      <div key={w.week} className="syl-week-row">
                        <span>
                          <strong>{w.week}</strong>{" "}
                          <span
                            className="syl-subj-meta"
                            style={{ display: "inline" }}
                          >
                            ({w.range})
                          </span>
                        </span>
                        <div className="syl-week-nums">
                          <span style={{ color: "#45464f" }}>
                            Planned: {w.planned}
                          </span>
                          <span
                            className="syl-mono"
                            style={{
                              color:
                                w.actual < w.planned ? "#ba1a1a" : "#196b51",
                              fontWeight: 600,
                            }}
                          >
                            Actual: {w.actual}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>

            <footer className="syl-drawer-foot">
              <button
                type="button"
                className="syl-btn"
                onClick={() => setSelectedId(null)}
              >
                Close
              </button>
              <button
                type="button"
                className="syl-btn syl-btn-primary"
                onClick={() => remindCourse(selectedCourse)}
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
                  <line x1="22" y1="2" x2="11" y2="13" />
                  <polygon points="22 2 15 22 11 13 2 9 22 2" />
                </svg>
                Send pacing reminder
              </button>
            </footer>
          </aside>
        </>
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
