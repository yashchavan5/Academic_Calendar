"use client";
import { useState } from "react";
import type { Session } from "@/lib/types";

type Props = {
  list: Session[];
  onApprove: (s: Session) => void;
  onReject: (s: Session) => void;
};

const when = (date: string, time: string) =>
  `${new Date(date + "T00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })}, ${time}`;

const initials = (name: string) =>
  name
    .replace(/^(Dr|Mr|Ms|Mrs|Prof)\.?\s+/i, "")
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

const LABEL = { Move: "Move", Sub: "Substitute", Cancel: "Cancel" };

export default function Approvals({ list, onApprove, onReject }: Props) {
  // Requests waiting when the tab was opened; used only for the progress bar
  const [start] = useState(list.length);
  const total = Math.max(start, list.length);
  const decided = total - list.length;

  return (
    <div className="ap">
      {total > 0 && (
        <div className="ap-progress">
          <b>
            {decided} of {total} decided
          </b>
          <progress value={decided} max={total} aria-label="Requests decided" />
        </div>
      )}

      <div className="ap-scroll">
        <div className="ap-row ap-head">
          <span>Class</span>
          <span>Faculty</span>
          <span>Request</span>
          <span>Decision</span>
        </div>

        {list.length === 0 && (
          <div className="ap-row ap-line">Nothing yet.</div>
        )}

        {list.map((s) => {
          const c = s.request!;
          return (
            <div className="ap-row ap-line" key={s.key}>
              <div>
                <b>
                  {s.subject}
                  {s.labBatch ? ` (Batch ${s.labBatch})` : ""}
                </b>
                <small>
                  {when(s.on, s.at)} · {s.program}
                </small>
              </div>
              <div className="ap-who">
                <i aria-hidden="true">{initials(s.who)}</i>
                {s.who}
              </div>
              <div>
                <em>{LABEL[c.action]}</em>
                {c.action === "Sub" && (
                  <div className="ap-swap">
                    <span>{s.who}</span>
                    <span aria-label="replaced by">→</span>
                    <span className="new">{c.sub}</span>
                  </div>
                )}
                {c.action === "Move" && (
                  <small>
                    {when(s.on, s.at)} to{" "}
                    <b>{when(c.date ?? s.on, c.start ?? s.at)}</b>
                  </small>
                )}
                {c.action === "Cancel" && <small>Cancels this class</small>}
              </div>
              <div>
                <button className="ap-ok" onClick={() => onApprove(s)}>
                  Approve
                </button>
                <button className="ap-no" onClick={() => onReject(s)}>
                  Reject
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
