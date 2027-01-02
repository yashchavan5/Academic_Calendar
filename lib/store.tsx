"use client";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { getBatchesByDivision, getDivisionByProgram, getFacultyBySubject, getSubjectsBySemester } from "./academic";
import { seed, TERM } from "./data";
import type { Data, LabBatchAssignmentDraft, Session, Slot, User } from "./types";

export const iso = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
export const add = (d: string, n: number) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
export const weekday = (d: string) => new Date(d + "T00:00Z").getUTCDay();
export const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const uniq = (a: string[]) => [...new Set(a)].sort();
export const group = <T,>(a: T[], key: (x: T) => string) =>
  a.reduce<Record<string, T[]>>((m, x) => ((m[key(x)] ??= []).push(x), m), {});

export const defaultEnd = (start: string) =>
  `${String(Number(start.slice(0, 2)) + 1).padStart(2, "0")}${start.slice(2)}`;

export const overlapsTime = (startA: string, endA: string, startB: string, endB: string) =>
  startA < endB && startB < endA;

export function sessionEnd(s: Pick<Session, "at" | "start" | "end">): string {
  if (s.end && s.end > s.start) {
    const mins = Number(s.end.slice(0, 2)) * 60 + Number(s.end.slice(3, 5)) - (Number(s.start.slice(0, 2)) * 60 + Number(s.start.slice(3, 5)));
    const total = Number(s.at.slice(0, 2)) * 60 + Number(s.at.slice(3, 5)) + mins;
    return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
  }
  return defaultEnd(s.at);
}

// event info is saved as "time · venue · agenda"
const TIMED = /^(\d{1,2}:\d{2}|\d{1,2}\s*[AP]M\b|Morning\b|Afternoon\b)/i;

/** Holidays, and events or exams with no time or linked lecture. */
export const fullDayItems = (d: Data, date: string) =>
  d.items.filter(
    (i) =>
      i.date === date &&
      (i.kind === "Holiday" || (!i.slotId && !TIMED.test(i.info))),
  );

export function lectureEvent(d: Data, s: Session) {
  const item = d.items.find((i) => i.slotId === s.id && i.date === s.on);
  if (!item) return;
  const parts = item.info.split("·").map((x) => x.trim());
  if (TIMED.test(item.info)) parts.shift();
  const [venue, ...agenda] = parts;
  return {
    title: item.title,
    venue: venue || `Room ${s.room}`,
    agenda: agenda.join(" · "),
  };
}

export function sessions(d: Data, from: string, to: string): Session[] {
  const out: Session[] = [];
  const holiday = new Set(d.items.filter((i) => i.kind === "Holiday").map((i) => i.date));
  const make = (slotId: string, on: string) => {
    const slot = d.slots.find((x) => x.id === slotId);
    if (!slot) return;
    const key = `${slotId}|${on}`,
      r = d.records[key] ?? { status: "Not marked" as const };
    const date = r.date ?? on;
    if (date < from || date > to || holiday.has(date)) return;
    out.push({ ...slot, ...r, key, on: date, at: r.start ?? slot.start, who: r.sub ?? slot.teacher });
  };
  for (let day = from < TERM.from ? TERM.from : from; day <= to && day <= TERM.to; day = add(day, 1)) {
    const wd = weekday(day);
    d.slots.filter((x) => (x.date ? x.date === day : x.day === wd) && !d.records[`${x.id}|${day}`]?.date).forEach((x) => make(x.id, day));
  }
  Object.entries(d.records).filter(([, r]) => r.date).forEach(([k]) => make(...(k.split("|") as [string, string])));
  return out.sort((a, b) => (a.on + a.at).localeCompare(b.on + b.at));
}

export function sameDivisionProgramClash(
  a: Pick<Slot, "school" | "program" | "type" | "labBatch">,
  b: Pick<Slot, "school" | "program" | "type" | "labBatch">,
): boolean {
  if (a.school !== b.school || a.program !== b.program) return false;
  if (a.type === "Lecture" || b.type === "Lecture") return true;
  return !(a.labBatch && b.labBatch && a.labBatch !== b.labBatch);
}

export const clashes = (a: Session, b: Session) =>
  a.key !== b.key &&
  a.on === b.on &&
  overlapsTime(a.at, sessionEnd(a), b.at, sessionEnd(b)) &&
  a.status !== "Cancelled" &&
  b.status !== "Cancelled" &&
  (a.room === b.room || a.who === b.who || sameDivisionProgramClash(a, b));

export type SlotCandidate = Omit<Slot, "id"> & { id?: string };

