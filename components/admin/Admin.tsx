"use client";
import { useState } from "react";
import { PERIODS, TERM } from "@/lib/data";
import { DAYS, group, sessions, uniq, useStore } from "@/lib/store";
import type { Item, Role, Slot, User } from "@/lib/types";
import AuditPage from "../common/AuditPage";
import EventsPage from "../common/EventsPage";
import { Table } from "../shared/ui";
import Exams from "@/components/common/Exams";

const blank = {
  school: "",
  program: "",
  subject: "",
  type: "Lecture",
  day: "1",
  start: "09:00",
  room: "",
  teacher: "",
};

function Upload() {
  const { data, update } = useStore();
  const [f, setF] = useState(blank);
  const [drafts, setDrafts] = useState<Slot[]>([]);
  const review = () => {
    if (Object.values(f).some((v) => !v.trim()))
      return alert("Fill every field");
    const n: Slot = {
      ...f,
      id: crypto.randomUUID(),
      type: f.type as Slot["type"],
      day: Number(f.day),
    };
    const hit = [...data.slots, ...drafts].find(
      (o) =>
        o.day === n.day &&
        o.start === n.start &&
        (o.room === n.room ||
          o.teacher === n.teacher ||
          (o.school === n.school && o.program === n.program)),
    );
    if (hit)
      return alert(
        `Clash with ${hit.subject} (${hit.teacher}, room ${hit.room})`,
      );
    setDrafts([...drafts, n]);
  };
  const publish = () => {
    update(`Published ${drafts.length} classes`, (d) => {
      d.slots.push(...drafts);
      drafts.forEach((s) => {
        if (!d.rooms.some((r) => r.code === s.room))
          d.rooms.push({ code: s.room, name: "Classroom", building: "Main" });
        if (!d.users.some((u) => u.name === s.teacher))
          d.users.push({
            name: s.teacher,
            role: "Professor",
            school: s.school,
          });
      });
    });
    setDrafts([]);
  };
  const field = (k: keyof typeof blank, options?: [string, string][]) =>
    options ? (
      <select
        key={k}
        aria-label={k}
        value={f[k]}
        onChange={(e) => setF({ ...f, [k]: e.target.value })}
      >
        {options.map(([v, t]) => (
          <option key={v} value={v}>
            {t}
          </option>
        ))}
      </select>
    ) : (
      <input
        key={k}
        aria-label={k}
        placeholder={k}
        value={f[k]}
        onChange={(e) => setF({ ...f, [k]: e.target.value })}
      />
    );
  return (
    <>
      <div className="panel">
        <h3>1. Enter class</h3>
        {field("school")}
        {field("program")}
        {field("subject")}
        {field("type", [
          ["Lecture", "Lecture"],
          ["Lab", "Lab"],
        ])}
        {field(
          "day",
          DAYS.slice(1).map((d, i) => [String(i + 1), d]),
        )}
        {field(
          "start",
          PERIODS.map((p) => [p, p]),
        )}
        {field("room")}
        {field("teacher")}
        <button className="on" onClick={review}>
          Add to review
        </button>
      </div>
      <h3>2. Review</h3>
      <Table
        head={["Class", "When", "Room", "Faculty", ""]}
        rows={drafts.map((s) => [
          `${s.subject}, ${s.program}`,
          `${DAYS[s.day]} ${s.start}`,
          s.room,
          s.teacher,
          <button
            key="x"
            onClick={() => setDrafts(drafts.filter((x) => x.id !== s.id))}
          >
            Remove
          </button>,
        ])}
      />
      <h3>3. Publish</h3>
      <button className="on" disabled={!drafts.length} onClick={publish}>
        Publish {drafts.length} classes
      </button>
      <h3>Published timetable</h3>
      <Table
        head={["Class", "When", "Room", "Faculty", ""]}
        rows={data.slots.map((s) => [
          `${s.subject}, ${s.program}`,
          `${DAYS[s.day]} ${s.start}`,
          s.room,
          s.teacher,
          <button
            key="x"
            onClick={() =>
              confirm("Delete this class and its records?") &&
              update(`Deleted ${s.subject}`, (d) => {
                d.slots = d.slots.filter((x) => x.id !== s.id);
                Object.keys(d.records)
                  .filter((k) => k.startsWith(s.id + "|"))
                  .forEach((k) => delete d.records[k]);
              })
            }
          >
            Delete
          </button>,
        ])}
      />
    </>
  );
}

