"use client";
import { useEffect, useState, type CSSProperties } from "react";
import {
  classInfo,
  getAvailableLabs,
  getBatchesByDivision,
  getBatchStudentCount,
  getClassesByDepartment,
  getDepartments,
  getDivisionByProgram,
  getDivisionRecord,
  getDivisionsByDepartment,
  getFacultyBySubject,
  getRoomsForSessionType,
  getSemestersByClass,
  getSubjectsBySemester,
  getTotalStudents,
} from "@/lib/academic";
import { PERIODS, slotIdCode, TERM } from "@/lib/data";
import {
  add,
  clashes,
  DAYS,
  defaultEnd,
  fullDayItems,
  group,
  lectureEvent,
  overlapsTime,
  sessions,
  uniq,
  useStore,
  validateLabBatchSchedule,
  validateSlotSchedule,
  weekday,
} from "@/lib/store";
import type { LabBatchAssignmentDraft, Room, Session, Slot } from "@/lib/types";
import { ClassCard } from "../shared/ClassCard";
import { Select, Table, Tabs } from "../shared/ui";
import "./Timetable.css";

const SUBJECT_ACCENTS = ["#180d57", "#0f766e", "#1d4ed8", "#7c3aed", "#b45309", "#be123c"];
const subjectAccent = (s: string) => SUBJECT_ACCENTS[[...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 0) % SUBJECT_ACCENTS.length];
const extractSemesterLabel = (p: string) => p.match(/\b(Sem\s+[IVX]+|\d+(?:st|nd|rd|th)\s+Sem)\b/i)?.[1] ?? "Active Term";
const mondayOf = (d: string) => add(d, -((weekday(d) + 6) % 7));
const emptyRow = (): LabBatchAssignmentDraft => ({ rowId: crypto.randomUUID(), labBatchId: "", batchName: "", studentCount: null, subject: "", teacher: "", room: "" });

type ModalState =
  | { mode: "create" }
  | { mode: "edit"; slot: Slot }
  | { mode: "lab"; origin: "create" | "edit-batch"; editingSlotIds: string[] }
  | { mode: "view"; slot: Slot; session: Session }
  | { mode: "lab-view"; groupSessions: Session[]; slotIds: string[] };

type FormState = {
  openedFromSlot: boolean;
  department: string;
  classLabel: string;
  semester: number | null;
  division: string;
  scheduleMode: "date" | "weekly";
  date: string;
  day: number;
  start: string;
  end: string;
  sessionType: "Lecture" | "Lab";
  subject: string;
  teacher: string;
  room: string;
};