function checkCalendarConstraints(d: Data, c: Pick<SlotCandidate, "date" | "start" | "end">): string | null {
  if (!c.start || !c.end || c.end <= c.start) return "Invalid time range: end time must be later than start time.";
  if (!c.date) return null;
  if (c.date < TERM.from || c.date > TERM.to) return `Selected date must be within the active term (${TERM.from} to ${TERM.to}).`;
  if (weekday(c.date) === 0) return "Cannot schedule a session on Sunday.";
  const holiday = d.items.find((i) => i.kind === "Holiday" && i.date === c.date);
  return holiday ? `Cannot schedule on ${c.date}: University holiday (${holiday.title}).` : null;
}

function conflictReason(
  candidate: SlotCandidate,
  existing: Pick<Slot, "school" | "program" | "subject" | "type" | "labBatch" | "room">,
  who: string,
  start: string,
  end: string,
  tag: string,
): string | null {
  if (!overlapsTime(candidate.start, candidate.end!, start, end)) return null;
  if (sameDivisionProgramClash(candidate, existing)) {
    if (existing.type === "Lab" && existing.labBatch && candidate.labBatch === existing.labBatch) {
      return `Batch ${candidate.labBatch} is already assigned to ${existing.subject}${tag} at ${start}–${end}.`;
    }
    if (existing.type === "Lab" && existing.labBatch && candidate.type === "Lecture") {
      return `Cannot schedule a full-division lecture: ${candidate.program} already has lab batch ${existing.labBatch} (${existing.subject})${tag} at ${start}–${end}.`;
    }
    return `Class conflict: ${candidate.program} already has ${existing.subject}${tag} at ${start}–${end}.`;
  }
  if (who === candidate.teacher) return `Selected faculty (${candidate.teacher}) is unavailable for this slot (${existing.subject}, ${existing.program}${tag} at ${start}–${end}).`;
  if (existing.room === candidate.room) return `Room ${candidate.room} is already occupied by ${existing.subject} (${who})${tag} at ${start}–${end}.`;
  return null;
}

export function validateSlotSchedule(d: Data, candidate: SlotCandidate, ignoreSlotIds?: string | string[]): string | null {
  if (!candidate.school?.trim()) return "Department is required.";
  if (!candidate.program?.trim()) return "Please select a class / division.";
  if (!candidate.subject?.trim()) return "Please select a subject.";
  if (!candidate.teacher?.trim()) return "Please select a faculty member.";
  if (!candidate.room?.trim()) return "Please select a classroom or laboratory.";

  const calErr = checkCalendarConstraints(d, candidate);
  if (calErr) return calErr;

  const ignoreSet = new Set(Array.isArray(ignoreSlotIds) ? ignoreSlotIds : ignoreSlotIds ? [ignoreSlotIds] : []);
  if (candidate.date) {
    const daySessions = sessions(d, candidate.date, candidate.date).filter((s) => !ignoreSet.has(s.id) && s.status !== "Cancelled");
    for (const ex of daySessions) {
      const err = conflictReason(candidate, ex, ex.who, ex.at, sessionEnd(ex), ` on ${candidate.date}`);
      if (err) return err;
    }
    return null;
  }

  for (const ex of d.slots.filter((s) => !ignoreSet.has(s.id) && s.day === candidate.day)) {
    const end = ex.end && ex.end > ex.start ? ex.end : defaultEnd(ex.start);
    const err = conflictReason(candidate, ex, ex.teacher, ex.start, end, ex.date ? ` on ${ex.date}` : "");
    if (err) return err;
  }
  return null;
}

