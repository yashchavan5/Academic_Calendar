"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { add, group, sessions, uniq, useStore } from "@/lib/store";
import type { Session } from "@/lib/types";
import "../hod/Syllabus.css";

const RANGES = ["Latest day", "Today", "7 days", "30 days", "Custom"] as const;
type RangeOption = (typeof RANGES)[number];

const pct = (l: Session[]) => {
  const total = l.reduce((n, s) => n + (s.total ?? 0), 0);
  if (!total) return 0;
  return Math.round(
    (100 * l.reduce((n, s) => n + (s.present ?? 0), 0)) / total,
  );
};

function statusTone(percent: number): "ontrack" | "behind" | "critical" {
  if (percent >= 75) return "ontrack";
  if (percent >= 60) return "behind";
  return "critical";
}

function statusLabel(percent: number): string {
  if (percent >= 75) return "Healthy";
  if (percent >= 60) return "Monitor";
  return "Low";
}

function BreakdownCard({
  title,
  list,
  by,
}: {
  title: string;
  list: Session[];
  by: (s: Session) => string;
}) {
  const rows = Object.entries(group(list, by)).sort((a, b) =>
    a[0].localeCompare(b[0]),
  );

  return (
    <div className="syl-chart-card">
      <div className="syl-chart-head">
        <h3 className="syl-chart-title">{title}</h3>
      </div>
      <div className="syl-chart-body">
        {rows.length === 0 ? (
          <p className="syl-stat-note" style={{ margin: 0 }}>
            No attendance recorded in this range.
          </p>
        ) : (
          rows.map(([k, v]) => {
            const p = pct(v);
            const tone = statusTone(p);
            return (
              <div className="syl-chart-row" key={k}>
                <span className="syl-chart-key" title={k}>
                  {k}
                </span>
                <div className="syl-chart-track">
                  <div
                    className={`syl-fill ${tone}`}
                    style={{ width: `${p}%` }}
                  />
                </div>
                <span className="syl-mono syl-chart-val">{p}%</span>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

export default function Attendance() {
  const { data, user, today } = useStore();
  const [range, setRange] = useState<RangeOption>("Latest day");
  const [custom, setCustom] = useState({ from: today, to: today });
  const [schoolFilter, setSchoolFilter] = useState("all");
  const [deptOpen, setDeptOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const deptRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDeptOpen(false);
    };
    const onClickOutside = (e: MouseEvent) => {
      if (deptRef.current && !deptRef.current.contains(e.target as Node)) {
        setDeptOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClickOutside);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClickOutside);
    };
  }, []);

  const schools = useMemo(
    () => uniq(data.slots.map((s) => s.school)),
    [data.slots],
  );

  const recordedYear = useMemo(
    () =>
      sessions(data, add(today, -365), today).filter(
        (s) => s.total && s.total > 0,
      ),
    [data, today],
  );

  const schoolScoped = useMemo(
    () =>
      recordedYear.filter(
        (s) => schoolFilter === "all" || s.school === schoolFilter,
      ),
    [recordedYear, schoolFilter],
  );

  const last = schoolScoped.at(-1)?.on ?? today;
  const [from, to] =
    range === "Latest day"
      ? [last, last]
      : range === "Today"
        ? [today, today]
        : range === "Custom"
          ? [custom.from, custom.to]
          : [add(today, range === "7 days" ? -6 : -29), today];

  const list = useMemo(
    () => schoolScoped.filter((s) => s.on >= from && s.on <= to),
    [schoolScoped, from, to],
  );

  const totalPresent = useMemo(
    () => list.reduce((n, s) => n + (s.present ?? 0), 0),
    [list],
  );
  const totalPlaces = useMemo(
    () => list.reduce((n, s) => n + (s.total ?? 0), 0),
    [list],
  );
  const overallPct = pct(list);
  const schoolRows = useMemo(
    () =>
      Object.entries(group(list, (s) => s.school)).sort((a, b) =>
        a[0].localeCompare(b[0]),
      ),
    [list],
  );

  const scopeLabel =
    schoolFilter !== "all"
      ? schoolFilter
      : user.role === "HOD" && user.school
        ? user.school
        : "All Departments";

  const exportCsv = () => {
    const q = (v: unknown) =>
      `"${String(v ?? "")
        .replace(/^[=+\-@]/, "'$&")
        .replace(/"/g, '""')}"`;
    const rows = schoolRows.map(([dept, deptSessions]) => {
      const present = deptSessions.reduce((n, s) => n + (s.present ?? 0), 0);
      const total = deptSessions.reduce((n, s) => n + (s.total ?? 0), 0);
      const p = pct(deptSessions);
      return [
        dept,
        from,
        to,
        present,
        total,
        `${p}%`,
        deptSessions.length,
        statusLabel(p),
      ]
        .map(q)
        .join(",");
    });
    const csv = [
      "department,from,to,present,total,attendance_pct,classes_filed,status",
      ...rows,
    ].join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "attendance-report.csv";
    a.click();
    setToast("Attendance report exported");
  };

  return (
    <div className="syl">
      {/* Page Header */}
      <section className="syl-header">
        <div className="syl-title-wrap">
          <h2 className="syl-title">Attendance</h2>
          <p className="syl-subtitle">
            {scopeLabel} · <span className="syl-mono">{from}</span> to{" "}
            <span className="syl-mono">{to}</span>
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

      {/* Toolbar & Summary */}
      <section className="syl-table-section">
        <div className="syl-toolbar">
          <div className="syl-filters">
            <div
              className="syl-range-tabs"
              role="tablist"
              aria-label="Attendance date range"
            >
              {RANGES.map((r) => (
                <button
                  key={r}
                  type="button"
                  role="tab"
                  aria-selected={range === r}
                  className={`syl-range-btn ${range === r ? "active" : ""}`}
                  onClick={() => setRange(r)}
                >
                  {r}
                </button>
              ))}
            </div>

            {range === "Custom" && (
              <div className="syl-date-range">
                <input
                  type="date"
                  className="syl-date-input"
                  aria-label="From date"
                  value={custom.from}
                  onChange={(e) =>
                    setCustom({ ...custom, from: e.target.value })
                  }
                />
                <span className="syl-stat-note">to</span>
                <input
                  type="date"
                  className="syl-date-input"
                  aria-label="To date"
                  value={custom.to}
                  onChange={(e) => setCustom({ ...custom, to: e.target.value })}
                />
              </div>
            )}

            {schools.length > 1 && (
              <div className="syl-menu-wrap" ref={deptRef}>
                <button
                  type="button"
                  className={`syl-btn syl-filter-btn ${schoolFilter !== "all" ? "active" : ""}`}
                  aria-haspopup="listbox"
                  aria-expanded={deptOpen}
                  onClick={() => setDeptOpen((o) => !o)}
                >
                  <span>
                    Department: {schoolFilter === "all" ? "All" : schoolFilter}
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
                {deptOpen && (
                  <div
                    className="syl-menu"
                    role="listbox"
                    aria-label="Filter by department"
                  >
                    <button
                      type="button"
                      role="option"
                      aria-selected={schoolFilter === "all"}
                      className={`syl-menu-item ${schoolFilter === "all" ? "selected" : ""}`}
                      onClick={() => {
                        setSchoolFilter("all");
                        setDeptOpen(false);
                      }}
                    >
                      <span>All departments</span>
                      <span className="syl-mono syl-menu-count">
                        {recordedYear.length}
                      </span>
                    </button>
                    {schools.map((s) => (
                      <button
                        key={s}
                        type="button"
                        role="option"
                        aria-selected={schoolFilter === s}
                        className={`syl-menu-item ${schoolFilter === s ? "selected" : ""}`}
                        onClick={() => {
                          setSchoolFilter(s);
                          setDeptOpen(false);
                        }}
                      >
                        <span>{s}</span>
                        <span className="syl-mono syl-menu-count">
                          {recordedYear.filter((r) => r.school === s).length}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Summary Strip */}
        <div className="syl-stat-grid">
          <div className="syl-stat-card">
            <span className="syl-stat-label">Overall attendance</span>
            <div className="syl-stat-row">
              <span className="syl-stat-value">
                {list.length ? `${overallPct}%` : "No data"}
              </span>
              {list.length > 0 && (
                <span className={`syl-badge ${statusTone(overallPct)}`}>
                  <span
                    className={`syl-dot-sm syl-dot ${statusTone(overallPct)}`}
                    aria-hidden="true"
                  />
                  {statusLabel(overallPct)}
                </span>
              )}
            </div>
          </div>

          <div className="syl-stat-card">
            <span className="syl-stat-label">Students present</span>
            <div className="syl-stat-row">
              <span className="syl-stat-value syl-mono">
                {totalPresent} / {totalPlaces}
              </span>
            </div>
          </div>

          <div className="syl-stat-card">
            <span className="syl-stat-label">Classes reported</span>
            <div className="syl-stat-row">
              <span className="syl-stat-value syl-mono">{list.length}</span>
            </div>
          </div>
        </div>
      </section>

      {/* Department Summary Table */}
      <section className="syl-table-section">
        <div className="syl-card-table">
          {schoolRows.length > 0 ? (
            <div className="syl-table-scroll">
              <table className="syl-table">
                <thead>
                  <tr>
                    <th scope="col">Department</th>
                    <th scope="col">Present / Total</th>
                    <th scope="col">Attendance %</th>
                    <th scope="col">Classes Filed</th>
                    <th scope="col">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {schoolRows.map(([dept, deptSessions]) => {
                    const p = pct(deptSessions);
                    const tone = statusTone(p);
                    const deptPresent = deptSessions.reduce(
                      (n, s) => n + (s.present ?? 0),
                      0,
                    );
                    const deptTotal = deptSessions.reduce(
                      (n, s) => n + (s.total ?? 0),
                      0,
                    );
                    return (
                      <tr key={dept}>
                        <td>
                          <span className="syl-class-name">{dept}</span>
                        </td>
                        <td>
                          <span className="syl-mono">
                            {deptPresent} / {deptTotal}
                          </span>
                        </td>
                        <td>
                          <div className="syl-prog-wrap">
                            <div className="syl-track">
                              <div
                                className={`syl-fill ${tone}`}
                                style={{ width: `${p}%` }}
                              />
                            </div>
                            <span className="syl-mono">{p}%</span>
                          </div>
                        </td>
                        <td>
                          <span className="syl-mono">
                            {deptSessions.length}
                          </span>
                        </td>
                        <td>
                          <span className={`syl-badge ${tone}`}>
                            <span
                              className={`syl-dot-sm syl-dot ${tone}`}
                              aria-hidden="true"
                            />
                            {statusLabel(p)}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="syl-empty">
              <h3>No attendance recorded in this range</h3>
              <p>Try picking a wider date range or resetting filters.</p>
              <button
                type="button"
                className="syl-btn syl-btn-subtle"
                onClick={() => {
                  setRange("Latest day");
                  setSchoolFilter("all");
                }}
              >
                Reset filters
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Daily Attendance & By Lecture Hour */}
      <section className="syl-chart-grid">
        <BreakdownCard title="Daily attendance" list={list} by={(s) => s.on} />
        <BreakdownCard title="By lecture hour" list={list} by={(s) => s.at} />
      </section>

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
