import React from "react";
import type { GroupHealth } from "../types";

type Props = {
  groups: GroupHealth[];
  onSelectSignal: (signalId: string) => void;
};

function titleCaseTheme(theme: string): string {
  return theme
    .replaceAll("_", " ")
    .split(" ")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

export function GroupHealthBoard({ groups, onSelectSignal }: Props) {
  return (
    <section className="panel">
      <div className="section-head">
        <h2>Signal Themes</h2>
        <span>Grouped by market theme, not by institution business unit</span>
      </div>
      <ul className="group-list">
        {groups.map((group) => (
          <li
            key={group.group}
            className={group.members.length ? "interactive" : ""}
            onClick={() => {
              if (group.members.length) {
                onSelectSignal(group.members[0]);
              }
            }}
          >
            <div>
              <strong>{titleCaseTheme(group.group)}</strong>
              <small>
                {group.non_green}/{group.signals} non-green | avg trigger move {group.avg_abs_change.toFixed(2)}
              </small>
            </div>
            <span className={`pill pill-${group.worst_level}`}>{group.worst_level.toUpperCase()}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
