"use client";
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { PERIODS, TERM } from "@/lib/data";
import {
  add,
  clashes,
  DAYS,
  defaultEnd,
  group,
  overlapsTime,
  sessions,
  uniq,
  useStore,
  validateSlotSchedule,
  weekday,
} from "@/lib/store";
import type { Session, Slot } from "@/lib/types";
import { ClassCard } from "../shared/ClassCard";
import { Select, Table, Tabs } from "../shared/ui";
import "./Timetable.css";

// "MCA Sem I Div A" -> { name: "MCA 1st Year (Sem I)", div: "Div A" }
const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII"];
const classInfo = (program: string) => {
  const m = program.match(/^(.*?) Sem ([IVX]+)(?: Div ([A-E]))?$/);
  if (!m) return { name: program, div: "" };
  const year = ["1st", "2nd", "3rd", "4th"][Math.ceil((ROMAN.indexOf(m[2]) + 1) / 2) - 1];
  return { name: `${m[1]} ${year} Year (Sem ${m[2]})`, div: m[3] ? `Div ${m[3]}` : "" };
};

const SUBJECT_ACCENTS = ["#180d57", "#087c42b9", "#1d4ed8", "#7c3aed", "#b45309", "#be123c"];
const END_PERIODS = [...PERIODS.slice(1), "18:00"];

function subjectAccent(subject: string): string {
  let hash = 0;
  for (let i = 0; i < subject.length; i++) {
    hash = (hash * 31 + subject.charCodeAt(i)) >>> 0;
  }
  return SUBJECT_ACCENTS[hash % SUBJECT_ACCENTS.length];
}

function extractSemester(program: string): string {
  const m = program.match(/\b(Sem\s+[IVX]+|\d+(?:st|nd|rd|th)\s+Sem)\b/i);
  return m ? m[1] : "Active Term";
}

function mondayOf(dateStr: string): string {
  return add(dateStr, -((weekday(dateStr) + 6) % 7));
}

type ModalState =
  | { mode: "create"; date: string; start: string }
  | { mode: "view"; slot: Slot; session: Session }
  | { mode: "edit"; slot: Slot };

type FormState = {
  subject: string;
  teacher: string;
  program: string;
  scheduleMode: "date" | "weekly";
  date: string;
  day: number;
  start: string;
  end: string;
  room: string;
  type: Slot["type"];
};