function Items({ kinds }: { kinds: Item["kind"][] }) {
  const { data, user, update } = useStore();
  const [f, setF] = useState({
    kind: kinds[0] as string,
    date: "",
    title: "",
    info: "",
  });
  return (
    <>
      {user.role !== "Professor" && (
        <div className="panel">
          <select
            aria-label="Kind"
            value={f.kind}
            onChange={(e) => setF({ ...f, kind: e.target.value })}
          >
            {kinds.map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
          {(["date", "title", "info"] as const).map((k) => (
            <input
              key={k}
              type={k === "date" ? "date" : "text"}
              aria-label={k}
              placeholder={k}
              value={f[k]}
              onChange={(e) => setF({ ...f, [k]: e.target.value })}
            />
          ))}
          <button
            className="on"
            onClick={() => {
              if (!f.date || !f.title) return alert("Add a date and title");
              update(`Added ${f.kind}: ${f.title}`, (d) =>
                d.items.push({
                  ...f,
                  kind: f.kind as Item["kind"],
                  id: crypto.randomUUID(),
                }),
              );
              setF({ ...f, title: "", info: "" });
            }}
          >
            Add
          </button>
        </div>
      )}
      <Table
        head={["Date", "Type", "Title", "Details", ""]}
        rows={data.items
          .filter((i) => kinds.includes(i.kind))
          .sort((a, b) => a.date.localeCompare(b.date))
          .map((i) => [
            i.date,
            i.kind,
            i.title,
            i.info,
            <button
              key="x"
              onClick={() =>
                update(`Removed ${i.title}`, (d) => {
                  d.items = d.items.filter((x) => x.id !== i.id);
                })
              }
            >
              Remove
            </button>,
          ])}
      />
    </>
  );
}

export default function Admin({ tab }: { tab: string }) {
  const { data, update, reset } = useStore();
  const [u, setU] = useState<User>({ name: "", role: "Professor", school: "" });
  if (tab === "Upload") return <Upload />;
  if (tab === "Events") return <EventsPage />;
  if (tab === "Exams") return <Exams />;
  if (tab === "Audit") return <AuditPage />;
  if (tab === "Colleges")
    return (
      <Table
        head={["College / school", "Weekly classes", "Faculty"]}
        rows={Object.entries(group(data.slots, (s) => s.school)).map(
          ([k, v]) => [k, v.length, uniq(v.map((s) => s.teacher)).join(", ")],
        )}
      />
    );
  if (tab === "Users")
    return (
      <>
        <div className="panel">
          <input
            placeholder="Name"
            aria-label="Name"
            value={u.name}
            onChange={(e) => setU({ ...u, name: e.target.value })}
          />
          <select
            aria-label="Role"
            value={u.role}
            onChange={(e) => setU({ ...u, role: e.target.value as Role })}
          >
            {["Professor", "HOD", "Admin"].map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
          <input
            placeholder="School"
            aria-label="School"
            value={u.school}
            onChange={(e) => setU({ ...u, school: e.target.value })}
          />
          <label>
            <input
              type="checkbox"
              checked={!!u.dean}
              onChange={(e) => setU({ ...u, dean: e.target.checked })}
            />{" "}
            Dean
          </label>
          <button
            className="on"
            onClick={() => {
              if (!u.name.trim() || data.users.some((x) => x.name === u.name))
                return alert("Enter a new name");
              update(`Added user ${u.name}`, (d) => d.users.push(u));
              setU({ ...u, name: "" });
            }}
          >
            Add user
          </button>
        </div>
        <Table
          head={["Name", "Role", "School", "Dean"]}
          rows={data.users.map((x) => [
            x.name,
            x.role,
            x.school,
            x.dean ? "Yes" : "",
          ])}
        />
      </>
    );
  const csv = () => {
    const q = (v: unknown) =>
      `"${String(v ?? "")
        .replace(/^[=+\-@]/, "'$&")
        .replace(/"/g, '""')}"`;
    const rows = sessions(data, TERM.from, TERM.to).map((s) =>
      [
        s.school,
        s.program,
        s.subject,
        s.on,
        s.at,
        s.room,
        s.who,
        s.status,
        s.present,
        s.total,
      ]
        .map(q)
        .join(","),
    );
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob(
        [
          [
            "school,class,subject,date,time,room,faculty,status,present,total",
            ...rows,
          ].join("\n"),
        ],
        { type: "text/csv" },
      ),
    );
    a.download = "report.csv";
    a.click();
  };
  return (
    <div className="panel">
      <button className="on" onClick={csv}>
        Export term report (CSV)
      </button>
      <button
        onClick={() =>
          navigator.clipboard
            .writeText(JSON.stringify(data, null, 2))
            .then(() => alert("Copied"))
        }
      >
        Copy all data (JSON)
      </button>
      <button
        onClick={() =>
          confirm("Discard all changes in this browser?") && reset()
        }
      >
        Reset to data.ts
      </button>
    </div>
  );
}
