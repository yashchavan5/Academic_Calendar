import departments from "./db/departments.json";
import batches from "./db/batches.json";
import subjects from "./db/subjects.json";
import batchSubjects from "./db/batch_subjects.json";
import rooms from "./db/rooms.json";
import users from "./db/users.json";
import type { AcademicSubject, Data, DivisionRecord, LabBatch, Room, Session, Slot } from "./types";

export const SEM_ROMAN = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII"] as const;

type RawBatch = (typeof batches)[number] & { class_label?: string; totalStudents?: number; labBatches?: LabBatch[] };

const deptById = new Map(departments.map((d) => [d.id, d]));
const userById = new Map(users.map((u) => [u.id, u]));
const subjectById = new Map(subjects.map((s) => [s.id, s]));

const inferClassLabel = (sem: number) => (sem <= 2 ? "1st Year" : sem <= 4 ? "2nd Year" : sem <= 6 ? "3rd Year" : "4th Year");

export const DIVISIONS: DivisionRecord[] = (batches as RawBatch[]).map((b) => {
  const departmentName = deptById.get(b.department_id)?.name ?? b.label;
  const semesterRoman = SEM_ROMAN[b.semester] ?? String(b.semester);
  const seen = new Set<string>();
  const labBatches = (b.labBatches ?? []).filter((lb) => lb.batchId && lb.batchName && !seen.has(lb.batchId) && seen.add(lb.batchId));
  const totalStudents = typeof b.totalStudents === "number" ? b.totalStudents : labBatches.reduce((n, lb) => n + lb.studentCount, 0);

  return {
    id: b.id,
    departmentId: b.department_id,
    departmentName,
    academicYear: b.batch_year,
    classLabel: b.class_label ?? inferClassLabel(b.semester),
    semester: b.semester,
    semesterRoman,
    division: b.division,
    program: `${b.label} Sem ${semesterRoman} Div ${b.division}`,
    totalStudents,
    labBatches,
  };
});

const divisionById = new Map(DIVISIONS.map((d) => [d.id, d]));

const ALLOCATIONS = batchSubjects.flatMap((link) => {
  const div = divisionById.get(link.batch_id);
  const subj = subjectById.get(link.subject_id);
  const teacher = userById.get(link.teacher_id);
  return div && subj && teacher
    ? [{ departmentName: div.departmentName, semester: div.semester, division: div.division, subjectId: subj.id, subjectName: subj.name, teacherName: teacher.name }]
    : [];
});

export const ACADEMIC_SUBJECTS: AcademicSubject[] = subjects.map((s) => ({
  id: s.id,
  departmentName: deptById.get(s.department_id)?.name ?? "",
  code: s.code,
  name: s.name,
  category: s.category as "Theory" | "Lab",
  semesters: [...new Set(ALLOCATIONS.filter((a) => a.subjectId === s.id).map((a) => a.semester))].sort((a, b) => a - b),
}));

export const LAB_BATCH_BY_ID = new Map(
  DIVISIONS.flatMap((div) => div.labBatches.map((batch) => [batch.batchId, { division: div, batch }] as const)),
);

export const getDepartments = () => departments.map((d) => ({ id: d.id, name: d.name, fullName: d.full_name }));

export function getClassesByDepartment(departmentName: string) {
  const seen = new Map<string, string>();
  DIVISIONS.forEach((d) => d.departmentName === departmentName && !seen.has(d.classLabel) && seen.set(d.classLabel, d.academicYear));
  return [...seen.entries()].map(([classLabel, academicYear]) => ({ classLabel, academicYear }));
}

export function getSemestersByClass(departmentName: string, classLabel: string) {
  const seen = new Map<number, string>();
  DIVISIONS.forEach((d) => d.departmentName === departmentName && d.classLabel === classLabel && seen.set(d.semester, d.semesterRoman));
  return [...seen.entries()].sort((a, b) => a[0] - b[0]).map(([semester, semesterRoman]) => ({
    semester,
    semesterRoman,
    label: `Sem ${semesterRoman} (Semester ${semester})`,
  }));
}

export const getDivisionsByDepartment = (departmentName: string, classLabel?: string, semester?: number | null) =>
  DIVISIONS.filter(
    (d) =>
      d.departmentName === departmentName &&
      (!classLabel || d.classLabel === classLabel) &&
      (semester === undefined || semester === null || d.semester === semester),
  );

export function getDivisionRecord(p: { departmentName?: string; classLabel?: string; semester?: number | null; division?: string; divisionId?: string }) {
  if (p.divisionId) return divisionById.get(p.divisionId) ?? null;
  if (!p.departmentName || !p.division) return null;
  return (
    DIVISIONS.find(
      (d) =>
        d.departmentName === p.departmentName &&
        (!p.classLabel || d.classLabel === p.classLabel) &&
        (p.semester === undefined || p.semester === null || d.semester === p.semester) &&
        d.division === p.division,
    ) ?? null
  );
}

export const getDivisionByProgram = (school: string, program: string) =>
  DIVISIONS.find((d) => (!school || d.departmentName === school) && d.program.toLowerCase() === program.trim().toLowerCase()) ?? null;

