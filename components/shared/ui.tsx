"use client";
import type { ReactNode } from "react";

export const Table = ({
  head,
  rows,
}: {
  head: string[];
  rows: ReactNode[][];
}) => (
  <div className="scroll">
    <table>
      <thead>
        <tr>
          {head.map((h) => (
            <th key={h}>{h}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.length ? (
          rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (
                <td key={j}>{c}</td>
              ))}
            </tr>
          ))
        ) : (
          <tr>
            <td colSpan={head.length}>Nothing yet.</td>
          </tr>
        )}
      </tbody>
    </table>
  </div>
);
export const Tabs = ({
  list,
  value,
  onPick,
}: {
  list: string[];
  value: string;
  onPick: (v: string) => void;
}) => (
  <span className="tabs">
    {list.map((t) => (
      <button
        key={t}
        className={t === value ? "on" : ""}
        onClick={() => onPick(t)}
      >
        {t}
      </button>
    ))}
  </span>
);
export const Select = ({
  label,
  value,
  options,
  onPick,
}: {
  label: string;
  value: string;
  options: string[];
  onPick: (v: string) => void;
}) => (
  <select
    aria-label={label}
    value={value}
    onChange={(e) => onPick(e.target.value)}
  >
    <option value="">{label}</option>
    {options.map((o) => (
      <option key={o}>{o}</option>
    ))}
  </select>
);
