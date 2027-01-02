"use client";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { seed, TERM } from "./data";
import type { Data, Session, Slot, User } from "./types";

export const iso = (d: Date) =>
  new Date(d.getTime() - d.getTimezoneOffset() * 6e4)
    .toISOString()
    .slice(0, 10);
export const add = (d: string, n: number) =>
  new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
export const weekday = (d: string) => new Date(d + "T00:00Z").getUTCDay();
export const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const uniq = (a: string[]) => [...new Set(a)].sort();
export const group = <T,>(a: T[], key: (x: T) => string) =>
  a.reduce<Record<string, T[]>>((m, x) => ((m[key(x)] ??= []).push(x), m), {});

export const defaultEnd = (start: string) =>
  `${String(Number(start.slice(0, 2)) + 1).padStart(2, "0")}${start.slice(2)}`;

export const overlapsTime = (
  startA: string,
  endA: string,
  startB: string,
  endB: string,
) => startA < endB && startB < endA;

export function sessionEnd(s: Pick<Session, "at" | "start" | "end">): string {
  if (s.end && s.end > s.start) {
    const mins =
      Number(s.end.slice(0, 2)) * 60 +
      Number(s.end.slice(3, 5)) -
      (Number(s.start.slice(0, 2)) * 60 + Number(s.start.slice(3, 5)));
    const total =
      Number(s.at.slice(0, 2)) * 60 + Number(s.at.slice(3, 5)) + mins;
    return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
  }
  return defaultEnd(s.at);
}

export function sessions(d: Data, from: string, to: string): Session[] {
  const out: Session[] = [];
  const holiday = new Set(
    d.items.filter((i) => i.kind === "Holiday").map((i) => i.date),
  );
  const make = (slotId: string, on: string) => {
    const slot = d.slots.find((x) => x.id === slotId);
    if (!slot) return;
    const key = `${slotId}|${on}`,
      r = d.records[key] ?? { status: "Not marked" as const };
    const date = r.date ?? on;
    if (date < from || date > to || holiday.has(date)) return;
    out.push({
      ...slot,
      ...r,
      key,
      on: date,
      at: r.start ?? slot.start,
      who: r.sub ?? slot.teacher,
    });
  };
  for (
    let day = from < TERM.from ? TERM.from : from;
    day <= to && day <= TERM.to;
    day = add(day, 1)
  ) {
    const wd = weekday(day);
    d.slots
      .filter(
        (x) =>
          (x.date ? x.date === day : x.day === wd) &&
          !d.records[`${x.id}|${day}`]?.date,
      )
      .forEach((x) => make(x.id, day));
  }
  Object.entries(d.records)
    .filter(([, r]) => r.date)
    .forEach(([k]) => make(...(k.split("|") as [string, string])));
  return out.sort((a, b) => (a.on + a.at).localeCompare(b.on + b.at));
}

export const clashes = (a: Session, b: Session) =>
  a.key !== b.key &&
  a.on === b.on &&
  overlapsTime(a.at, sessionEnd(a), b.at, sessionEnd(b)) &&
  a.status !== "Cancelled" &&
  b.status !== "Cancelled" &&
  (a.room === b.room ||
    a.who === b.who ||
    (a.school === b.school && a.program === b.program));

export type SlotCandidate = Omit<Slot, "id"> & { id?: string };