export default function Timetable() {
  const { data, allData, user, today, update } = useStore();
  const isHod = user.role === "HOD" && Boolean(user.school);
  const canSchedule = isHod || user.role === "Admin";

  const [view, setView] = useState("Rooms");
  const [week, setWeek] = useState(() => mondayOf(today));
  const [oneDay, setOneDay] = useState("");
  const [school, setSchool] = useState(() => (isHod ? user.school : ""));
  const [programFilter, setProgramFilter] = useState("");
  const [building, setBuilding] = useState("");
  const [room, setRoom] = useState(() => (isHod ? "" : data.rooms[0]?.code ?? ""));
  const [modal, setModal] = useState<ModalState | null>(null);
  const [form, setForm] = useState<FormState | null>(null);
  const [labRows, setLabRows] = useState<LabBatchAssignmentDraft[]>([]);
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [feedback, setFeedback] = useState("");

  const activeSchool = isHod ? user.school : school;

  const closeModal = () => {
    setModal(null);
    setForm(null);
    setLabRows([]);
    setFormError("");
    setConfirmDelete(null);
    setSaving(false);
  };

  useEffect(() => {
    if (!feedback) return;
    const t = setTimeout(() => setFeedback(""), 3600);
    return () => clearTimeout(t);
  }, [feedback]);

  useEffect(() => {
    if (!modal) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !saving && closeModal();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [modal, saving]);

  const deptPrograms = uniq(data.slots.filter((s) => !activeSchool || s.school === activeSchool).map((s) => s.program));
  const all = sessions(data, week, add(week, 5));
  const campus = sessions(allData, week, add(week, 5));
  const rooms = data.rooms.filter((r) => (!building || r.building === building) && (!room || r.code === room));
  const list = all.filter((s) => s.status !== "Cancelled" && (!activeSchool || s.school === activeSchool) && (!programFilter || s.program === programFilter) && rooms.some((r) => r.code === s.room));
  const week6 = [0, 1, 2, 3, 4, 5].map((i) => add(week, i));
  const days =
    oneDay && week6.includes(oneDay)
      ? [oneDay]
      : week6.filter((d, i) => isHod || i < 5 || list.some((s) => s.on === d) || fullDayItems(data, d).length > 0);
  const shown = list.filter((s) => days.includes(s.on));
  const bad = shown.filter((s) => campus.some((o) => clashes(s, o)));
  const booked = new Set(shown.map((s) => s.on + s.at + s.room)).size;
  const capacity = days.length * PERIODS.length * rooms.length;

  const departmentsList = getDepartments();
  const formClasses = form?.department ? getClassesByDepartment(form.department) : [];
  const formSemesters = form?.department && form.classLabel ? getSemestersByClass(form.department, form.classLabel) : [];
  const formDivisions = form?.department && form.classLabel && form.semester !== null ? getDivisionsByDepartment(form.department, form.classLabel, form.semester) : [];
  const selectedDivRecord = form ? getDivisionRecord({ departmentName: form.department, classLabel: form.classLabel, semester: form.semester, division: form.division }) : null;
  const studentCountInfo = form
    ? getTotalStudents({ departmentName: form.department, classLabel: form.classLabel, semester: form.semester, division: form.division })
    : { count: null, displayText: "Select a division" };

  const lectureSubjects = form?.department && form.semester !== null ? getSubjectsBySemester(form.department, form.semester, "Lecture") : [];
  const labSubjects = form?.department && form.semester !== null ? getSubjectsBySemester(form.department, form.semester, "Lab") : [];
  const lectureTeachers = form?.department && form.subject ? getFacultyBySubject(allData.users, { departmentName: form.department, semester: form.semester, division: form.division, subjectName: form.subject }) : [];
  const lectureRooms = getRoomsForSessionType(data.rooms, "Lecture");

  const sessionsAtFormSlot = !form
    ? []
    : form.scheduleMode === "date"
      ? sessions(allData, form.date, form.date).filter((s) => s.status !== "Cancelled" && overlapsTime(form.start, form.end, s.at, defaultEnd(s.at)))
      : allData.slots
          .filter((s) => s.day === form.day && overlapsTime(form.start, form.end, s.start, s.end && s.end > s.start ? s.end : defaultEnd(s.start)))
          .map((s) => ({ ...s, key: s.id, on: form.date, at: s.start, who: s.teacher, status: "Not marked" as const }));

  const editingSlotIdSet = new Set(modal?.mode === "lab" ? modal.editingSlotIds : modal?.mode === "edit" ? [modal.slot.id] : []);
  const activeSlotOthers = sessionsAtFormSlot.filter((s) => !editingSlotIdSet.has(s.id));
  const alreadyBookedBatchesInSlot = selectedDivRecord
    ? activeSlotOthers.filter((s) => s.school === selectedDivRecord.departmentName && s.program === selectedDivRecord.program && s.type === "Lab" && Boolean(s.labBatch))
    : [];
  const alreadyBookedBatchNames = new Set(alreadyBookedBatchesInSlot.map((s) => s.labBatch!));
  const occupiedRoomCodes = new Set(activeSlotOthers.map((s) => s.room));
  const occupiedTeachers = new Set(activeSlotOthers.map((s) => s.who));
  const availableLabBatches = selectedDivRecord ? getBatchesByDivision(selectedDivRecord.id) : [];
  const remainingLabBatchesCount = availableLabBatches.filter((b) => !alreadyBookedBatchNames.has(b.batchName)).length;
  const availableLabRooms = getAvailableLabs(data.rooms, occupiedRoomCodes);

  const openScheduleModal = (dateStr?: string, start?: string, roomOverride?: string) => {
    if (!canSchedule) return;
    const chosenDate = dateStr ?? (weekday(today) === 0 ? add(today, 1) : today);
    const chosenStart = start ?? PERIODS[0];
    setForm({
      openedFromSlot: Boolean(dateStr && start),
      department: isHod ? user.school : activeSchool || "",
      classLabel: "",
      semester: null,
      division: "",
      scheduleMode: "date",
      date: chosenDate,
      day: weekday(chosenDate),
      start: chosenStart,
      end: defaultEnd(chosenStart),
      sessionType: "Lecture",
      subject: "",
      teacher: "",
      room: roomOverride ?? room ?? "",
    });
    setLabRows([]);
    setFormError("");
    setConfirmDelete(null);
    setModal({ mode: "create" });
  };

  const openLectureDetails = (session: Session) => {
    const slot = canSchedule ? data.slots.find((sl) => sl.id === session.id) : undefined;
    if (!slot) return;
    setFormError("");
    setConfirmDelete(null);
    setModal({ mode: "view", slot, session });
  };

  const openLabGroupDetails = (groupSessions: Session[]) => {
    if (!groupSessions.length) return;
    setFormError("");
    setConfirmDelete(null);
    setModal({ mode: "lab-view", groupSessions, slotIds: groupSessions.map((s) => s.id) });
  };

  const switchToEditLecture = (slot: Slot, session: Session) => {
    const divRec = getDivisionByProgram(slot.school, slot.program);
    setForm({
      openedFromSlot: true,
      department: slot.school,
      classLabel: divRec?.classLabel ?? "",
      semester: divRec?.semester ?? null,
      division: divRec?.division ?? "",
      scheduleMode: slot.date ? "date" : "weekly",
      date: slot.date ?? session.on,
      day: slot.day,
      start: slot.start,
      end: slot.end && slot.end > slot.start ? slot.end : defaultEnd(slot.start),
      sessionType: "Lecture",
      subject: slot.subject,
      teacher: slot.teacher,
      room: slot.room,
    });
    setLabRows([]);
    setFormError("");
    setConfirmDelete(null);
    setModal({ mode: "edit", slot });
  };

  const openLabPopupFromMain = (currentForm: FormState) => {
    if (!currentForm.department || !currentForm.classLabel || currentForm.semester === null || !currentForm.division) {
      return setFormError("Please select a Department, Class, Semester, and Division before configuring laboratory batches.");
    }
    const divRec = getDivisionRecord({ departmentName: currentForm.department, classLabel: currentForm.classLabel, semester: currentForm.semester, division: currentForm.division });
    if (!divRec || divRec.labBatches.length === 0) return setFormError("No batches are available for this division.");
    setFormError("");
    setLabRows((prev) => (prev.length > 0 ? prev : [emptyRow()]));
    setModal({ mode: "lab", origin: modal?.mode === "edit" ? "edit-batch" : "create", editingSlotIds: modal?.mode === "edit" ? [modal.slot.id] : [] });
  };

  const openEditLabBatches = (targetSessions: Session[]) => {
    if (!canSchedule || !targetSessions.length) return;
    const first = targetSessions[0];
    const divRec = getDivisionByProgram(first.school, first.program);
    const slotList = targetSessions.map((s) => data.slots.find((sl) => sl.id === s.id)).filter((x): x is Slot => Boolean(x));
    if (!slotList.length) return;
    const firstSlot = slotList[0];
    setForm({
      openedFromSlot: true,
      department: firstSlot.school,
      classLabel: divRec?.classLabel ?? "",
      semester: divRec?.semester ?? null,
      division: divRec?.division ?? "",
      scheduleMode: firstSlot.date ? "date" : "weekly",
      date: firstSlot.date ?? first.on,
      day: firstSlot.day,
      start: firstSlot.start,
      end: firstSlot.end && firstSlot.end > firstSlot.start ? firstSlot.end : defaultEnd(firstSlot.start),
      sessionType: "Lab",
      subject: "",
      teacher: "",
      room: "",
    });
    setLabRows(
      slotList.map((sl) => ({
        rowId: sl.id,
        existingSlotId: sl.id,
        labBatchId: sl.labBatchId ?? "",
        batchName: sl.labBatch ?? "",
        studentCount: divRec && sl.labBatch ? getBatchStudentCount(divRec.id, sl.labBatch) ?? sl.studentCount ?? null : sl.studentCount ?? null,
        subject: sl.subject,
        teacher: sl.teacher,
        room: sl.room,
      })),
    );
    setFormError("");
    setConfirmDelete(null);
    setModal({ mode: "lab", origin: "edit-batch", editingSlotIds: slotList.map((sl) => sl.id) });
  };

  const syncGridFiltersAfterSave = (saved: Slot) => {
    if (saved.date) {
      const targetWeek = mondayOf(saved.date);
      if (targetWeek !== week) { setWeek(targetWeek); setOneDay(""); }
      else if (oneDay && oneDay !== saved.date) setOneDay(saved.date);
    } else if (oneDay && weekday(oneDay) !== saved.day) {
      setOneDay("");
    }
    if (!isHod && school && school !== saved.school) setSchool("");
    if (programFilter && programFilter !== saved.program) setProgramFilter("");
    if (room && room !== saved.room) setRoom("");
    const rObj = data.rooms.find((r) => r.code === saved.room);
    if (building && rObj && rObj.building !== building) setBuilding("");
  };

  const handleSaveLecture = () => {
    if (!form || !modal || (modal.mode !== "create" && modal.mode !== "edit") || saving) return;
    if (!selectedDivRecord) return setFormError("Please select a Department, Class, Semester, and Division.");

    const editingId = modal.mode === "edit" ? modal.slot.id : undefined;
    const payload: Omit<Slot, "id"> = {
      school: form.department,
      program: selectedDivRecord.program,
      subject: form.subject,
      type: "Lecture",
      day: form.scheduleMode === "date" ? weekday(form.date) : form.day,
      ...(form.scheduleMode === "date" ? { date: form.date } : {}),
      start: form.start,
      end: form.end,
      room: form.room,
      teacher: form.teacher,
      batchId: selectedDivRecord.id,
      studentCount: selectedDivRecord.totalStudents,
    };
    const err = validateSlotSchedule(allData, payload, editingId);
    if (err) return setFormError(err);

    setSaving(true);
    const when = payload.date ? `${payload.date} (${DAYS[payload.day]})` : `${DAYS[payload.day]} (weekly)`;
    const saved: Slot = { id: editingId ?? `s-${crypto.randomUUID().slice(0, 8)}`, ...payload };
    update(`${editingId ? "Updated" : "Scheduled"} ${saved.subject} (${saved.program}), ${when} ${saved.start}–${saved.end}`, (d) => {
      d.slots = editingId ? d.slots.map((s) => (s.id === editingId ? saved : s)) : [...d.slots, saved];
    });
    syncGridFiltersAfterSave(saved);
    setFeedback(`${editingId ? "Updated" : "Scheduled"} ${saved.subject} on ${when} at ${saved.start}–${saved.end}.`);
    closeModal();
  };

  const handleSaveLabBatches = () => {
    if (!form || modal?.mode !== "lab" || !selectedDivRecord || saving) return;
    const err = validateLabBatchSchedule(allData, { school: form.department, program: selectedDivRecord.program, scheduleMode: form.scheduleMode, date: form.date, day: form.scheduleMode === "date" ? weekday(form.date) : form.day, start: form.start, end: form.end, rows: labRows }, modal.editingSlotIds);
    if (err) return setFormError(err);

    setSaving(true);
    const slotDay = form.scheduleMode === "date" ? weekday(form.date) : form.day;
    const when = form.scheduleMode === "date" ? `${form.date} (${DAYS[slotDay]})` : `${DAYS[slotDay]} (weekly)`;
    const editIdSet = new Set(modal.editingSlotIds);
    const newBatchSlots: Slot[] = labRows.map((row) => ({
      id: row.existingSlotId ?? `lab-${crypto.randomUUID().slice(0, 8)}`,
      school: form.department,
      program: selectedDivRecord.program,
      subject: row.subject,
      type: "Lab",
      day: slotDay,
      ...(form.scheduleMode === "date" ? { date: form.date } : {}),
      start: form.start,
      end: form.end,
      room: row.room,
      teacher: row.teacher,
      batchId: selectedDivRecord.id,
      labBatchId: row.labBatchId,
      labBatch: row.batchName,
      studentCount: row.studentCount ?? undefined,
    }));

    update(`${editIdSet.size > 0 ? "Updated" : "Scheduled"} Lab Batches (${selectedDivRecord.program}): ${newBatchSlots.map((b) => `${b.labBatch}:${b.subject}`).join(", ")}, ${when} ${form.start}–${form.end}`, (d) => {
      if (editIdSet.size > 0) d.slots = d.slots.filter((s) => !editIdSet.has(s.id));
      d.slots.push(...newBatchSlots);
    });
    syncGridFiltersAfterSave(newBatchSlots[0]);
    setFeedback(`Saved ${newBatchSlots.length} lab batch${newBatchSlots.length === 1 ? "" : "es"} for ${selectedDivRecord.program} at ${form.start}–${form.end}.`);
    closeModal();
  };

  const handleDeleteSlot = (slot: Slot, keepLabViewGroup?: Session[]) => {
    if (saving) return;
    setSaving(true);
    const when = slot.date ? `${slot.date} (${DAYS[slot.day]})` : DAYS[slot.day];
    const batchTag = slot.labBatch ? ` [Batch ${slot.labBatch}]` : "";
    update(`Deleted ${slot.subject}${batchTag} (${slot.program}), ${when} ${slot.start}`, (d) => {
      d.slots = d.slots.filter((s) => s.id !== slot.id);
      Object.keys(d.records).filter((k) => k.startsWith(slot.id + "|")).forEach((k) => delete d.records[k]);
    });
    setFeedback(`Removed ${slot.subject}${batchTag} from ${slot.date ?? DAYS[slot.day]} ${slot.start}.`);
    if (keepLabViewGroup) {
      const remaining = keepLabViewGroup.filter((s) => s.id !== slot.id);
      setSaving(false);
      setConfirmDelete(null);
      if (remaining.length) setModal({ mode: "lab-view", groupSessions: remaining, slotIds: remaining.map((s) => s.id) });
      else closeModal();
      return;
    }
    closeModal();
  };

  const freeRoomsAt = (d: string, p: string) =>
    data.items.some((i) => i.kind === "Holiday" && i.date === d)
      ? []
      : rooms.filter((r) => !campus.some((s) => s.status !== "Cancelled" && s.on === d && s.room === r.code && overlapsTime(p, defaultEnd(p), s.at, s.end && s.end > s.at ? s.end : defaultEnd(s.at))));

  const freeSlotsCount = days.reduce((sum, d) => sum + PERIODS.reduce((r, p) => r + freeRoomsAt(d, p).length, 0), 0);

  const patchForm = (patch: Partial<FormState>, resetLab = false) => {
    if (!form) return;
    setForm({ ...form, ...patch });
    if (resetLab) setLabRows([]);
    setFormError("");
  };

  const updateLabRow = (rowId: string, patch: Partial<LabBatchAssignmentDraft>) => {
    setLabRows((rows) => rows.map((r) => (r.rowId === rowId ? { ...r, ...patch } : r)));
    setFormError("");
  };

  const renderLabGroupCard = (grp: Session[], stopProp: boolean) => {
    const sorted = [...grp].sort((a, b) => (a.labBatch ?? "").localeCompare(b.labBatch ?? ""));
    const head = sorted[0];
    const endLabel = head.end && head.end > head.at ? head.end : defaultEnd(head.at);
    const isClash = sorted.some((s) => bad.includes(s));
    return (
      <button
        key={`${head.school}-${head.program}-${head.at}`}
        type="button"
        className={`tt-card lab ${isClash ? "clash" : ""}`}
        onClick={(e) => { if (stopProp) e.stopPropagation(); openLabGroupDetails(sorted); }}
      >
        <span className="tt-card-top">
          <span className="tt-type-pill">LAB / PRACTICAL{head.date ? " · Date" : ""}</span>
          <span className="tt-time">{head.at}–{endLabel}</span>
        </span>
        <span className="tt-prog">{classInfo(head.program).name}{classInfo(head.program).div ? ` · ${classInfo(head.program).div}` : ""}</span>
        {sorted.length <= 3 ? (
          <div className="tt-batch-group-lines">
            {sorted.map((b) => (
              <div key={b.id} className="tt-batch-line">
                <strong>{b.labBatch}</strong> • {b.subject}
                <span>{b.who} | Lab {b.room}</span>
              </div>
            ))}
          </div>
        ) : (
          <span className="tt-subj">Lab Practical · {sorted.length} Batches</span>
        )}
        <span className="tt-view-details-link">View Details</span>
        {isClash && <span className="tt-clash-tag">⚠ Clash</span>}
      </button>
    );
  };

  const renderFreeRoomCard = (r: Room, d: string, p: string) => {
    const body = (
      <>
        <span className="tt-card-top">
          <span className="tt-free-pill">Available</span>
          <span className="tt-time">{p}–{defaultEnd(p)}</span>
        </span>
        <span className="tt-subj">Room {r.code}</span>
        <span className="tt-prog">{r.name}</span>
        <span className="tt-meta"><span>{r.building}</span></span>
      </>
    );
    return canSchedule ? (
      <button key={r.code} type="button" className="tt-card tt-free-card" onClick={() => openScheduleModal(d, p, r.code)}>{body}</button>
    ) : (
      <div key={r.code} className="tt-card tt-free-card tt-free-static">{body}</div>
    );
  };

  return (
    <>
      <div className="bar noprint">
        <Tabs list={["Rooms", "Free slots", "Overlaps"]} value={view} onPick={setView} />
        <span className="right">
          <button onClick={() => { setWeek(add(week, -7)); setOneDay(""); }} aria-label="Previous week">‹</button>
          <b> Week of {week} </b>
          <button onClick={() => { setWeek(add(week, 7)); setOneDay(""); }} aria-label="Next week">›</button>
        </span>
      </div>

      <div className="bar noprint">
        {isHod && <span className="tt-hod-badge">Dept: {user.school}</span>}
        <Select label="Week view" value={oneDay} options={week6} onPick={setOneDay} />
        {!isHod && <Select label="All schools" value={school} options={uniq(data.slots.map((s) => s.school))} onPick={setSchool} />}
        {isHod && <Select label="All classes / sem" value={programFilter} options={deptPrograms} onPick={setProgramFilter} />}
        <Select label="All buildings" value={building} options={uniq(data.rooms.map((r) => r.building))} onPick={(v) => { setBuilding(v); setRoom(""); }} />
        <select aria-label="Room" value={room} onChange={(e) => setRoom(e.target.value)}>
          <option value="">All rooms</option>
          {data.rooms.filter((r) => !building || r.building === building).map((r) => <option key={r.code} value={r.code}>{r.code} ({r.name})</option>)}
        </select>
        <label><input type="checkbox" checked={!room} onChange={(e) => setRoom(e.target.checked ? "" : data.rooms[0]?.code ?? "")} /> All rooms</label>
      </div>

      {feedback && (
        <div className="tt-toast" role="status" aria-live="polite">
          <span>{feedback}</span>
          <button type="button" className="tt-close" aria-label="Dismiss" onClick={() => setFeedback("")}>×</button>
        </div>
      )}

      <div className="panel bar">
        {view === "Free slots" ? (
          <>
            <progress value={freeSlotsCount} max={capacity || 1} />
            <span><b>{freeSlotsCount}</b> of {capacity} room-periods available{canSchedule && " · Click any free room to schedule"}</span>
          </>
        ) : (
          <>
            <progress value={booked} max={capacity || 1} />
            <span><b>{booked}</b> of {capacity} periods booked · <b className="red">{bad.length}</b> classes clashing{canSchedule && " · Click any empty slot to schedule"}</span>
          </>
        )}
        <button className="right noprint" onClick={() => window.print()}>Export PDF</button>
      </div>

      {view === "Rooms" && (
        <div className="scroll">
          <table className="grid">
            <thead>
              <tr>
                <th>Time</th>
                {days.map((d) => <th key={d} className={d === today ? "today" : ""}>{DAYS[weekday(d)]}<br /><small>{d.slice(5)}</small></th>)}
              </tr>
            </thead>
            <tbody>
              {PERIODS.map((p,i) => (
                <tr key={p}>
                  <th>{p}</th>
                  {days.map((d) => {
                    const dayEvents = fullDayItems(data, d);
                    if (dayEvents.length)
                      return i === 0 ? (
                        <td key={d} rowSpan={PERIODS.length} className="tt-fullday">
                          {dayEvents.map((e) => (
                            <div key={e.id}>
                              {e.title}
                              <div style={{ fontSize: 14, fontWeight: 400 }}>{e.info}</div>
                            </div>
                          ))}
                        </td>
                      ) : null;
                    const cellItems = shown.filter((s) => s.on === d && s.at === p);
                    const batchLabs = cellItems.filter((s) => s.type === "Lab" && Boolean(s.labBatch));
                    const regularItems = cellItems.filter((s) => !(s.type === "Lab" && Boolean(s.labBatch)));
                    const groupedLabs = Object.values(group(batchLabs, (s) => `${s.school}::${s.program}::${s.at}`));
                    const slotBlocked = Boolean(programFilter && regularItems.some((s) => s.program === programFilter)) || Boolean(room && cellItems.some((s) => s.room === room));

                    if (!canSchedule) {
                      return (
                        <td key={d}>
                          {regularItems.map((s) => <ClassCard key={s.key} s={s} readOnly clash={bad.includes(s)} />)}
                          {groupedLabs.map((grp) => renderLabGroupCard(grp, false))}
                        </td>
                      );
                    }

                    const isEmpty = cellItems.length === 0;
                    return (
                      <td key={d} className={`tt-cell ${isEmpty ? "tt-cell-empty" : ""}`} onClick={isEmpty ? () => openScheduleModal(d, p) : undefined}>
                        {regularItems.map((s) => {
                          const endLabel = s.end && s.end > s.at ? s.end : defaultEnd(s.at);
                          const isClash = bad.includes(s);
                          const event = lectureEvent(data, s);
                          return (
                            <button
                              key={s.key}
                              type="button"
                              className={`tt-card ${s.type === "Lab" ? "lab" : ""} ${isClash ? "clash" : ""}`}
                              style={{ "--tt-accent": subjectAccent(s.subject) } as CSSProperties}
                              onClick={(e) => { e.stopPropagation(); openLectureDetails(s); }}
                            >
                              <span className="tt-card-top">
                                <span className="tt-type-pill">{s.type}{s.date ? " · Date" : ""}</span>
                                <span className="tt-time">
                                  {classInfo(s.program).div && <b style={{ color: "#770c31", fontWeight: 800, marginRight: 4 }}>{classInfo(s.program).div}</b>}
                                  {s.at}–{endLabel}
                                </span>
                              </span>

                              <span className="tt-subj">{s.subject}</span>
                              <span className="tt-prog">{classInfo(s.program).name}</span>
                              <span className="tt-meta">
                                <span>{event ? `Venue: ${event.venue}` : `Room ${s.room}`}</span>
                                {event?.agenda && <span>Agenda: {event.agenda}</span>}
                                <span>{s.who}</span>
                              </span>
                              {isClash && <span className="tt-clash-tag">⚠ Clash</span>}
                            </button>
                          );
                        })}
                        {groupedLabs.map((grp) => renderLabGroupCard(grp, true))}
                        {isEmpty ? (
                          <button type="button" className="tt-add-hint" onClick={(e) => { e.stopPropagation(); openScheduleModal(d, p); }}>+ Add Timetable</button>
                        ) : !slotBlocked && (
                          <button type="button" className="tt-add-inline" onClick={(e) => { e.stopPropagation(); openScheduleModal(d, p); }}>+ Add Timetable</button>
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
                  const holiday = data.items.find((i) => i.kind === "Holiday" && i.date === d);
                  return (
                    <th key={d} className={d === today ? "today" : ""}>
                      {DAYS[weekday(d)]}<br /><small>{d.slice(5)}</small>
                      {holiday && <><br /><small className="red">{holiday.title}</small></>}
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
                    const holiday = data.items.find((i) => i.kind === "Holiday" && i.date === d);
                    const available = freeRoomsAt(d, p);
                    return (
                      <td key={d} className="tt-cell">
                        {holiday ? <div className="tt-free-empty">Holiday: {holiday.title}</div>
                          : available.length === 0 ? <div className="tt-free-empty">All rooms booked</div>
                          : <div className="tt-free-grid">{available.map((r) => renderFreeRoomCard(r, d, p))}</div>}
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
        <Table head={["Date", "Time", "Room", "Class", "Faculty"]} rows={bad.map((s) => [s.on, s.at, s.room, `${s.subject}${s.labBatch ? ` (Batch ${s.labBatch})` : ""}, ${s.program}`, s.who])} />
      )}

      {modal && (
        <div className="tt-backdrop" onClick={(e) => e.target === e.currentTarget && !saving && closeModal()}>
          {modal.mode === "view" && (
            <div className="tt-modal" role="dialog" aria-modal="true" aria-labelledby="tt-modal-title">
              <div className="tt-modal-head">
                <div>
                  <h3 id="tt-modal-title">Lecture Details</h3>
                  <p className="tt-modal-sub">Department: {modal.slot.school} · {extractSemesterLabel(modal.slot.program)}</p>
                </div>
                <button type="button" className="tt-close" aria-label="Close modal" disabled={saving} onClick={closeModal}>×</button>
              </div>
              <div className="tt-modal-body">
                {formError && <div className="tt-error" role="alert">{formError}</div>}
                <div className="tt-detail-grid">
                  <div className="tt-detail-item"><small>Subject</small><span>{modal.slot.subject}</span></div>
                  <div className="tt-detail-item"><small>Session Type</small><span>{modal.slot.type}</span></div>
                  <div className="tt-detail-item"><small>Class / Division</small><span>{modal.slot.program}</span></div>
                  <div className="tt-detail-item"><small>Total Students</small><span>{(() => { const div = getDivisionByProgram(modal.slot.school, modal.slot.program); return div ? `${div.totalStudents} Students` : "Student data unavailable"; })()}</span></div>
                  <div className="tt-detail-item">
                    <small>{modal.slot.date ? "Date & Slot" : "Weekly Day & Slot"}</small>
                    <span>{modal.slot.date ? `${modal.slot.date} (${DAYS[modal.slot.day]})` : DAYS[modal.slot.day]} · {modal.slot.start}–{modal.slot.end && modal.slot.end > modal.slot.start ? modal.slot.end : defaultEnd(modal.slot.start)} ({slotIdCode(modal.slot.start)})</span>
                  </div>
                  <div className="tt-detail-item"><small>Faculty</small><span>{modal.slot.teacher}</span></div>
                  <div className="tt-detail-item"><small>Classroom</small><span>Room {modal.slot.room}</span></div>
                  <div className="tt-detail-item"><small>Status</small><span>{modal.session.status}</span></div>
                </div>
                {confirmDelete === modal.slot.id && <div className="tt-error" role="alert">Are you sure you want to delete this scheduled session and its records?</div>}
              </div>
              <div className="tt-modal-foot">
                {canSchedule && (confirmDelete === modal.slot.id
                  ? <button type="button" className="tt-btn-danger" disabled={saving} onClick={() => handleDeleteSlot(modal.slot)}>{saving ? "Deleting…" : "Confirm Delete"}</button>
                  : <button type="button" className="tt-btn-danger" disabled={saving} onClick={() => setConfirmDelete(modal.slot.id)}>Delete</button>)}
                <div className="tt-foot-right">
                  <button type="button" disabled={saving} onClick={closeModal}>Close</button>
                  {canSchedule && <button type="button" className="tt-btn-primary" disabled={saving} onClick={() => switchToEditLecture(modal.slot, modal.session)}>Edit</button>}
                </div>
              </div>
            </div>
          )}

          {modal.mode === "lab-view" && (() => {
            const head = modal.groupSessions[0];
            const divRec = getDivisionByProgram(head.school, head.program);
            const endLabel = head.end && head.end > head.at ? head.end : defaultEnd(head.at);
            const totalBatchesInDiv = divRec?.labBatches.length ?? modal.groupSessions.length;
            return (
              <div className="tt-modal tt-modal-wide" role="dialog" aria-modal="true" aria-labelledby="tt-lab-view-title">
                <div className="tt-modal-head">
                  <div>
                    <h3 id="tt-lab-view-title">Laboratory Batch Schedule</h3>
                    <p className="tt-modal-sub">{head.school} · {head.program} · {head.date ? `${head.date} (${DAYS[head.day]})` : `${DAYS[head.day]} (Weekly)`} · {head.at}–{endLabel} ({slotIdCode(head.at)})</p>
                  </div>
                  <button type="button" className="tt-close" aria-label="Close modal" disabled={saving} onClick={closeModal}>×</button>
                </div>
                <div className="tt-modal-body">
                  <div className="tt-summary-strip">
                    <div className="tt-summary-item"><small>Department</small><strong>{head.school}</strong></div>
                    <div className="tt-summary-item"><small>Class / Division</small><strong>{head.program}</strong></div>
                    <div className="tt-summary-item"><small>Division Strength</small><strong>{divRec ? `${divRec.totalStudents} Students` : "Unavailable"}</strong></div>
                    <div className="tt-summary-item"><small>Batches Scheduled</small><strong>{modal.groupSessions.length} of {totalBatchesInDiv}</strong></div>
                  </div>
                  <div className="tt-batch-list">
                    {modal.groupSessions.map((sess) => {
                      const slotObj = data.slots.find((sl) => sl.id === sess.id);
                      const batchInfo = divRec?.labBatches.find((b) => b.batchName === sess.labBatch);
                      const count = batchInfo?.studentCount ?? sess.studentCount;
                      return (
                        <div key={sess.id} className="tt-detail-batch-card">
                          <div className="tt-detail-batch-info">
                            <strong>Batch {sess.labBatch ?? "—"} · {sess.subject}</strong>
                            <span>Faculty: {sess.who} · Lab Room: {sess.room} · {typeof count === "number" ? `${count} Students` : "Student count unavailable"}{batchInfo ? ` (Roll ${batchInfo.rollNumberStart}–${batchInfo.rollNumberEnd})` : ""}</span>
                          </div>
                          {canSchedule && slotObj && (
                            <div className="tt-detail-batch-actions">
                              <button type="button" className="tt-btn-ghost" onClick={() => openEditLabBatches([sess])}>Edit</button>
                              {confirmDelete === slotObj.id
                                ? <button type="button" className="tt-btn-danger" disabled={saving} onClick={() => handleDeleteSlot(slotObj, modal.groupSessions)}>Confirm</button>
                                : <button type="button" className="tt-btn-danger" disabled={saving} onClick={() => setConfirmDelete(slotObj.id)}>Delete</button>}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
                <div className="tt-modal-foot">
                  <div className="tt-foot-right">
                    <button type="button" onClick={closeModal}>Close</button>
                    {canSchedule && (
                      <>
                        {divRec && modal.groupSessions.length < totalBatchesInDiv && (
                          <button type="button" className="tt-btn-ghost" onClick={() => {
                            setForm({ openedFromSlot: true, department: head.school, classLabel: divRec.classLabel, semester: divRec.semester, division: divRec.division, scheduleMode: head.date ? "date" : "weekly", date: head.date ?? head.on, day: head.day, start: head.at, end: endLabel, sessionType: "Lab", subject: "", teacher: "", room: "" });
                            setLabRows([emptyRow()]);
                            setFormError("");
                            setModal({ mode: "lab", origin: "create", editingSlotIds: [] });
                          }}>+ Add Remaining Batch</button>
                        )}
                        <button type="button" className="tt-btn-primary" onClick={() => openEditLabBatches(modal.groupSessions)}>Edit All Batches</button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })()}

          {modal.mode === "lab" && form && selectedDivRecord && (
            <div className="tt-modal tt-modal-wide" role="dialog" aria-modal="true" aria-labelledby="tt-lab-modal-title">
              <div className="tt-modal-head">
                <div>
                  <h3 id="tt-lab-modal-title">Configure Laboratory Batches</h3>
                  <p className="tt-modal-sub">Assign laboratory subjects, faculty, and lab rooms per batch for the selected slot.</p>
                </div>
                <button type="button" className="tt-close" aria-label="Close modal" disabled={saving} onClick={closeModal}>×</button>
              </div>
              <div className="tt-modal-body">
                {formError && <div className="tt-error" role="alert">{formError}</div>}
                <div className="tt-summary-strip">
                  <div className="tt-summary-item"><small>Department &amp; Class</small><strong>{selectedDivRecord.departmentName} | {selectedDivRecord.classLabel} | Sem {selectedDivRecord.semesterRoman}</strong></div>
                  <div className="tt-summary-item"><small>Division</small><strong>Division {selectedDivRecord.division}</strong></div>
                  <div className="tt-summary-item"><small>Total Students &amp; Batches</small><strong>{selectedDivRecord.totalStudents} Students · {availableLabBatches.length} Batches</strong></div>
                  <div className="tt-summary-item"><small>Selected Day &amp; Slot</small><strong>{form.scheduleMode === "date" ? `${DAYS[form.day]}, ${form.date}` : `${DAYS[form.day]} (Weekly)`} · {form.start}–{form.end} ({slotIdCode(form.start)})</strong></div>
                </div>

                {alreadyBookedBatchesInSlot.length > 0 && (
                  <div className="tt-info-banner">
                    Already scheduled in this slot: {alreadyBookedBatchesInSlot.map((b) => `Batch ${b.labBatch} (${b.subject} · ${b.who} · Lab ${b.room})`).join("; ")}
                  </div>
                )}

                {labSubjects.length === 0 ? (
                  <div className="tt-error" role="alert">No laboratory subjects are configured for {selectedDivRecord.departmentName} Sem {selectedDivRecord.semesterRoman}.</div>
                ) : (
                  <>
                    <div className="tt-batch-list">
                      {labRows.map((row, index) => {
                        const otherRows = labRows.filter((o) => o.rowId !== row.rowId);
                        const takenBatches = new Set(otherRows.map((o) => o.batchName).filter(Boolean));
                        const takenTeachers = new Set(otherRows.map((o) => o.teacher).filter(Boolean));
                        const takenRooms = new Set(otherRows.map((o) => o.room).filter(Boolean));
                        const rowTeachers = row.subject ? getFacultyBySubject(allData.users, { departmentName: form.department, semester: form.semester, division: form.division, subjectName: row.subject }) : [];
                        const activeBatch = availableLabBatches.find((x) => x.batchId === row.labBatchId);

                        return (
                          <div key={row.rowId} className="tt-batch-row">
                            <div className="tt-field">
                              <label htmlFor={`batch-${row.rowId}`}>Batch {index + 1}</label>
                              <select id={`batch-${row.rowId}`} value={row.labBatchId} onChange={(e) => {
                                const chosen = availableLabBatches.find((b) => b.batchId === e.target.value);
                                updateLabRow(row.rowId, { labBatchId: e.target.value, batchName: chosen?.batchName ?? "", studentCount: chosen?.studentCount ?? null });
                              }}>
                                <option value="">Select batch…</option>
                                {availableLabBatches.map((b) => {
                                  const inRow = takenBatches.has(b.batchName), inSlot = alreadyBookedBatchNames.has(b.batchName);
                                  return <option key={b.batchId} value={b.batchId} disabled={inRow || inSlot}>Batch {b.batchName}{inSlot ? " (Scheduled)" : inRow ? " (Selected)" : ""}</option>;
                                })}
                              </select>
                            </div>
                            <div className="tt-field">
                              <label>Students</label>
                              <div className="tt-batch-count-box" title={activeBatch ? `Roll ${activeBatch.rollNumberStart}–${activeBatch.rollNumberEnd}` : undefined}>{row.studentCount ?? "—"}</div>
                            </div>
                            <div className="tt-field">
                              <label htmlFor={`lab-subj-${row.rowId}`}>Laboratory Subject</label>
                              <select id={`lab-subj-${row.rowId}`} value={row.subject} onChange={(e) => {
                                const nextSubj = e.target.value;
                                const eligible = nextSubj ? getFacultyBySubject(allData.users, { departmentName: form.department, semester: form.semester, division: form.division, subjectName: nextSubj }) : [];
                                updateLabRow(row.rowId, { subject: nextSubj, teacher: eligible.find((t) => !occupiedTeachers.has(t) && !takenTeachers.has(t)) ?? eligible[0] ?? "" });
                              }}>
                                <option value="">Select lab subject…</option>
                                {labSubjects.map((s) => <option key={s.id} value={s.name}>{s.name} ({s.code})</option>)}
                              </select>
                            </div>
                            <div className="tt-field">
                              <label htmlFor={`lab-teacher-${row.rowId}`}>Faculty</label>
                              <select id={`lab-teacher-${row.rowId}`} value={row.teacher} disabled={!row.subject} onChange={(e) => updateLabRow(row.rowId, { teacher: e.target.value })}>
                                <option value="">{row.subject ? "Select faculty…" : "Select subject first"}</option>
                                {rowTeachers.map((t) => <option key={t} value={t}>{t}{occupiedTeachers.has(t) ? " (Busy in slot)" : takenTeachers.has(t) ? " (Assigned in row)" : ""}</option>)}
                              </select>
                            </div>
                            <div className="tt-field">
                              <label htmlFor={`lab-room-${row.rowId}`}>Laboratory Room</label>
                              <select id={`lab-room-${row.rowId}`} value={row.room} onChange={(e) => updateLabRow(row.rowId, { room: e.target.value })}>
                                <option value="">Select lab room…</option>
                                {availableLabRooms.map(({ room: r, occupied }) => <option key={r.code} value={r.code}>{r.code} ({r.name}){occupied ? " (Occupied)" : takenRooms.has(r.code) ? " (Selected)" : ""}</option>)}
                              </select>
                            </div>
                            <button type="button" className="tt-btn-danger" disabled={labRows.length <= 1} onClick={() => { setLabRows((rows) => rows.filter((r) => r.rowId !== row.rowId)); setFormError(""); }} aria-label={`Remove batch row ${index + 1}`}>Remove</button>
                          </div>
                        );
                      })}
                    </div>
                    <button type="button" className="tt-btn-add-batch" disabled={labRows.length >= remainingLabBatchesCount} onClick={() => { setLabRows((rows) => [...rows, emptyRow()]); setFormError(""); }}>
                      + Add Another Batch{labRows.length >= remainingLabBatchesCount ? " (All batches selected)" : ""}
                    </button>
                  </>
                )}
              </div>
              <div className="tt-modal-foot">
                {modal.origin === "create" && <button type="button" className="tt-btn-ghost" disabled={saving} onClick={() => { setFormError(""); setModal({ mode: "create" }); }}>← Back</button>}
                <div className="tt-foot-right">
                  <button type="button" disabled={saving} onClick={closeModal}>Cancel</button>
                  <button type="button" className="tt-btn-primary" disabled={saving || labSubjects.length === 0} onClick={handleSaveLabBatches}>{saving ? "Saving…" : "Save Lab Schedule"}</button>
                </div>
              </div>
            </div>
          )}

          {(modal.mode === "create" || modal.mode === "edit") && form && (
            <div className="tt-modal" role="dialog" aria-modal="true" aria-labelledby="tt-modal-title">
              <div className="tt-modal-head">
                <div>
                  <h3 id="tt-modal-title">{modal.mode === "create" ? "Add Timetable" : "Edit Lecture"}</h3>
                  <p className="tt-modal-sub">{isHod ? `Department: ${user.school}` : "Select department, class, division and session type"}</p>
                </div>
                <button type="button" className="tt-close" aria-label="Close modal" disabled={saving} onClick={closeModal}>×</button>
              </div>
              <form onSubmit={(e) => { e.preventDefault(); handleSaveLecture(); }}>
                <div className="tt-modal-body">
                  {formError && <div className="tt-error" role="alert">{formError}</div>}

                  {form.openedFromSlot ? (
                    <div className="tt-slot-banner">
                      <span>{form.scheduleMode === "date" ? `${DAYS[form.day]}, ${form.date}` : `${DAYS[form.day]} (Weekly)`}</span>
                      <span>Slot {slotIdCode(form.start)} · {form.start}–{form.end}</span>
                    </div>
                  ) : (
                    <>
                      <div className="tt-row-2">
                        <div className="tt-field">
                          <label htmlFor="tt-mode">Schedule Mode</label>
                          <select id="tt-mode" value={form.scheduleMode} onChange={(e) => patchForm({ scheduleMode: e.target.value as "date" | "weekly" })}>
                            <option value="date">Selected date</option>
                            <option value="weekly">Repeat weekly</option>
                          </select>
                        </div>
                        {form.scheduleMode === "date" ? (
                          <div className="tt-field">
                            <label htmlFor="tt-date">Date ({DAYS[weekday(form.date)]})</label>
                            <input id="tt-date" type="date" min={TERM.from} max={TERM.to} value={form.date} onChange={(e) => e.target.value && patchForm({ date: e.target.value, day: weekday(e.target.value) })} />
                          </div>
                        ) : (
                          <div className="tt-field">
                            <label htmlFor="tt-day">Day</label>
                            <select id="tt-day" value={form.day} onChange={(e) => patchForm({ day: Number(e.target.value) })}>
                              {DAYS.slice(1).map((d, i) => <option key={d} value={i + 1}>{d}</option>)}
                            </select>
                          </div>
                        )}
                      </div>
                      <div className="tt-field">
                        <label htmlFor="tt-slot-select">Available Time Slot</label>
                        <select id="tt-slot-select" value={form.start} onChange={(e) => patchForm({ start: e.target.value, end: defaultEnd(e.target.value) })}>
                          {PERIODS.map((p) => <option key={p} value={p}>{slotIdCode(p)} · {p}–{defaultEnd(p)}</option>)}
                        </select>
                      </div>
                    </>
                  )}

                  <div className="tt-row-2">
                    <div className="tt-field">
                      <label htmlFor="tt-department">Department</label>
                      {isHod ? (
                        <div id="tt-department" className="tt-readonly">{form.department}</div>
                      ) : (
                        <select id="tt-department" value={form.department} onChange={(e) => patchForm({ department: e.target.value, classLabel: "", semester: null, division: "", subject: "", teacher: "", room: "" }, true)}>
                          <option value="">Select department…</option>
                          {departmentsList.map((d) => <option key={d.id} value={d.name}>{d.name} — {d.fullName}</option>)}
                        </select>
                      )}
                    </div>
                    <div className="tt-field">
                      <label htmlFor="tt-class">Class / Academic Year</label>
                      <select id="tt-class" value={form.classLabel} disabled={!form.department} onChange={(e) => patchForm({ classLabel: e.target.value, semester: null, division: "", subject: "", teacher: "" }, true)}>
                        <option value="">{form.department ? "Select class / year…" : "Select department first"}</option>
                        {formClasses.map((c) => <option key={c.classLabel} value={c.classLabel}>{c.classLabel} ({c.academicYear})</option>)}
                      </select>
                    </div>
                  </div>

                  <div className="tt-row-2">
                    <div className="tt-field">
                      <label htmlFor="tt-semester">Semester</label>
                      <select id="tt-semester" value={form.semester ?? ""} disabled={!form.classLabel} onChange={(e) => patchForm({ semester: e.target.value ? Number(e.target.value) : null, division: "", subject: "", teacher: "" }, true)}>
                        <option value="">{form.classLabel ? "Select semester…" : "Select class first"}</option>
                        {formSemesters.map((s) => <option key={s.semester} value={s.semester}>{s.label}</option>)}
                      </select>
                    </div>
                    <div className="tt-field">
                      <label htmlFor="tt-division">Division</label>
                      <select id="tt-division" value={form.division} disabled={form.semester === null} onChange={(e) => patchForm({ division: e.target.value, subject: "", teacher: "" }, true)}>
                        <option value="">{form.semester !== null ? "Select division…" : "Select semester first"}</option>
                        {formDivisions.map((d) => <option key={d.id} value={d.division}>Division {d.division}</option>)}
                      </select>
                    </div>
                  </div>

                  <div className="tt-field">
                    <label htmlFor="tt-total-students">Total Students</label>
                    <input id="tt-total-students" type="text" readOnly aria-readonly="true" className="tt-readonly" value={studentCountInfo.displayText} />
                  </div>

                  <div className="tt-field">
                    <label>Session Type</label>
                    <div className="tt-type-toggle" role="radiogroup" aria-label="Session Type">
                      <button type="button" role="radio" aria-checked={form.sessionType === "Lecture"} className={`tt-type-btn ${form.sessionType === "Lecture" ? "active" : ""}`} onClick={() => patchForm({ sessionType: "Lecture" })}>Lecture</button>
                      <button type="button" role="radio" aria-checked={form.sessionType === "Lab"} className={`tt-type-btn ${form.sessionType === "Lab" ? "active" : ""}`} disabled={modal.mode === "edit"} onClick={() => {
                        const next: FormState = { ...form, sessionType: "Lab" };
                        setForm(next);
                        openLabPopupFromMain(next);
                      }}>Lab / Practical</button>
                    </div>
                  </div>

                  {form.sessionType === "Lecture" ? (
                    <>
                      <div className="tt-row-2">
                        <div className="tt-field">
                          <label htmlFor="tt-subject">Subject</label>
                          <select id="tt-subject" value={form.subject} disabled={form.semester === null} onChange={(e) => {
                            const subj = e.target.value;
                            const eligible = subj ? getFacultyBySubject(allData.users, { departmentName: form.department, semester: form.semester, division: form.division, subjectName: subj }) : [];
                            patchForm({ subject: subj, teacher: eligible[0] ?? "" });
                          }}>
                            <option value="">{form.semester !== null ? "Select subject…" : "Select semester first"}</option>
                            {lectureSubjects.map((s) => <option key={s.id} value={s.name}>{s.name} ({s.code})</option>)}
                          </select>
                        </div>
                        <div className="tt-field">
                          <label htmlFor="tt-teacher">Teacher / Faculty</label>
                          <select id="tt-teacher" value={form.teacher} disabled={!form.subject} onChange={(e) => patchForm({ teacher: e.target.value })}>
                            <option value="">{form.subject ? "Select faculty…" : "Select subject first"}</option>
                            {lectureTeachers.map((t) => <option key={t} value={t}>{t}{occupiedTeachers.has(t) ? " (Busy)" : ""}</option>)}
                          </select>
                        </div>
                      </div>
                      <div className="tt-field">
                        <label htmlFor="tt-room">Classroom</label>
                        <select id="tt-room" value={form.room} onChange={(e) => patchForm({ room: e.target.value })}>
                          <option value="">Select classroom…</option>
                          {lectureRooms.map((r) => <option key={r.code} value={r.code}>{r.code} ({r.name}){occupiedRoomCodes.has(r.code) ? " (Occupied)" : ""}</option>)}
                        </select>
                      </div>
                    </>
                  ) : (
                    <div className="tt-info-banner">
                      Laboratory sessions are configured batch-wise.
                      <button type="button" className="tt-btn-ghost" style={{ marginLeft: 8, padding: "4px 10px" }} onClick={() => openLabPopupFromMain(form)}>Configure Laboratory Batches →</button>
                    </div>
                  )}
                </div>
                <div className="tt-modal-foot">
                  <div className="tt-foot-right">
                    <button type="button" disabled={saving} onClick={closeModal}>Cancel</button>
                    {form.sessionType === "Lecture" && <button type="submit" className="tt-btn-primary" disabled={saving}>{saving ? "Saving…" : "Save Lecture"}</button>}
                  </div>
                </div>
              </form>
            </div>
          )}
        </div>
      )}
    </>
  );
}
