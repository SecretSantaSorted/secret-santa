type Step = "invite" | "wishlist" | "gift";

/** Small print-style ornaments, drawn to share the envelope palette. */
export function StepArt({ kind }: { kind: Step }) {
  return (
    <svg viewBox="0 0 170 114" width="158" height="106" aria-hidden="true" fill="none">
      <ellipse cx="85" cy="100" rx="55" ry="5" fill="#7c5532" opacity=".11" />
      <g fill="#dea43f">
        <path d="M26 47q0 10 8 11-8 0-8 11 0-11-8-11 8-1 8-11Z" />
        <path d="M133 12q1 11 10 12-9 2-10 12-1-10-10-12 9-1 10-12Z" />
        <circle cx="34" cy="27" r="2" /><circle cx="145" cy="74" r="2.5" />
      </g>
      {kind === "invite" && (
        <g transform="rotate(-8 86 65)">
          <path d="M37 47 83 15q3-2 6 0l46 32v48H37Z" fill="#90231f" />
          <rect x="49" y="24" width="74" height="62" rx="3" fill="#ffefcf" stroke="#dbb777" />
          <path d="M66 52h40M74 58h24" stroke="#866b48" strokeWidth="1.5" />
          <path d="M86 31q0 8 8 8-8 0-8 8 0-8-8-8 8 0 8-8Z" fill="#b52b28" />
          <path d="M37 47 86 76l49-29v48H37Z" fill="#d64a39" />
          <path d="m37 95 43-28q6-4 12 0l43 28Z" fill="#b52d28" />
          <circle cx="86" cy="70" r="9" fill="#eabe6f" />
          <circle cx="86" cy="70" r="6" stroke="#af762a" />
        </g>
      )}
      {kind === "wishlist" && (
        <g strokeLinecap="round">
          <rect x="62" y="20" width="64" height="81" rx="4" transform="rotate(7 94 65)" fill="#265f4d" />
          <g transform="rotate(-8 80 57)">
            <rect x="46" y="13" width="68" height="85" rx="4" fill="#fff1d5" stroke="#d3ae71" />
            <path d="M55 31h29M55 35h16" stroke="#aa2825" strokeWidth="2.5" />
            <path d="M70 50h30M70 65h21M70 80h27" stroke="#747962" strokeWidth="2" />
            <path d="m55 48 3 3 5-6m-8 18 3 3 5-6m-8 18 3 3 5-6" stroke="#1d5b45" strokeWidth="2.5" />
          </g>
          <path d="m88 88 30-55 8 5-30 54-11 8Z" fill="#bb342b" />
          <path d="m118 33 4-7q6-2 8 4l-4 8ZM88 88l8 4-11 8Z" fill="#e6ae51" />
          <path d="m85 100 4-6 2 2Z" fill="#143e33" />
        </g>
      )}
      {kind === "gift" && (
        <g transform="rotate(5 85 60)">
          <rect x="44" y="50" width="82" height="48" rx="3" fill="#1b5946" />
          <path d="m44 53 82 1v10L44 60Z" fill="#0e3d30" />
          <rect x="39" y="41" width="92" height="16" rx="2" fill="#31745b" />
          <path d="M77 41h16v57H77Z" fill="#d44535" />
          <path d="M81 40C40 42 49-6 81 40Zm6 0c41 2 32-46 0 0Z" stroke="#b82f2b" strokeWidth="7" strokeLinejoin="round" />
          <path d="M80 41h9" stroke="#efb355" strokeWidth="9" strokeLinecap="round" />
          <path d="m97 57 10 7-3 18-13-3 3-18Z" fill="#ffedcb" />
          <circle cx="99" cy="64" r="1.6" fill="#c99a4d" />
        </g>
      )}
    </svg>
  );
}