export function validateSlotSchedule(
  d: Data,
  candidate: SlotCandidate,
  ignoreSlotId?: string,
): string | null {
  if (!candidate.school?.trim()) return "Department is required.";
  if (!candidate.subject?.trim()) return "Please select a subject.";
  if (!candidate.teacher?.trim()) return "Please select a teacher.";
  if (!candidate.program?.trim()) return "Please select a class / division.";
  if (!candidate.room?.trim()) return "Please select a room / classroom.";
  if (!candidate.start || !candidate.end || candidate.end <= candidate.start) {
    return "Invalid time range: end time must be later than start time.";
  }

  if (candidate.date) {
    if (candidate.date < TERM.from || candidate.date > TERM.to) {
      return `Selected date must be within the active term (${TERM.from} to ${TERM.to}).`;
    }
    if (weekday(candidate.date) === 0) {
      return "Cannot schedule a lecture on Sunday.";
    }
    const holiday = d.items.find(
      (i) => i.kind === "Holiday" && i.date === candidate.date,
    );
    if (holiday) {
      return `Cannot schedule on ${candidate.date}: University holiday (${holiday.title}).`;
    }

    const daySessions = sessions(d, candidate.date, candidate.date).filter(
      (s) => s.id !== ignoreSlotId && s.status !== "Cancelled",
    );
    for (const existing of daySessions) {
      const existingEnd = sessionEnd(existing);
      if (
        !overlapsTime(candidate.start, candidate.end, existing.at, existingEnd)
      )
        continue;
      if (
        existing.school === candidate.school &&
        existing.program === candidate.program
      ) {
        return `Class conflict: ${candidate.program} already has ${existing.subject} on ${candidate.date} at ${existing.at}–${existingEnd}.`;
      }
      if (existing.who === candidate.teacher) {
        return `Teacher conflict: ${candidate.teacher} is already teaching ${existing.subject} (${existing.program}) on ${candidate.date} at ${existing.at}–${existingEnd}.`;
      }
      if (existing.room === candidate.room) {
        return `Slot occupied: Room ${candidate.room} is already booked for ${existing.subject} (${existing.who}) on ${candidate.date} at ${existing.at}–${existingEnd}.`;
      }
    }
    return null;
  }

  const sameDaySlots = d.slots.filter(
    (s) => s.id !== ignoreSlotId && s.day === candidate.day,
  );
  for (const existing of sameDaySlots) {
    const existingEnd =
      existing.end && existing.end > existing.start
        ? existing.end
        : defaultEnd(existing.start);
    if (
      !overlapsTime(candidate.start, candidate.end, existing.start, existingEnd)
    )
      continue;
    const dateTag = existing.date ? ` on ${existing.date}` : "";
    if (
      existing.school === candidate.school &&
      existing.program === candidate.program
    ) {
      return `Class conflict: ${candidate.program} already has ${existing.subject}${dateTag} at ${existing.start}–${existingEnd}.`;
    }
    if (existing.teacher === candidate.teacher) {
      return `Teacher conflict: ${candidate.teacher} is already teaching ${existing.subject} (${existing.program})${dateTag} at ${existing.start}–${existingEnd}.`;
    }
    if (existing.room === candidate.room) {
      return `Slot occupied: Room ${candidate.room} is already booked for ${existing.subject} (${existing.teacher})${dateTag} at ${existing.start}–${existingEnd}.`;
    }
  }
  return null;
}

type Ctx = {
  data: Data;
  allData: Data;
  user: User;
  today: string;
  setUser: (u: User) => void;
  update: (text: string, fn: (d: Data) => void) => void;
  reset: () => void;
};
const Store = createContext<Ctx | null>(null);
export const useStore = () => useContext(Store)!;

/** An HOD only gets their own department. Rooms and calendar items are campus-wide. */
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
    records: Object.fromEntries(
      Object.entries(d.records).filter(([k]) => ids.has(k.split("|")[0])),
    ),
    audit: d.audit.filter((a) => names.has(a.by)),
  };
}

const KEY = "academic-dashboard-v1";

/** Deterministic FNV-1a hash of the seed so stale localStorage resets when lib/data.ts changes. */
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
    if (
      parsed?.version === SEED_VERSION &&
      parsed.data &&
      Array.isArray(parsed.data.slots)
    ) {
      return parsed.data;
    }
  } catch {
    // Ignore malformed cache and fall back to fresh seed
  }
  return seed;
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<Data | null>(null);
  const [user, setUser] = useState<User>(seed.users[0]);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) setData(loadStoredData());
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (data)
      localStorage.setItem(
        KEY,
        JSON.stringify({ version: SEED_VERSION, data }),
      );
  }, [data]);

  if (!data) return <p>Loading…</p>;

  const update: Ctx["update"] = (text, fn) =>
    setData((old) => {
      const next: Data = structuredClone(old!);
      fn(next);
      next.audit.unshift({
        time: new Date().toLocaleString(),
        by: user.name,
        text,
      });
      return next;
    });

  return (
    <Store.Provider
      value={{
        data: scope(data, user),
        allData: data,
        user,
        setUser,
        update,
        today: iso(new Date()),
        reset: () => setData(structuredClone(seed)),
      }}
    >
      {children}
    </Store.Provider>
  );
}
