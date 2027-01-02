"use client";
import { TERM } from "@/lib/data";
import { clashes, sessions, useStore } from "@/lib/store";
import type { Session } from "@/lib/types";
import { apply } from "../shared/ClassCard";
import Approvals from "./Approvals";

// Connects the Approvals screen to the store
export default function ApprovalsTab() {
  const { data, allData, user, update } = useStore();
  const list = sessions(data, TERM.from, TERM.to).filter(
    (s) => s.school === user.school && s.request,
  );
  const decide = (s: Session, ok: boolean) =>
    update(
      `${ok ? "Approved" : "Rejected"} ${s.request!.action}: ${s.subject} ${s.on}`,
      (d) => {
        if (ok) apply(d, s, s.request!);
        d.records[s.key].request = undefined;
      },
    );
  const approve = (s: Session) => {
    const c = s.request!,
      next = {
        ...s,
        on: c.date ?? s.on,
        at: c.start ?? s.at,
        who: c.sub ?? s.who,
      };
    if (
      c.action !== "Cancel" &&
      sessions(allData, next.on, next.on).some((o) => clashes(next, o))
    )
      return alert("This now clashes. Reject it instead.");
    decide(s, true);
  };

  return (
    <Approvals
      list={list}
      onApprove={approve}
      onReject={(s) => decide(s, false)}
    />
  );
}
