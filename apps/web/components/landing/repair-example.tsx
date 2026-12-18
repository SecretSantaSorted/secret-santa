"use client";

import { useState } from "react";
import { Check, LockKeyhole, RefreshCw } from "lucide-react";
import s from "../../app/home.module.css";

const scenarios = [
  {
    title: "Simple exit",
    changed: 1,
    headline: "4 stay the same. 1 changes.",
    detail: "Ari leaves before anyone shops. Just one giver needs a new name. The other four can keep their plans.",
  },
  {
    title: "Blocked pair",
    changed: 2,
    headline: "3 stay the same. 2 change.",
    detail: "In this group, a one-person fix would break an exclusion. Updating two envelopes keeps every rule intact.",
  },
  {
    title: "Gift bought",
    changed: null,
    headline: "The repair pauses.",
    detail: "Someone already bought a gift for Ari and marked it as purchased. The app keeps the last draw in place rather than silently changing the gift’s destination.",
  },
];

/** Fictional teaching example only. Real hosts do not need to see who changed. */
export function RepairExample() {
  const [active, setActive] = useState(1);
  const { changed, headline, detail } = scenarios[active]!;
  return (
    <div className={s.receipt}>
      <p className={s.sampleLabel}>Example · Six friends, one departure</p>
      <div role="group" aria-label="Choose a fictional situation" className={s.choices}>
        {scenarios.map(({ title }, index) => (
          <button
            key={title}
            type="button"
            aria-pressed={active === index}
            onClick={() => setActive(index)}
          >
            {title}
          </button>
        ))}
      </div>
      <div aria-live="polite" aria-atomic="true" className={s.result}>
        <div className={s.miniLetters} aria-hidden="true" key={active}>
          {[1, 2, 3, 4, 5].map((n) => {
            const locked = changed === null;
            const updated = !locked && n > 5 - changed;
            const Icon = locked ? LockKeyhole : updated ? RefreshCw : Check;
            return (
              <span
                key={n}
                className={locked ? s.locked : updated ? s.updated : ""}
              >
                <Icon strokeWidth={2.5} />
              </span>
            );
          })}
        </div>
        <h3>{headline}</h3>
        <p>{detail}</p>
      </div>
    </div>
  );
}
