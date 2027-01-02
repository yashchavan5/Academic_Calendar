"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { uniq, useStore } from "@/lib/store";
import "../hod/Syllabus.css";

type AuditStatus = "completed" | "pending" | "closed";

type AuditRow = {
  index: number;
  title: string;
  category: string;
  department: string;
  date: string;
  assignedBy: string;
  assignedRole: string;
  status: AuditStatus;
  statusLabel: "Completed" | "Pending" | "Flagged";
  rawText: string;
};

type LogFormState = {
  title: string;
  category: string;
  department: string;
  status: "Completed" | "Pending" | "Flagged";
  assignedBy: string;
};

const AUDIT_CATEGORIES = [
  "Academic Session",
  "Schedule Change",
  "Timetable",
  "Calendar & Events",
  "Compliance Audit",
  "Administration",
];

function parseCategory(text: string): string {
  const lower = text.toLowerCase();
  if (lower.startsWith("audit:")) {
    const m = text.match(/^Audit\s*\[([^\]]+)\]:/i);
    if (m) return m[1];
    return "Compliance Audit";
  }
  if (
    lower.startsWith("completed:") ||
    lower.startsWith("started:") ||
    lower.startsWith("reopened:")
  ) {
    return "Academic Session";
  }
  if (
    lower.includes("move") ||
    lower.includes("sub") ||
    lower.includes("cancel") ||
    lower.includes("approved") ||
    lower.includes("rejected")
  ) {
    return "Schedule Change";
  }
  if (
    lower.includes("event") ||
    lower.includes("holiday") ||
    lower.includes("exam")
  ) {
    return "Calendar & Events";
  }
  if (
    lower.includes("published") ||
    lower.includes("scheduled") ||
    lower.includes("updated") ||
    lower.includes("deleted")
  ) {
    return "Timetable";
  }
  return "Administration";
}

function parseStatus(text: string): {
  status: AuditStatus;
  statusLabel: AuditRow["statusLabel"];
} {
  const lower = text.toLowerCase();
  if (
    lower.includes("[flagged]") ||
    lower.includes("rejected") ||
    lower.includes("deleted") ||
    lower.includes("removed") ||
    lower.includes("cancel")
  ) {
    return { status: "closed", statusLabel: "Flagged" };
  }
  if (
    lower.includes("[pending]") ||
    lower.includes("requested") ||
    lower.includes("started")
  ) {
    return { status: "pending", statusLabel: "Pending" };
  }
  return { status: "completed", statusLabel: "Completed" };
}

function inferDepartment(
  by: string,
  text: string,
  userSchoolMap: Record<string, string>,
  knownSchools: string[],
): string {
  const tagged = text.match(/\{Dept:\s*([^}]+)\}/i);
  if (tagged) return tagged[1].trim();
  if (userSchoolMap[by]) return userSchoolMap[by];
  for (const s of knownSchools) {
    if (s && text.toLowerCase().includes(s.toLowerCase())) return s;
  }
  if (/\b(B\.Tech|M\.Tech)\b/i.test(text)) return "Engineering";
  if (/\bBA\b/i.test(text)) return "Liberal Arts";
  if (/\b(B\.Des|B\.Arch)\b/i.test(text)) return "Design";
  if (/\b(MBA|BBA(?!\s+LLB))\b/i.test(text)) return "Management";
  if (/\bLLB\b/i.test(text)) return "Law";
  if (/\bB\.Sc\b/i.test(text)) return "Science";
  return "Central";
}

function cleanDisplayTitle(text: string): string {
  return text
    .replace(/^Audit\s*\[[^\]]+\]:\s*/i, "")
    .replace(/\s*\{Dept:\s*[^}]+\}/gi, "")
    .replace(/\s*\[(Completed|Pending|Flagged)\]/gi, "")
    .trim();
}

