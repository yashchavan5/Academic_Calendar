// Starting data. ADMIN: edit the JSON files in lib/db, not this file.
import type { Change, Data, Rec, Role, Slot, Status } from "./types";
import { LAB_BATCH_BY_ID } from "./academic";
import departments from "./db/departments.json";
import rooms from "./db/rooms.json";
import users from "./db/users.json";
import subjects from "./db/subjects.json";
import batches from "./db/batches.json";
import batchSubjects from "./db/batch_subjects.json";
import timetable from "./db/timetable_slots.json";
import holidays from "./db/holidays.json";
import events from "./db/events.json";
import classRecords from "./db/class_records.json";
import audit from "./db/audit.json";

export const TERM = { from: "2026-12-01", to: "2027-04-30" };
export const PERIODS = ["08:00", "09:00", "10:00", "11:00", "12:00", "13:00", "14:00", "15:00", "16:00", "17:00"];
export const slotIdCode = (start: string) => {
  const idx = PERIODS.indexOf(start);
  return idx >= 0 ? `P${idx + 1}` : start.replace(":", "");
};

const byId = <T extends { id: string }>(list: T[]) => new Map(list.map((x) => [x.id, x]));
const dept = byId(departments), room = byId(rooms), user = byId(users);
const subject = byId(subjects), batch = byId(batches), link = byId(batchSubjects);
const SEM = ["", "I", "II", "III", "IV"];
const KIND = { holiday: "Holiday", exam: "Exam" } as const;

type RawSlot = (typeof timetable)[number] & { lab_batch_id?: string };

const slots: Slot[] = (timetable as RawSlot[]).map((t) => {
  const l = link.get(t.batch_subject_id)!;
  const b = batch.get(l.batch_id)! as (typeof batches)[number] & { totalStudents?: number };
  const lab = t.lab_batch_id ? LAB_BATCH_BY_ID.get(t.lab_batch_id) : undefined;
  return {
    id: t.id,
    school: dept.get(b.department_id)!.name,
    program: `${b.label} Sem ${SEM[b.semester]} Div ${b.division}`,
    subject: subject.get(l.subject_id)!.name,
    type: t.session_type as Slot["type"],
    day: t.day_of_week,
    start: t.start_time,
    end: t.end_time,
    room: room.get(t.room_id)!.code,
    teacher: user.get(l.teacher_id)!.name,
    batchId: b.id,
    ...(lab
      ? { labBatchId: lab.batch.batchId, labBatch: lab.batch.batchName, studentCount: lab.batch.studentCount }
      : typeof b.totalStudents === "number"
        ? { studentCount: b.totalStudents }
        : {}),
  };
});

type RawRecord = {
  slot_id: string; class_date: string; status: string; present?: number; total?: number; topic?: string;
  new_date?: string; new_start?: string; substitute_id?: string;
  request?: { action: string; new_date?: string; new_start?: string; substitute_id?: string };
};
const name = (id?: string) => (id ? user.get(id)!.name : undefined);

const records: Record<string, Rec> = Object.fromEntries(
  (classRecords as RawRecord[]).map((r) => [
    `${r.slot_id}|${r.class_date}`,
    {
      status: r.status as Status,
      present: r.present,
      total: r.total,
      topic: r.topic,
      date: r.new_date,
      start: r.new_start,
      sub: name(r.substitute_id),
      request: r.request && {
        action: r.request.action as Change["action"],
        date: r.request.new_date,
        start: r.request.new_start,
        sub: name(r.request.substitute_id),
      },
    },
  ]),
);

export const seed: Data = {
  slots,
  rooms: rooms.map(({ code, name, building, type, capacity }) => ({ code, name, building, type, capacity })),
  users: users
    .filter((u) => u.is_active)
    .map((u) => ({ name: u.name, role: u.role as Role, school: dept.get(u.department_id ?? "")?.name ?? "" })),
  items: [
    ...holidays.map((h) => ({
      id: h.id,
      kind: KIND[h.type as keyof typeof KIND],
      date: h.event_date,
      title: h.title,
      info: (h as { info?: string }).info ?? "",
    })),
    ...events.map((e) => ({
      id: e.id,
      kind: "Event" as const,
      date: e.event_date,
      title: e.title,
      info: e.info,
      slotId: (e as { slotId?: string }).slotId,
    })),
  ],
  records,
  audit: audit.map((a) => ({ time: a.time, by: user.get(a.user_id)!.name, text: a.text })),
};