export function validateLabBatchSchedule(
  d: Data,
  params: { school: string; program: string; scheduleMode: "date" | "weekly"; date?: string; day: number; start: string; end: string; rows: LabBatchAssignmentDraft[] },
  ignoreSlotIds?: string[],
): string | null {
  if (!params.school.trim()) return "Department is required.";
  if (!params.program.trim()) return "Please select a division.";

  const divRecord = getDivisionByProgram(params.school, params.program);
  if (!divRecord) return "Selected division record was not found.";

  const availableBatches = getBatchesByDivision(divRecord.id);
  if (availableBatches.length === 0) return "No batches are available for this division.";
  if (params.rows.length === 0) return "Please add at least one laboratory batch assignment.";

  const calErr = checkCalendarConstraints(d, { date: params.scheduleMode === "date" ? params.date : undefined, start: params.start, end: params.end });
  if (calErr) return calErr;

  const validLabSubjects = new Set(getSubjectsBySemester(divRecord.departmentName, divRecord.semester, "Lab").map((s) => s.name));
  const seenBatches = new Set<string>(), seenTeachers = new Set<string>(), seenRooms = new Set<string>();

  for (let i = 0; i < params.rows.length; i++) {
    const row = params.rows[i], rowTag = `Row ${i + 1}`;
    if (!row.labBatchId || !row.batchName) return `${rowTag}: Please select a laboratory batch.`;
    const batchDef = availableBatches.find((b) => b.batchId === row.labBatchId || b.batchName === row.batchName);
    if (!batchDef) return `${rowTag}: Selected batch ${row.batchName} does not belong to ${params.program}.`;
    if (seenBatches.has(batchDef.batchName)) return `This batch (${batchDef.batchName}) is already assigned in this slot.`;
    seenBatches.add(batchDef.batchName);

    if (!row.subject.trim()) return `${rowTag} (Batch ${batchDef.batchName}): Please select a laboratory subject.`;
    if (validLabSubjects.size > 0 && !validLabSubjects.has(row.subject)) {
      return `${rowTag} (Batch ${batchDef.batchName}): ${row.subject} is not a valid lab subject for ${divRecord.departmentName} Sem ${divRecord.semesterRoman}.`;
    }
    if (!row.teacher.trim()) return `${rowTag} (Batch ${batchDef.batchName}): Please select a faculty member.`;
    const eligible = getFacultyBySubject(d.users, { departmentName: divRecord.departmentName, semester: divRecord.semester, division: divRecord.division, subjectName: row.subject });
    if (eligible.length > 0 && !eligible.includes(row.teacher)) return `${rowTag} (Batch ${batchDef.batchName}): ${row.teacher} is not allocated to teach ${row.subject}.`;
    if (seenTeachers.has(row.teacher)) return `Selected faculty (${row.teacher}) cannot be assigned to multiple batches in the same slot.`;
    seenTeachers.add(row.teacher);

    if (!row.room.trim()) return `${rowTag} (Batch ${batchDef.batchName}): Please select a laboratory room.`;
    if (seenRooms.has(row.room)) return `This laboratory (Room ${row.room}) is assigned to multiple batches in the same slot.`;
    seenRooms.add(row.room);

    const slotErr = validateSlotSchedule(
      d,
      {
        school: params.school,
        program: params.program,
        subject: row.subject,
        type: "Lab",
        day: params.scheduleMode === "date" && params.date ? weekday(params.date) : params.day,
        ...(params.scheduleMode === "date" && params.date ? { date: params.date } : {}),
        start: params.start,
        end: params.end,
        room: row.room,
        teacher: row.teacher,
        batchId: divRecord.id,
        labBatchId: batchDef.batchId,
        labBatch: batchDef.batchName,
        studentCount: batchDef.studentCount,
      },
      ignoreSlotIds,
    );
    if (slotErr) return slotErr;
  }
  return null;
}

type Ctx = { data: Data; allData: Data; user: User; today: string; setUser: (u: User) => void; update: (text: string, fn: (d: Data) => void) => void; reset: () => void };
const Store = createContext<Ctx | null>(null);
export const useStore = () => useContext(Store)!;

function scope(d: Data, user: User): Data {
  if (user.role !== "HOD") return d;
  const slots = d.slots.filter((s) => s.school === user.school);
  const users = d.users.filter((u) => u.school === user.school);
  const ids = new Set(slots.map((s) => s.id));
  const names = new Set(users.map((u) => u.name));
  return {
    ...d,
    slots,
    users,
    records: Object.fromEntries(Object.entries(d.records).filter(([k]) => ids.has(k.split("|")[0]))),
    audit: d.audit.filter((a) => names.has(a.by)),
  };
}

const KEY = "academic-dashboard-v1";
function hashSeed(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}
const SEED_VERSION = hashSeed(JSON.stringify(seed));

function loadStoredData(): Data {
  try {
    const raw = localStorage.getItem(KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed?.version === SEED_VERSION && parsed.data && Array.isArray(parsed.data.slots)) return parsed.data;
  } catch {}
  return seed;
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<Data | null>(null);
  const [user, setUser] = useState<User>(seed.users[0]);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => !cancelled && setData(loadStoredData()));
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (data) localStorage.setItem(KEY, JSON.stringify({ version: SEED_VERSION, data }));
  }, [data]);

  if (!data) return <p>Loading…</p>;

  const update: Ctx["update"] = (text, fn) =>
    setData((old) => {
      const next: Data = structuredClone(old!);
      fn(next);
      next.audit.unshift({ time: new Date().toLocaleString(), by: user.name, text });
      return next;
    });

  return (
    <Store.Provider value={{ data: scope(data, user), allData: data, user, setUser, update, today: iso(new Date()), reset: () => setData(structuredClone(seed)) }}>
      {children}
    </Store.Provider>
  );
}