export default function Timetable() {
  const { data, allData, user, today, update } = useStore();
  const isHod = user.role === "HOD" && Boolean(user.school);

  const [view, setView] = useState("Rooms");
  const [week, setWeek] = useState(() => mondayOf(today));
  const [oneDay, setOneDay] = useState("");
  const [school, setSchool] = useState(() => (isHod ? user.school : ""));
  const [programFilter, setProgramFilter] = useState("");
  const [building, setBuilding] = useState("");
  const [room, setRoom] = useState(() =>
    isHod ? "" : (data.rooms[0]?.code ?? ""),
  );

  const [modal, setModal] = useState<ModalState | null>(null);
  const [form, setForm] = useState<FormState | null>(null);
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [feedback, setFeedback] = useState("");

  const activeSchool = isHod ? user.school : school;

  useEffect(() => {
    if (!feedback) return;
    const t = setTimeout(() => setFeedback(""), 3600);
    return () => clearTimeout(t);
  }, [feedback]);

  useEffect(() => {
    if (!modal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saving) {
        setModal(null);
        setForm(null);
        setFormError("");
        setConfirmDelete(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [modal, saving]);

  const deptSlots = useMemo(
    () => data.slots.filter((s) => !activeSchool || s.school === activeSchool),
    [data.slots, activeSchool],
  );

  const deptPrograms = useMemo(
    () => uniq(deptSlots.map((s) => s.program)),
    [deptSlots],
  );
  const deptSubjects = useMemo(
    () => uniq(deptSlots.map((s) => s.subject)),
    [deptSlots],
  );
  const deptTeachers = useMemo(
    () =>
      data.users
        .filter(
          (u) =>
            u.role !== "Admin" && (!activeSchool || u.school === activeSchool),
        )
        .map((u) => u.name)
        .sort(),
    [data.users, activeSchool],
  );

  const all = sessions(data, week, add(week, 5));
  const campus = sessions(allData, week, add(week, 5));
  const rooms = data.rooms.filter(
    (r) => (!building || r.building === building) && (!room || r.code === room),
  );
  const list = all.filter(
    (s) =>
      s.status !== "Cancelled" &&
      (!activeSchool || s.school === activeSchool) &&
      (!programFilter || s.program === programFilter) &&
      rooms.some((r) => r.code === s.room),
  );
  const week6 = [0, 1, 2, 3, 4, 5].map((i) => add(week, i));
  const days =
    oneDay && week6.includes(oneDay)
      ? [oneDay]
      : week6.filter((d, i) => isHod || i < 5 || list.some((s) => s.on === d));
  const shown = list.filter((s) => days.includes(s.on));
  const bad = shown.filter((s) => campus.some((o) => clashes(s, o)));
  const booked = new Set(shown.map((s) => s.on + s.at + s.room)).size;
  const capacity = days.length * PERIODS.length * rooms.length;

  const work = (only?: string[]) => (
    <Table
      head={["Faculty", "Periods", "Labs", "Completed"]}
      rows={Object.entries(
        group(
          all.filter(
            (s) =>
              s.status !== "Cancelled" &&
              (!isHod || s.school === user.school) &&
              (!only || only.includes(s.who)),
          ),
          (s) => s.who,
        ),
      ).map(([n, v]) => [
        n,
        v.length,
        v.filter((s) => s.type === "Lab").length,
        v.filter((s) => s.status === "Completed").length,
      ])}
    />
  );

  const closeModal = () => {
    setModal(null);
    setForm(null);
    setFormError("");
    setConfirmDelete(false);
    setSaving(false);
  };

  const openScheduleModal = (
    dateStr: string,
    start: string,
    roomOverride?: string,
  ) => {
    if (!isHod) return;
    const defaultSubject = deptSubjects[0] ?? "";
    const defaultTeacher = deptTeachers[0] ?? "";
    const defaultProgram = programFilter || deptPrograms[0] || "";
    const defaultRoom =
      roomOverride ||
      room ||
      deptSlots.find((s) => !defaultProgram || s.program === defaultProgram)
        ?.room ||
      rooms[0]?.code ||
      data.rooms[0]?.code ||
      "";
    setForm({
      subject: defaultSubject,
      teacher: defaultTeacher,
      program: defaultProgram,
      scheduleMode: "date",
      date: dateStr,
      day: weekday(dateStr),
      start,
      end: defaultEnd(start),
      room: defaultRoom,
      type: /\blab\b/i.test(defaultSubject) ? "Lab" : "Lecture",
    });
    setFormError("");
    setConfirmDelete(false);
    setModal({ mode: "create", date: dateStr, start });
  };

  const openLectureDetails = (session: Session) => {
    if (!isHod) return;
    const slot = data.slots.find((sl) => sl.id === session.id);
    if (!slot) return;
    setFormError("");
    setConfirmDelete(false);
    setModal({ mode: "view", slot, session });
  };

  const switchToEdit = (slot: Slot, session: Session) => {
    setForm({
      subject: slot.subject,
      teacher: slot.teacher,
      program: slot.program,
      scheduleMode: slot.date ? "date" : "weekly",
      date: slot.date ?? session.on,
      day: slot.day,
      start: slot.start,
      end:
        slot.end && slot.end > slot.start ? slot.end : defaultEnd(slot.start),
      room: slot.room,
      type: slot.type,
    });
    setFormError("");
    setConfirmDelete(false);
    setModal({ mode: "edit", slot });
  };

  const syncGridFiltersAfterSave = (saved: Slot) => {
    if (saved.date) {
      const targetWeek = mondayOf(saved.date);
      if (targetWeek !== week) {
        setWeek(targetWeek);
        setOneDay("");
      } else if (oneDay && oneDay !== saved.date) {
        setOneDay(saved.date);
      }
    } else if (oneDay && weekday(oneDay) !== saved.day) {
      setOneDay("");
    }
    if (programFilter && programFilter !== saved.program) {
      setProgramFilter("");
    }
    if (room && room !== saved.room) {
      setRoom("");
    }
    const savedRoomObj = data.rooms.find((r) => r.code === saved.room);
    if (building && savedRoomObj && savedRoomObj.building !== building) {
      setBuilding("");
    }
  };

  const handleSave = () => {
    if (!form || !modal || modal.mode === "view" || saving) return;
    const editingId = modal.mode === "edit" ? modal.slot.id : undefined;

    const payloadSlot: Omit<Slot, "id"> = {
      school: user.school,
      program: form.program,
      subject: form.subject,
      type: form.type,
      day: form.scheduleMode === "date" ? weekday(form.date) : form.day,
      ...(form.scheduleMode === "date" ? { date: form.date } : {}),
      start: form.start,
      end: form.end,
      room: form.room,
      teacher: form.teacher,
    };

    const err = validateSlotSchedule(allData, payloadSlot, editingId);
    if (err) {
      setFormError(err);
      return;
    }

    setSaving(true);
    setFormError("");
    const whenLabel = payloadSlot.date
      ? `${payloadSlot.date} (${DAYS[payloadSlot.day]})`
      : `${DAYS[payloadSlot.day]} (weekly)`;

    if (modal.mode === "create") {
      const newSlot: Slot = {
        id: `s-${crypto.randomUUID().slice(0, 8)}`,
        ...payloadSlot,
      };
      update(
        `Scheduled ${newSlot.subject} (${newSlot.program}), ${whenLabel} ${newSlot.start}–${newSlot.end}`,
        (d) => {
          d.slots.push(newSlot);
        },
      );
      syncGridFiltersAfterSave(newSlot);
      setFeedback(
        `Scheduled ${newSlot.subject} on ${whenLabel} at ${newSlot.start}–${newSlot.end}.`,
      );
    } else {
      const updatedSlot: Slot = {
        id: modal.slot.id,
        ...payloadSlot,
      };
      update(
        `Updated ${updatedSlot.subject} (${updatedSlot.program}), ${whenLabel} ${updatedSlot.start}–${updatedSlot.end}`,
        (d) => {
          d.slots = d.slots.map((s) =>
            s.id === updatedSlot.id ? updatedSlot : s,
          );
        },
      );
      syncGridFiltersAfterSave(updatedSlot);
      setFeedback(
        `Updated ${updatedSlot.subject} on ${whenLabel} at ${updatedSlot.start}–${updatedSlot.end}.`,
      );
    }
    closeModal();
  };

  const handleDelete = (slot: Slot) => {
    if (saving) return;
    setSaving(true);
    const whenLabel = slot.date
      ? `${slot.date} (${DAYS[slot.day]})`
      : DAYS[slot.day];
    update(
      `Deleted ${slot.subject} (${slot.program}), ${whenLabel} ${slot.start}`,
      (d) => {
        d.slots = d.slots.filter((s) => s.id !== slot.id);
        Object.keys(d.records)
          .filter((k) => k.startsWith(slot.id + "|"))
          .forEach((k) => delete d.records[k]);
      },
    );
    setFeedback(
      `Removed ${slot.subject} from ${slot.date ?? DAYS[slot.day]} ${slot.start}.`,
    );
    closeModal();
  };

  const freeRoomsAt = (d: string, p: string) => {
    const isHoliday = data.items.some(
      (i) => i.kind === "Holiday" && i.date === d,
    );
    if (isHoliday) return [];
    return rooms.filter(
      (r) =>
        !campus.some(
          (s) =>
            s.status !== "Cancelled" &&
            s.on === d &&
            s.room === r.code &&
            overlapsTime(
              p,
              defaultEnd(p),
              s.at,
              s.end && s.end > s.at ? s.end : defaultEnd(s.at),
            ),
        ),
    );
  };

  const freeSlotsCount = days.reduce(
    (sum, d) =>
      sum + PERIODS.reduce((rowSum, p) => rowSum + freeRoomsAt(d, p).length, 0),
    0,
  );

  return (
    <>
      <div className="bar noprint">
        <Tabs
          list={["Rooms", "Free slots", "Overlaps", "Faculty workload"]}
          value={view}
          onPick={setView}
        />
        <span className="right">
          <button
            onClick={() => {
              setWeek(add(week, -7));
              setOneDay("");
            }}
            aria-label="Previous week"
          >
            ‹
          </button>
          <b> Week of {week} </b>
          <button
            onClick={() => {
              setWeek(add(week, 7));
              setOneDay("");
            }}
            aria-label="Next week"
          >
            ›
          </button>
        </span>
      </div>

      <div className="bar noprint">
        {isHod && <span className="tt-hod-badge">Dept: {user.school}</span>}
        <Select
          label="Week view"
          value={oneDay}
          options={week6}
          onPick={setOneDay}
        />
        {!isHod && (
          <Select
            label="All schools"
            value={school}
            options={uniq(data.slots.map((s) => s.school))}
            onPick={setSchool}
          />
        )}
        {isHod && (
          <Select
            label="All classes / sem"
            value={programFilter}
            options={deptPrograms}
            onPick={setProgramFilter}
          />
        )}
        <Select
          label="All buildings"
          value={building}
          options={uniq(data.rooms.map((r) => r.building))}
          onPick={(v) => {
            setBuilding(v);
            setRoom("");
          }}
        />
        <select
          aria-label="Room"
          value={room}
          onChange={(e) => setRoom(e.target.value)}
        >
          <option value="">All rooms</option>
          {data.rooms
            .filter((r) => !building || r.building === building)
            .map((r) => (
              <option key={r.code} value={r.code}>
                {r.code} ({r.name})
              </option>
            ))}
        </select>
        <label>
          <input
            type="checkbox"
            checked={!room}
            onChange={(e) =>
              setRoom(e.target.checked ? "" : (data.rooms[0]?.code ?? ""))
            }
          />{" "}
          All rooms
        </label>
      </div>

      {feedback && (
        <div className="tt-toast" role="status" aria-live="polite">
          <span>{feedback}</span>
          <button
            type="button"
            className="tt-close"
            aria-label="Dismiss"
            onClick={() => setFeedback("")}
          >
            ×
          </button>
        </div>
      )}

      <div className="panel bar">
        {view === "Free slots" ? (
          <>
            <progress value={freeSlotsCount} max={capacity || 1} />
            <span>
              <b>{freeSlotsCount}</b> of {capacity} room-periods available
              {isHod && " · Click any free room to schedule a lecture"}
            </span>
          </>
        ) : (
          <>
            <progress value={booked} max={capacity || 1} />
            <span>
              <b>{booked}</b> of {capacity} periods booked ·{" "}
              <b className="red">{bad.length}</b> classes clashing
              {isHod && " · Click any empty slot to schedule a lecture"}
            </span>
          </>
        )}
        <button className="right noprint" onClick={() => window.print()}>
          Export PDF
        </button>
      </div>

      {view === "Rooms" && (
        <div className="scroll">
          <table className="grid">
            <thead>
              <tr>
                <th>Time</th>
                {days.map((d) => (
                  <th key={d} className={d === today ? "today" : ""}>
                    {DAYS[weekday(d)]}
                    <br />
                    <small>{d.slice(5)}</small>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {PERIODS.map((p) => (
                <tr key={p}>
                  <th>{p}</th>
                  {days.map((d) => {
                    const cellItems = shown.filter(
                      (s) => s.on === d && s.at === p,
                    );
                    const slotBlockedByFilter =
                      Boolean(
                        programFilter &&
                        cellItems.some((s) => s.program === programFilter),
                      ) ||
                      Boolean(room && cellItems.some((s) => s.room === room));

                    if (!isHod) {
                      return (
                        <td key={d}>
                          {cellItems.map((s) => (
                            <ClassCard
                              key={s.key}
                              s={s}
                              readOnly
                              clash={bad.includes(s)}
                            />
                          ))}
                        </td>
                      );
                    }

                    const isEmpty = cellItems.length === 0;
                    return (
                      <td
                        key={d}
                        className={`tt-cell ${isEmpty ? "tt-cell-empty" : ""}`}
                        onClick={
                          isEmpty ? () => openScheduleModal(d, p) : undefined
                        }
                      >
                        {cellItems.map((s) => {
                          const endLabel =
                            s.end && s.end > s.at ? s.end : defaultEnd(s.at);
                          const isClash = bad.includes(s);
                          return (
                            <button
                              key={s.key}
                              type="button"
                              className={`tt-card ${s.type === "Lab" ? "lab" : ""} ${isClash ? "clash" : ""}`}
                              style={
                                {
                                  "--tt-accent": subjectAccent(s.subject),
                                } as CSSProperties
                              }
                              onClick={(e) => {
                                e.stopPropagation();
                                openLectureDetails(s);
                              }}
                            >
                              <span className="tt-card-top">
                                <span className="tt-type-pill">
                                  {s.type}
                                  {s.date ? " · Date" : ""}
                                </span>
                                <span className="tt-time">
                                  <b style={{ color:  "#770c31", fontWeight: 800 }}>{classInfo(s.program).div || `${s.at}–${endLabel}`}</b>
                                </span>
                              </span>
                              <span className="tt-subj">{s.subject}</span>
                              <span className="tt-prog">{classInfo(s.program).name}</span>
                              <span className="tt-meta">
                                <span>Room {s.room}</span>
                                <span>{s.who}</span>
                              </span>
                              {isClash && (
                                <span className="tt-clash-tag">⚠ Clash</span>
                              )}
                            </button>
                          );
                        })}
                        {isEmpty ? (
                          <button
                            type="button"
                            className="tt-add-hint"
                            onClick={(e) => {
                              e.stopPropagation();
                              openScheduleModal(d, p);
                            }}
                          >
                            + Add Lecture
                          </button>
                        ) : (
                          !slotBlockedByFilter && (
                            <button
                              type="button"
                              className="tt-add-inline"
                              onClick={(e) => {
                                e.stopPropagation();
                                openScheduleModal(d, p);
                              }}
                            >
                              + Add Lecture
                            </button>
                          )
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {view === "Free slots" && (
        <div className="scroll">
          <table className="grid">
            <thead>
              <tr>
                <th>Time</th>
                {days.map((d) => {
                  const holidayItem = data.items.find(
                    (i) => i.kind === "Holiday" && i.date === d,
                  );
                  return (
                    <th key={d} className={d === today ? "today" : ""}>
                      {DAYS[weekday(d)]}
                      <br />
                      <small>{d.slice(5)}</small>
                      {holidayItem && (
                        <>
                          <br />
                          <small className="red">{holidayItem.title}</small>
                        </>
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {PERIODS.map((p) => (
                <tr key={p}>
                  <th>{p}</th>
                  {days.map((d) => {
                    const holidayItem = data.items.find(
                      (i) => i.kind === "Holiday" && i.date === d,
                    );
                    const available = freeRoomsAt(d, p);
                    const endLabel = defaultEnd(p);
                    return (
                      <td key={d} className="tt-cell">
                        {holidayItem ? (
                          <div className="tt-free-empty">
                            Holiday: {holidayItem.title}
                          </div>
                        ) : available.length === 0 ? (
                          <div className="tt-free-empty">All rooms booked</div>
                        ) : (
                          <div className="tt-free-grid">
                            {available.map((r) =>
                              isHod ? (
                                <button
                                  key={r.code}
                                  type="button"
                                  className="tt-card tt-free-card"
                                  onClick={() =>
                                    openScheduleModal(d, p, r.code)
                                  }
                                >
                                  <span className="tt-card-top">
                                    <span className="tt-free-pill">
                                      Available
                                    </span>
                                    <span className="tt-time">
                                      {p}–{endLabel}
                                    </span>
                                  </span>
                                  <span className="tt-subj">Room {r.code}</span>
                                  <span className="tt-prog">{r.name}</span>
                                  <span className="tt-meta">
                                    <span>{r.building}</span>
                                  </span>
                                </button>
                              ) : (
                                <div
                                  key={r.code}
                                  className="tt-card tt-free-card tt-free-static"
                                >
                                  <span className="tt-card-top">
                                    <span className="tt-free-pill">
                                      Available
                                    </span>
                                    <span className="tt-time">
                                      {p}–{endLabel}
                                    </span>
                                  </span>
                                  <span className="tt-subj">Room {r.code}</span>
                                  <span className="tt-prog">{r.name}</span>
                                  <span className="tt-meta">
                                    <span>{r.building}</span>
                                  </span>
                                </div>
                              ),
                            )}
                          </div>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {view === "Overlaps" && (
        <Table
          head={["Date", "Time", "Room", "Class", "Faculty"]}
          rows={bad.map((s) => [
            s.on,
            s.at,
            s.room,
            `${s.subject}, ${s.program}`,
            s.who,
          ])}
        />
      )}

      {view === "Faculty workload" && work()}

      {/* HOD Schedule / View / Edit Lecture Modal */}
      {modal && (
        <div
          className="tt-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget && !saving) closeModal();
          }}
        >
          <div
            className="tt-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="tt-modal-title"
          >
            <div className="tt-modal-head">
              <div>
                <h3 id="tt-modal-title">
                  {modal.mode === "create"
                    ? "Schedule New Lecture"
                    : modal.mode === "edit"
                      ? "Edit Lecture"
                      : "Lecture Details"}
                </h3>
                <p className="tt-modal-sub">
                  Department: {user.school}
                  {modal.mode === "view" &&
                    ` · ${extractSemester(modal.slot.program)}`}
                </p>
              </div>
              <button
                type="button"
                className="tt-close"
                aria-label="Close modal"
                disabled={saving}
                onClick={closeModal}
              >
                ×
              </button>
            </div>

            {modal.mode === "view" ? (
              <>
                <div className="tt-modal-body">
                  {formError && (
                    <div className="tt-error" role="alert">
                      {formError}
                    </div>
                  )}
                  <div className="tt-detail-grid">
                    <div className="tt-detail-item">
                      <small>Subject</small>
                      <span>{modal.slot.subject}</span>
                    </div>
                    <div className="tt-detail-item">
                      <small>Type</small>
                      <span>{modal.slot.type}</span>
                    </div>
                    <div className="tt-detail-item">
                      <small>Class / Division</small>
                      <span>{modal.slot.program}</span>
                    </div>
                    <div className="tt-detail-item">
                      <small>Semester</small>
                      <span>{extractSemester(modal.slot.program)}</span>
                    </div>
                    <div className="tt-detail-item">
                      <small>
                        {modal.slot.date ? "Date & Time" : "Weekly Day & Time"}
                      </small>
                      <span>
                        {modal.slot.date
                          ? `${modal.slot.date} (${DAYS[modal.slot.day]})`
                          : DAYS[modal.slot.day]}{" "}
                        · {modal.slot.start}–
                        {modal.slot.end && modal.slot.end > modal.slot.start
                          ? modal.slot.end
                          : defaultEnd(modal.slot.start)}
                      </span>
                    </div>
                    <div className="tt-detail-item">
                      <small>Teacher</small>
                      <span>{modal.slot.teacher}</span>
                    </div>
                    <div className="tt-detail-item">
                      <small>Classroom</small>
                      <span>Room {modal.slot.room}</span>
                    </div>
                    <div className="tt-detail-item">
                      <small>Status</small>
                      <span>{modal.session.status}</span>
                    </div>
                  </div>
                  {confirmDelete && (
                    <div className="tt-error" role="alert">
                      Are you sure you want to delete this scheduled lecture and
                      its session records?
                    </div>
                  )}
                </div>
                <div className="tt-modal-foot">
                  {confirmDelete ? (
                    <button
                      type="button"
                      className="tt-btn-danger"
                      disabled={saving}
                      onClick={() => handleDelete(modal.slot)}
                    >
                      {saving ? "Deleting…" : "Confirm Delete"}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="tt-btn-danger"
                      disabled={saving}
                      onClick={() => setConfirmDelete(true)}
                    >
                      Delete
                    </button>
                  )}
                  <div className="tt-foot-right">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={closeModal}
                    >
                      Close
                    </button>
                    <button
                      type="button"
                      className="tt-btn-primary"
                      disabled={saving}
                      onClick={() => switchToEdit(modal.slot, modal.session)}
                    >
                      Edit
                    </button>
                  </div>
                </div>
              </>
            ) : (
              form && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleSave();
                  }}
                >
                  <div className="tt-modal-body">
                    {formError && (
                      <div className="tt-error" role="alert">
                        {formError}
                      </div>
                    )}

                    <div className="tt-row-2">
                      <div className="tt-field">
                        <label htmlFor="tt-mode">Schedule For</label>
                        <select
                          id="tt-mode"
                          value={form.scheduleMode}
                          onChange={(e) => {
                            const mode = e.target.value as "date" | "weekly";
                            setForm({ ...form, scheduleMode: mode });
                            setFormError("");
                          }}
                        >
                          <option value="date">Selected date only</option>
                          <option value="weekly">Repeat weekly</option>
                        </select>
                      </div>
                      {form.scheduleMode === "date" ? (
                        <div className="tt-field">
                          <label htmlFor="tt-date">
                            Date ({DAYS[weekday(form.date)]})
                          </label>
                          <input
                            id="tt-date"
                            type="date"
                            min={TERM.from}
                            max={TERM.to}
                            value={form.date}
                            onChange={(e) => {
                              const nextDate = e.target.value;
                              if (!nextDate) return;
                              setForm({
                                ...form,
                                date: nextDate,
                                day: weekday(nextDate),
                              });
                              setFormError("");
                            }}
                          />
                        </div>
                      ) : (
                        <div className="tt-field">
                          <label htmlFor="tt-day">Day</label>
                          <select
                            id="tt-day"
                            value={form.day}
                            onChange={(e) => {
                              setForm({ ...form, day: Number(e.target.value) });
                              setFormError("");
                            }}
                          >
                            {DAYS.slice(1).map((d, i) => (
                              <option key={d} value={i + 1}>
                                {d}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>

                    <div className="tt-row-2">
                      <div className="tt-field">
                        <label htmlFor="tt-start">Start Time</label>
                        <select
                          id="tt-start"
                          value={form.start}
                          onChange={(e) => {
                            const nextStart = e.target.value;
                            const nextEnd =
                              form.end > nextStart
                                ? form.end
                                : defaultEnd(nextStart);
                            setForm({
                              ...form,
                              start: nextStart,
                              end: nextEnd,
                            });
                            setFormError("");
                          }}
                        >
                          {PERIODS.map((p) => (
                            <option key={p} value={p}>
                              {p}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="tt-field">
                        <label htmlFor="tt-end">End Time</label>
                        <select
                          id="tt-end"
                          value={form.end}
                          onChange={(e) => {
                            setForm({ ...form, end: e.target.value });
                            setFormError("");
                          }}
                        >
                          {END_PERIODS.map((p) => (
                            <option key={p} value={p}>
                              {p}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="tt-row-2">
                      <div className="tt-field">
                        <label htmlFor="tt-program">Class / Division</label>
                        <select
                          id="tt-program"
                          value={form.program}
                          onChange={(e) => {
                            setForm({ ...form, program: e.target.value });
                            setFormError("");
                          }}
                        >
                          {deptPrograms.map((prog) => (
                            <option key={prog} value={prog}>
                              {prog}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="tt-field">
                        <label>Semester</label>
                        <div className="tt-readonly">
                          {extractSemester(form.program)}
                        </div>
                      </div>
                    </div>

                    <div className="tt-row-2">
                      <div className="tt-field">
                        <label htmlFor="tt-subject">Subject</label>
                        <select
                          id="tt-subject"
                          value={form.subject}
                          onChange={(e) => {
                            const subj = e.target.value;
                            setForm({
                              ...form,
                              subject: subj,
                              type: /\blab\b/i.test(subj) ? "Lab" : form.type,
                            });
                            setFormError("");
                          }}
                        >
                          {deptSubjects.map((subj) => (
                            <option key={subj} value={subj}>
                              {subj}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="tt-field">
                        <label htmlFor="tt-type">Session Type</label>
                        <select
                          id="tt-type"
                          value={form.type}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              type: e.target.value as Slot["type"],
                            })
                          }
                        >
                          <option value="Lecture">Lecture</option>
                          <option value="Lab">Lab</option>
                        </select>
                      </div>
                    </div>

                    <div className="tt-row-2">
                      <div className="tt-field">
                        <label htmlFor="tt-teacher">Teacher</label>
                        <select
                          id="tt-teacher"
                          value={form.teacher}
                          onChange={(e) => {
                            setForm({ ...form, teacher: e.target.value });
                            setFormError("");
                          }}
                        >
                          {deptTeachers.map((t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="tt-field">
                        <label htmlFor="tt-room">Room / Classroom</label>
                        <select
                          id="tt-room"
                          value={form.room}
                          onChange={(e) => {
                            setForm({ ...form, room: e.target.value });
                            setFormError("");
                          }}
                        >
                          {data.rooms.map((r) => (
                            <option key={r.code} value={r.code}>
                              {r.code} ({r.name})
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>

                  <div className="tt-modal-foot">
                    <div className="tt-foot-right">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={closeModal}
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="tt-btn-primary"
                        disabled={saving}
                      >
                        {saving ? "Saving…" : "Save Lecture"}
                      </button>
                    </div>
                  </div>
                </form>
              )
            )}
          </div>
        </div>
      )}
    </>
  );
}
