"use client";

import { useState } from "react";
import { RotateCcw } from "lucide-react";
import { LetterArt } from "./letter-art";
import s from "../../app/home.module.css";

/** The drawing is an illustration, not an API response or an authenticated reveal. */
export function SampleLetter() {
  const [open, setOpen] = useState(false);
  return (
    <div className={s.sample}>
      <button
        type="button"
        data-open={open}
        aria-expanded={open}
        aria-controls="sample-card"
        onClick={() => setOpen(!open)}
      >
        <LetterArt />
        <span className={s.caption}>
          {open ? (
            <><RotateCcw aria-hidden size={15} /> Seal it again</>
          ) : (
            <>
              Open a sample envelope
              <svg viewBox="0 0 62 43" aria-hidden="true">
                <path d="M2 39C33 44 63 25 51 4M44 18l7-14 10 9" />
              </svg>
            </>
          )}
        </span>
      </button>
      <span role="status" id="sample-card" className={s.srOnly}>
        {open && "Fictional example: You drew Mira Chen. On her wishlist: a sketchbook and chai."}
      </span>
    </div>
  );
}
