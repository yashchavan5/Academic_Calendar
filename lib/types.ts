export type Role = "Admin" | "HOD" | "Professor";
export type Status = "Not marked" | "Started" | "Completed" | "Cancelled";

export type Slot = {
  id: string;
  school: string;
  program: string;
  subject: string;
  type: "Lecture" | "Lab";
  day: number;
  date?: string;
  start: string;
  end?: string;
  room: string;
  teacher: string;
  batchId?: string;
  labBatchId?: string;
  labBatch?: string;
  studentCount?: number;
};

export type Room = { code: string; name: string; building: string; type?: string; capacity?: number };
export type User = { name: string; role: Role; school: string; dean?: boolean };
export type Item = {
  id: string;
  kind: "Holiday" | "Event" | "Exam";
  date: string;
  title: string;
  info: string;
  slotId?: string;
};
export type Change = {
  action: "Cancel" | "Move" | "Sub";
  date?: string;
  start?: string;
  sub?: string;
};
export type Rec = {
  status: Status;
  present?: number;
  total?: number;
  topic?: string;
  date?: string;
  start?: string;
  sub?: string;
  subSubject?: string;
  request?: Change;
};
export type Session = Slot & Rec & { key: string; on: string; at: string; who: string };
export type Data = {
  slots: Slot[];
  rooms: Room[];
  users: User[];
  items: Item[];
  records: Record<string, Rec>;
  audit: { time: string; by: string; text: string }[];
};

export type LabBatch = {
  batchId: string;
  batchName: string;
  studentCount: number;
  rollNumberStart: number;
  rollNumberEnd: number;
};

export type DivisionRecord = {
  id: string;
  departmentId: string;
  departmentName: string;
  academicYear: string;
  classLabel: string;
  semester: number;
  semesterRoman: string;
  division: string;
  program: string;
  totalStudents: number;
  labBatches: LabBatch[];
};

export type AcademicSubject = {
  id: string;
  departmentName: string;
  code: string;
  name: string;
  category: "Theory" | "Lab";
  semesters: number[];
};

export type LabBatchAssignmentDraft = {
  rowId: string;
  existingSlotId?: string;
  labBatchId: string;
  batchName: string;
  studentCount: number | null;
  subject: string;
  teacher: string;
  room: string;
};