export default function AuditPage() {
  const { data, allData, user, update } = useStore();
  const canLogAudit = user.role !== "Professor";

  const [categoryFilter, setCategoryFilter] = useState("all");
  const [departmentFilter, setDepartmentFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState<"all" | AuditStatus>("all");
  const [search, setSearch] = useState("");
  const [openMenu, setOpenMenu] = useState<
    "category" | "department" | "status" | null
  >(null);

  const [selectedRow, setSelectedRow] = useState<AuditRow | null>(null);
  const [logModalOpen, setLogModalOpen] = useState(false);
  const [logForm, setLogForm] = useState<LogFormState>({
    title: "",
    category: "Compliance Audit",
    department: user.school || "Central",
    status: "Completed",
    assignedBy: user.name,
  });
  const [formError, setFormError] = useState("");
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
        setSelectedRow(null);
        setLogModalOpen(false);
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

  const userMaps = useMemo(() => {
    const schoolMap: Record<string, string> = {};
    const roleMap: Record<string, string> = {};
    for (const u of allData.users) {
      schoolMap[u.name] = u.school;
      roleMap[u.name] = u.dean ? `Dean · ${u.role}` : u.role;
    }
    return { schoolMap, roleMap };
  }, [allData.users]);

  const knownSchools = useMemo(
    () => uniq(allData.slots.map((s) => s.school)),
    [allData.slots],
  );

  const rows = useMemo<AuditRow[]>(() => {
    return data.audit.map((entry, idx) => {
      const category = parseCategory(entry.text);
      const department = inferDepartment(
        entry.by,
        entry.text,
        userMaps.schoolMap,
        knownSchools,
      );
      const { status, statusLabel } = parseStatus(entry.text);
      return {
        index: idx,
        title: cleanDisplayTitle(entry.text),
        category,
        department,
        date: entry.time,
        assignedBy: entry.by,
        assignedRole: userMaps.roleMap[entry.by] ?? "Staff",
        status,
        statusLabel,
        rawText: entry.text,
      };
    });
  }, [data.audit, userMaps, knownSchools]);

  const categories = useMemo(() => uniq(rows.map((r) => r.category)), [rows]);
  const departments = useMemo(
    () => uniq(rows.map((r) => r.department)),
    [rows],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      const matchCat =
        categoryFilter === "all" || r.category === categoryFilter;
      const matchDept =
        departmentFilter === "all" || r.department === departmentFilter;
      const matchStatus = statusFilter === "all" || r.status === statusFilter;
      const matchQuery =
        !q ||
        r.title.toLowerCase().includes(q) ||
        r.assignedBy.toLowerCase().includes(q) ||
        r.department.toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q) ||
        r.date.toLowerCase().includes(q);
      return matchCat && matchDept && matchStatus && matchQuery;
    });
  }, [rows, categoryFilter, departmentFilter, statusFilter, search]);

  const openLogModal = () => {
    setLogForm({
      title: "",
      category: "Compliance Audit",
      department: user.school || knownSchools[0] || "Central",
      status: "Completed",
      assignedBy: user.name,
    });
    setFormError("");
    setLogModalOpen(true);
  };

  const handleCreateAudit = () => {
    if (!logForm.title.trim()) {
      setFormError("Please enter an audit title or summary.");
      return;
    }
    const formattedText = `Audit [${logForm.category}]: ${logForm.title.trim()} {Dept: ${logForm.department}} [${logForm.status}]`;
    update(formattedText, (d) => {
      // update() already prepends to d.audit with user.name; override `by` if a different auditor was picked
      if (d.audit[0] && logForm.assignedBy.trim()) {
        d.audit[0].by = logForm.assignedBy.trim();
      }
    });
    setLogModalOpen(false);
    setToast("Audit entry recorded");
  };

  const exportCsv = () => {
    const q = (v: unknown) =>
      `"${String(v ?? "")
        .replace(/^[=+\-@]/, "'$&")
        .replace(/"/g, '""')}"`;
    const csvRows = filtered.map((r) =>
      [r.title, r.category, r.department, r.date, r.assignedBy, r.statusLabel]
        .map(q)
        .join(","),
    );
    const csv = [
      "title,category,department,date,assigned_person,status",
      ...csvRows,
    ].join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "audit-report.csv";
    a.click();
    setToast(
      `Exported ${filtered.length} audit entry(ies) to audit-report.csv`,
    );
  };

  return (
    <div className="syl">
      {/* Page Header */}
      <section className="syl-header">
        <div className="syl-title-wrap">
          <h2 className="syl-title">Audit Log &amp; Reviews</h2>
          <p className="syl-subtitle">
            Academic governance trail ·{" "}
            <span className="syl-mono">{rows.length}</span> recorded activities
            across departments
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
          {canLogAudit && (
            <button
              type="button"
              className="syl-btn syl-btn-primary"
              onClick={openLogModal}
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
              Log Audit Entry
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
                  aria-label="Filter by audit category"
                >
                  <button
                    type="button"
                    role="option"
                    aria-selected={categoryFilter === "all"}
                    className={`syl-menu-item ${categoryFilter === "all" ? "selected" : ""}`}
                    onClick={() => {
                      setCategoryFilter("all");
                      setOpenMenu(null);
                    }}
                  >
                    <span>All categories</span>
                    <span className="syl-mono syl-menu-count">
                      {rows.length}
                    </span>
                  </button>
                  {categories.map((cat) => (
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
                      <span>{cat}</span>
                      <span className="syl-mono syl-menu-count">
                        {rows.filter((r) => r.category === cat).length}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Department Filter */}
            <div className="syl-menu-wrap">
              <button
                type="button"
                className={`syl-btn syl-filter-btn ${departmentFilter !== "all" ? "active" : ""}`}
                aria-haspopup="listbox"
                aria-expanded={openMenu === "department"}
                onClick={() =>
                  setOpenMenu((m) => (m === "department" ? null : "department"))
                }
              >
                <span>
                  Department:{" "}
                  {departmentFilter === "all" ? "All" : departmentFilter}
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
              {openMenu === "department" && (
                <div
                  className="syl-menu"
                  role="listbox"
                  aria-label="Filter by department"
                >
                  <button
                    type="button"
                    role="option"
                    aria-selected={departmentFilter === "all"}
                    className={`syl-menu-item ${departmentFilter === "all" ? "selected" : ""}`}
                    onClick={() => {
                      setDepartmentFilter("all");
                      setOpenMenu(null);
                    }}
                  >
                    <span>All departments</span>
                    <span className="syl-mono syl-menu-count">
                      {rows.length}
                    </span>
                  </button>
                  {departments.map((dept) => (
                    <button
                      key={dept}
                      type="button"
                      role="option"
                      aria-selected={departmentFilter === dept}
                      className={`syl-menu-item ${departmentFilter === dept ? "selected" : ""}`}
                      onClick={() => {
                        setDepartmentFilter(dept);
                        setOpenMenu(null);
                      }}
                    >
                      <span>{dept}</span>
                      <span className="syl-mono syl-menu-count">
                        {rows.filter((r) => r.department === dept).length}
                      </span>
                    </button>
                  ))}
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
                <span>
                  Status:{" "}
                  {statusFilter === "all"
                    ? "All"
                    : statusFilter === "completed"
                      ? "Completed"
                      : statusFilter === "pending"
                        ? "Pending"
                        : "Flagged"}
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
                  aria-label="Filter by audit status"
                >
                  {(
                    [
                      ["all", "All statuses"],
                      ["completed", "Completed"],
                      ["pending", "Pending"],
                      ["closed", "Flagged"],
                    ] as ["all" | AuditStatus, string][]
                  ).map(([key, label]) => (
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
                      <span className="syl-mono syl-menu-count">
                        {key === "all"
                          ? rows.length
                          : rows.filter((r) => r.status === key).length}
                      </span>
                    </button>
                  ))}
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
                aria-label="Search audit action or person"
                placeholder="Search audit or auditor..."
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
                    <th scope="col">Audit Title / Action</th>
                    <th scope="col">Category</th>
                    <th scope="col">Department</th>
                    <th scope="col">Audit Date</th>
                    <th scope="col">Assigned Person</th>
                    <th scope="col">Status</th>
                    <th scope="col">Details</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((row) => {
                    const badgeClass =
                      row.status === "completed"
                        ? "ontrack"
                        : row.status === "pending"
                          ? "behind"
                          : "critical";
                    return (
                      <tr
                        key={`${row.index}-${row.date}-${row.assignedBy}`}
                        tabIndex={0}
                        onClick={() => setSelectedRow(row)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setSelectedRow(row);
                          }
                        }}
                      >
                        <td>
                          {(() => {
                            const sep = row.title.indexOf(": ");
                            if (sep > 0 && sep < 40) {
                              return (
                                <>
                                  <span className="syl-class-name">
                                    {row.title.slice(0, sep)}
                                  </span>
                                  <span className="syl-subj-meta">
                                    {row.title.slice(sep + 2)}
                                  </span>
                                </>
                              );
                            }
                            return (
                              <span className="syl-class-name">
                                {row.title}
                              </span>
                            );
                          })()}
                        </td>
                        <td>
                          <span className="syl-badge info">{row.category}</span>
                        </td>
                        <td>{row.department}</td>
                        <td>
                          <span className="syl-mono">{row.date}</span>
                        </td>
                        <td>
                          <span className="syl-class-name">
                            {row.assignedBy}
                          </span>
                          <span className="syl-subj-meta">
                            {row.assignedRole}
                          </span>
                        </td>
                        <td>
                          <span className={`syl-badge ${badgeClass}`}>
                            <span
                              className={`syl-dot-sm syl-dot ${
                                row.status === "completed"
                                  ? "ontrack"
                                  : row.status === "pending"
                                    ? "behind"
                                    : "critical"
                              }`}
                              aria-hidden="true"
                            />
                            {row.statusLabel}
                          </span>
                        </td>
                        <td>
                          <button
                            type="button"
                            className="syl-view-btn"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedRow(row);
                            }}
                          >
                            View details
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
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="syl-empty">
              <h3>No matching audit entries found</h3>
              <p>
                Clear your search or filters to view all {rows.length} audit
                entry(ies).
              </p>
              <button
                type="button"
                className="syl-btn syl-btn-subtle"
                onClick={() => {
                  setCategoryFilter("all");
                  setDepartmentFilter("all");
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

      {/* Slide-Over Audit Detail Drawer */}
      {selectedRow && (
        <>
          <div className="syl-backdrop" onClick={() => setSelectedRow(null)} />
          <aside
            className="syl-drawer"
            role="dialog"
            aria-modal="true"
            aria-labelledby="aud-drawer-title"
          >
            <header className="syl-drawer-head">
              <div>
                <div className="syl-drawer-code-row">
                  <span className="syl-badge info">{selectedRow.category}</span>
                  <span
                    className={`syl-badge ${
                      selectedRow.status === "completed"
                        ? "ontrack"
                        : selectedRow.status === "pending"
                          ? "behind"
                          : "critical"
                    }`}
                  >
                    {selectedRow.statusLabel}
                  </span>
                </div>
                <h2 id="aud-drawer-title" className="syl-drawer-title">
                  Audit Record
                </h2>
                <p className="syl-drawer-sub">
                  {selectedRow.department} · {selectedRow.date}
                </p>
              </div>
              <button
                type="button"
                className="syl-icon-btn"
                aria-label="Close drawer"
                onClick={() => setSelectedRow(null)}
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
                <span className="syl-metric-label">Department</span>
                <span className="syl-metric-val">{selectedRow.department}</span>
              </div>
              <div>
                <span className="syl-metric-label">Assigned Person</span>
                <span className="syl-metric-val">{selectedRow.assignedBy}</span>
              </div>
              <div>
                <span className="syl-metric-label">Status</span>
                <span
                  className={`syl-metric-val ${
                    selectedRow.status === "completed"
                      ? "ontrack"
                      : selectedRow.status === "pending"
                        ? "behind"
                        : "critical"
                  }`}
                >
                  {selectedRow.statusLabel}
                </span>
              </div>
            </div>

            <div className="syl-drawer-body">
              <div className="syl-faculty-card">
                <div
                  className="syl-kv-list"
                  style={{ borderTop: 0, paddingTop: 0 }}
                >
                  <div className="syl-kv">
                    <span>Audit Date</span>
                    <span className="syl-mono">{selectedRow.date}</span>
                  </div>
                  <div className="syl-kv">
                    <span>Category</span>
                    <span>{selectedRow.category}</span>
                  </div>
                  <div className="syl-kv">
                    <span>Role</span>
                    <span>{selectedRow.assignedRole}</span>
                  </div>
                </div>
              </div>
              <div className="syl-detail-box">
                <strong>Recorded Activity</strong>
                <p style={{ margin: "6px 0 0", color: "#45464f" }}>
                  {selectedRow.title}
                </p>
              </div>
            </div>

            <footer className="syl-drawer-foot">
              <button
                type="button"
                className="syl-btn"
                onClick={() => setSelectedRow(null)}
              >
                Close
              </button>
            </footer>
          </aside>
        </>
      )}

      {/* Log Audit Entry Modal */}
      {logModalOpen && (
        <div
          className="syl-modal-wrap"
          onClick={(e) => {
            if (e.target === e.currentTarget) setLogModalOpen(false);
          }}
        >
          <div
            className="syl-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="aud-log-title"
          >
            <header className="syl-drawer-head">
              <div>
                <h2 id="aud-log-title" className="syl-drawer-title">
                  Log Audit Entry
                </h2>
                <p className="syl-drawer-sub">
                  Record a compliance review, inspection, or academic audit
                  note.
                </p>
              </div>
              <button
                type="button"
                className="syl-icon-btn"
                aria-label="Close modal"
                onClick={() => setLogModalOpen(false)}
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
                handleCreateAudit();
              }}
            >
              <div className="syl-modal-body">
                {formError && (
                  <div className="syl-form-error" role="alert">
                    {formError}
                  </div>
                )}

                <div className="syl-field">
                  <label htmlFor="aud-title">Audit Title / Summary</label>
                  <input
                    id="aud-title"
                    type="text"
                    placeholder="e.g. NAAC Lab Equipment Verification"
                    value={logForm.title}
                    onChange={(e) => {
                      setLogForm({ ...logForm, title: e.target.value });
                      setFormError("");
                    }}
                  />
                </div>

                <div className="syl-form-grid">
                  <div className="syl-field">
                    <label htmlFor="aud-cat">Category</label>
                    <select
                      id="aud-cat"
                      value={logForm.category}
                      onChange={(e) =>
                        setLogForm({ ...logForm, category: e.target.value })
                      }
                    >
                      {AUDIT_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="syl-field">
                    <label htmlFor="aud-dept">Department</label>
                    <select
                      id="aud-dept"
                      value={logForm.department}
                      onChange={(e) =>
                        setLogForm({ ...logForm, department: e.target.value })
                      }
                    >
                      <option value="Central">Central</option>
                      {knownSchools.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="syl-form-grid">
                  <div className="syl-field">
                    <label htmlFor="aud-by">Assigned Person / Auditor</label>
                    <select
                      id="aud-by"
                      value={logForm.assignedBy}
                      onChange={(e) =>
                        setLogForm({ ...logForm, assignedBy: e.target.value })
                      }
                    >
                      {data.users.map((u) => (
                        <option key={u.name} value={u.name}>
                          {u.name} ({u.role})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="syl-field">
                    <label htmlFor="aud-status">Status</label>
                    <select
                      id="aud-status"
                      value={logForm.status}
                      onChange={(e) =>
                        setLogForm({
                          ...logForm,
                          status: e.target.value as LogFormState["status"],
                        })
                      }
                    >
                      <option value="Completed">Completed</option>
                      <option value="Pending">Pending</option>
                      <option value="Flagged">Flagged</option>
                    </select>
                  </div>
                </div>
              </div>

              <footer className="syl-drawer-foot">
                <button
                  type="button"
                  className="syl-btn"
                  onClick={() => setLogModalOpen(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="syl-btn syl-btn-primary">
                  Save Audit Entry
                </button>
              </footer>
            </form>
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