export function getTotalStudents(p: { departmentName?: string; classLabel?: string; semester?: number | null; division?: string; divisionId?: string }) {
  if (!p.division && !p.divisionId) return { count: null, displayText: "Select a division" };
  const div = getDivisionRecord(p);
  return div && typeof div.totalStudents === "number"
    ? { count: div.totalStudents, displayText: `${div.totalStudents} Students` }
    : { count: null, displayText: "Student data unavailable" };
}

export const getBatchesByDivision = (divisionId: string) => divisionById.get(divisionId)?.labBatches ?? [];

export const getBatchStudentCount = (divisionId: string, batchIdOrName: string) =>
  getBatchesByDivision(divisionId).find((b) => b.batchId === batchIdOrName || b.batchName === batchIdOrName)?.studentCount ?? null;

export const getSubjectsBySemester = (departmentName: string, semester: number | null, sessionType?: "Lecture" | "Lab") =>
  !departmentName || semester === null
    ? []
    : ACADEMIC_SUBJECTS.filter(
        (s) => s.departmentName === departmentName && s.semesters.includes(semester) && (!sessionType || s.category === (sessionType === "Lab" ? "Lab" : "Theory")),
      );

export function getFacultyBySubject(allUsers: Data["users"], p: { departmentName: string; semester: number | null; division?: string; subjectName: string }) {
  if (!p.departmentName || !p.subjectName) return [];
  const matches = ALLOCATIONS.filter(
    (a) => a.departmentName === p.departmentName && a.subjectName === p.subjectName && (p.semester === null || a.semester === p.semester) && (!p.division || a.division === p.division),
  ).map((a) => a.teacherName);
  const deptMatches = ALLOCATIONS.filter((a) => a.departmentName === p.departmentName && a.subjectName === p.subjectName).map((a) => a.teacherName);
  const combined = [...new Set([...matches, ...deptMatches])];
  return combined.length > 0 ? combined : allUsers.filter((u) => u.role !== "Admin" && u.school === p.departmentName).map((u) => u.name).sort();
}

const isLabRoom = (r: Room) => /\blab\b/i.test(r.type ?? rooms.find((x) => x.code === r.code)?.type ?? r.name);

export function getRoomsForSessionType(allRooms: Room[], sessionType: "Lecture" | "Lab") {
  const filtered = allRooms.filter((r) => (sessionType === "Lab" ? isLabRoom(r) : !isLabRoom(r)));
  return filtered.length > 0 ? filtered : allRooms;
}

export const getAvailableLabs = (allRooms: Room[], occupied: Set<string>) =>
  getRoomsForSessionType(allRooms, "Lab").map((room) => ({ room, occupied: occupied.has(room.code) }));

export function getSessionStudentInfo(slot: Pick<Slot, "school" | "program" | "type" | "batchId" | "labBatchId" | "labBatch" | "studentCount">) {
  const div = slot.batchId ? getDivisionRecord({ divisionId: slot.batchId }) : getDivisionByProgram(slot.school, slot.program);
  if (slot.type === "Lab" && (slot.labBatchId || slot.labBatch)) {
    const batch = div?.labBatches.find((b) => b.batchId === slot.labBatchId || b.batchName === slot.labBatch);
    if (batch) {
      return {
        count: batch.studentCount,
        displayText: `${batch.studentCount} Students (Batch ${batch.batchName})`,
        batchName: batch.batchName,
        rollRange: `Roll ${batch.rollNumberStart}–${batch.rollNumberEnd}`,
      };
    }
    if (typeof slot.studentCount === "number") {
      return { count: slot.studentCount, displayText: `${slot.studentCount} Students${slot.labBatch ? ` (Batch ${slot.labBatch})` : ""}`, batchName: slot.labBatch };
    }
  }
  const count = div?.totalStudents ?? (typeof slot.studentCount === "number" ? slot.studentCount : null);
  return count !== null ? { count, displayText: `${count} Students` } : { count: null, displayText: "Student data unavailable" };
}

export const getParallelLabBatches = (allSessions: Session[], target: Pick<Session, "school" | "program" | "on" | "at">) =>
  allSessions
    .filter((s) => s.status !== "Cancelled" && s.type === "Lab" && s.school === target.school && s.program === target.program && s.on === target.on && s.at === target.at)
    .sort((a, b) => (a.labBatch ?? a.subject).localeCompare(b.labBatch ?? b.subject));

// "MCA Sem I Div A" -> { name: "MCA 1st Year (Sem I)", div: "Div A" }
export function classInfo(program: string): { name: string; div: string } {
  const m = program.match(/^(.*?) Sem ([IVX]+)(?: Div ([A-E]))?$/);
  if (!m) return { name: program, div: "" };
  const idx = SEM_ROMAN.indexOf(m[2] as (typeof SEM_ROMAN)[number]);
  const year = ["1st", "2nd", "3rd", "4th"][Math.max(0, Math.ceil(idx / 2) - 1)] ?? "1st";
  return { name: `${m[1]} ${year} Year (Sem ${m[2]})`, div: m[3] ? `Div ${m[3]}` : "" };
}
