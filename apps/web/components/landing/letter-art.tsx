import s from "../../app/home.module.css";

const gold = "#f1cb80";
const waxShape =
  "M-6-58Q8-61 23-55C34-51 40-45 49-35S59-12 59 0C57 14 63 24 50 34S31 53 22 56C9 61 0 60-13 58S-37 51-47 39Q-62 22-60 6C-58-5-64-13-56-27Q-43-49-32-53C-20-59-15-55-6-58Z";

function LetterDefs() {
  return (
    <defs>
      <linearGradient id="flap" x2=".48" y2="1">
        <stop stopColor="#39846b" />
        <stop offset=".48" stopColor="#226650" />
        <stop offset="1" stopColor="#0f4838" />
      </linearGradient>
      <linearGradient id="fold" x1="0" x2="1" y1=".15" y2=".45">
        <stop stopColor="#245c48" />
        <stop offset=".55" stopColor="#0f4638" />
        <stop offset="1" stopColor="#246c55" />
      </linearGradient>
      <linearGradient id="bottom" x1=".75" y1="0" x2=".55" y2="1">
        <stop stopColor="#123b30" />
        <stop offset=".58" stopColor="#14513f" />
        <stop offset="1" stopColor="#1f604c" />
      </linearGradient>
      <linearGradient id="parchment" x2=".25" y2="1">
        <stop stopColor="#fffdf5" />
        <stop offset=".46" stopColor="#fff0ce" />
        <stop offset="1" stopColor="#d6ad6c" />
      </linearGradient>
      <linearGradient id="raised-gold" x2=".2" y2="1">
        <stop stopColor="#ffe6a1" />
        <stop offset=".52" stopColor="#d6973c" />
        <stop offset="1" stopColor="#ffde84" />
      </linearGradient>
      <radialGradient id="wax" cx=".4" cy=".35" r=".66">
        <stop stopColor="#e85037" />
        <stop offset=".6" stopColor="#bf2f23" />
        <stop offset=".74" stopColor="#85180f" />
        <stop offset=".85" stopColor="#d23c28" />
        <stop offset="1" stopColor="#72170e" />
      </radialGradient>
      <radialGradient id="berry" cx=".25" cy=".24" r=".76">
        <stop stopColor="#ed7963" />
        <stop offset=".36" stopColor="#cf372a" />
        <stop offset="1" stopColor="#962011" />
      </radialGradient>
      <filter id="letter-depth" x="-25%" y="-35%" width="160%" height="190%" colorInterpolationFilters="sRGB">
        <feDropShadow dx="-2" dy="19" stdDeviation="16" floodColor="#5b401e" floodOpacity=".19" />
        <feDropShadow dx="-1" dy="3" stdDeviation="3" floodColor="#553016" floodOpacity=".15" />
      </filter>
      <filter id="seal-depth" x="-30%" y="-30%" width="170%" height="190%" colorInterpolationFilters="sRGB">
        <feDropShadow dx="-1" dy="6" stdDeviation="5" floodColor="#091c18" floodOpacity=".46" />
      </filter>
      <pattern id="fibers" width="9" height="8" patternUnits="userSpaceOnUse">
        <path d="m0 1 3 1m2 5 3-1M6 1h1" fill="none" stroke="#eff1cd" strokeWidth=".7" opacity=".2" />
        <path d="m1 6 3-1m2-1h3" stroke="#00271c" strokeWidth=".6" opacity=".35" />
      </pattern>
      <path id="twinkle" d="M0-17Q1-1 12 0 1 1 0 17-1 1-12 0-1-1 0-17Z" />
      <g id="snowflake-arm" stroke="currentColor" fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d="M0-1V-33m-9 7 9 9 9-9m-14-6 5 5 5-5M0-7l6-3" strokeWidth="2.8" />
        <circle cy="-35" r="2.1" fill="currentColor" />
      </g>
      <g id="flake">
        {[0,60,120,180,240,300].map((angle) => (
          <use href="#snowflake-arm" transform={`rotate(${angle})`} key={angle} />
        ))}
      </g>
      <g id="needle" strokeLinecap="round" fill="none">
        <path d="M0 0Q49 4 106-3" stroke="#796337" strokeWidth="2.2" />
        <path d="M6 1Q31-7 40-24M16 1Q31-8 45-32M24 1Q42-8 54-27M34 1Q49-5 64-29M45 1Q63-5 74-23M56 0Q72-5 86-22M67 0Q83-4 95-18M81-1Q97-4 107-13M91-2l21-5M100-3l17 1" stroke="#235a40" strokeWidth="3" />
        <path d="M4 0Q31 7 38 24M14 1Q33 5 50 26M25 1Q46 5 57 25M34 1Q53 5 63 23M43 1Q63 5 77 23M53 1Q74 5 84 17M64 0Q83 4 93 15M76-1Q96 0 102 10M89-2l23 6" stroke="#377658" strokeWidth="2.9" />
        <path d="M4 0 41-10M21 1 57-14M35 1 68-15M50 0 86-12M68-1 99-9M11 0l30 13M27 0l29 14M39 0l29 12M56 0l22 10M72-1 94 5" stroke="#65906a" strokeWidth="2.5" />
      </g>
      <g id="spruce">
        <path d="M0 0Q62-6 127 0" fill="none" stroke="#73512b" strokeWidth="4" />
        <use href="#needle" transform="translate(21 0) rotate(-44) scale(.93)" />
        <use href="#needle" transform="translate(23 0) rotate(35) scale(.97)" />
        <use href="#needle" transform="translate(52 -2) rotate(-21)" />
        <use href="#needle" transform="translate(53 0) rotate(20) scale(.95)" />
        <use href="#needle" transform="translate(85 0) rotate(-3)" />
      </g>
      <g id="berries">
        <g fill="url(#berry)">
          <circle cx="-10" cy="-7" r="9.7" />
          <circle cx="9" cy="-8" r="10" />
          <circle cx="1" cy="9" r="11" />
        </g>
        <path d="m-10-12 3 1M10-14l2 1M-3 4l2 1" stroke="#fff4b3" strokeWidth="2.8" strokeLinecap="round" />
      </g>
      <g id="holly">
        <path d="M0 0Q12-17 13-34 28-23 39-40 50-33 73-47 70-26 86-18 65-16 66-2 48-6 42 7 24-3 0 0Z" fill="#296749" />
        <path d="M0 0Q20-6 73-47C70-26 76-20 86-18Q65-16 66-2 48-6 42 7 24-3 0 0Z" fill="#144a37" />
        <path d="M0 0Q23-7 69-42" stroke="#8c9d63" strokeWidth="1.3" fill="none" />
      </g>
    </defs>
  );
}

function Sprigs() {
  return (
    <g>
      <use href="#spruce" transform="translate(222 212) rotate(-136) scale(.98)" />
      <use href="#spruce" transform="translate(186 245) rotate(-164) scale(.82)" />
      <use href="#holly" transform="translate(115 139) rotate(-72) scale(.85)" />
      <use href="#holly" transform="translate(121 142) rotate(196) scale(.9)" />
      <use href="#berries" transform="translate(112 141) rotate(-20) scale(1.06)" />
      <use href="#spruce" transform="translate(474 357) rotate(30) scale(.9)" />
      <use href="#spruce" transform="translate(489 369) rotate(2) scale(.84)" />
      <use href="#spruce" transform="translate(488 365) rotate(59) scale(.83)" />
      <use href="#holly" transform="translate(558 422) rotate(75)" />
      <use href="#holly" transform="translate(555 419) rotate(16) scale(.87)" />
      <use href="#berries" transform="translate(597 422) rotate(10) scale(1.2)" />
      <g fill="#d7a13f" className={s.sparkles}>
        <use href="#twinkle" x="222" y="39" />
        <use href="#twinkle" x="592" y="77" />
        <use href="#twinkle" x="55" y="428" />
        <use href="#twinkle" transform="translate(611 117) scale(.57)" />
        <use href="#twinkle" transform="translate(80 450) scale(.65)" />
      </g>
      <g fill="#b83929">
        <circle cx="32" cy="387" r="3.5" />
        <circle cx="635" cy="230" r="3.5" />
        <circle cx="569" cy="54" r="3.2" />
      </g>
    </g>
  );
}

function Postage() {
  return (
    <g transform="translate(442 94) rotate(7)">
      <rect x="-4" y="-3" width="67" height="78" fill="#bc3629" />
      <rect x="-4" y="-3" width="67" height="78" fill="none" stroke="#fff7e5" strokeWidth="6" strokeDasharray="1 6" strokeLinecap="round" />
      <rect x="3" y="4" width="53" height="64" fill="none" stroke="#ffe7a0" />
      <path d="M5 57Q25 48 54 58v8H5Z" fill="#ffe8be" />
      <path d="m29 13-8 13h4L14 39h5L8 53h42L39 39h5L33 26h4Z" fill="#124838" />
      <path d="m22 25 7-12 7 12-7-5ZM15 39l8-10-2 7 8-4 8 5-2-8 8 10-14-4Z" fill="#ffedc9" />
      <path d="M29 52v7" stroke="#692b1e" strokeWidth="4" />
      <use href="#twinkle" fill={gold} transform="translate(29 13) scale(.42)" />
      <circle cx="11" cy="17" r="2" fill="#ffe8be" />
      <circle cx="44" cy="23" r="1.7" fill="#ffe8be" />
      <g stroke="#9c3225" fill="none" strokeWidth="1.75" opacity=".74" transform="translate(6 47) rotate(-19)">
        <circle r="30" /><circle r="25" strokeDasharray="2 4" />
        <path d="M-85-9q11-6 22 0t22 0 22 0M-85 0q11-6 22 0t22 0 22 0M-85 9q11-6 22 0t22 0 22 0" />
        <use href="#twinkle" fill="#9c3225" transform="scale(.73)" />
      </g>
    </g>
  );
}

function Stationery() {
  return (
    <g className={s.stationery}>
      <rect x="136" y="69" width="392" height="310" rx="5" fill="url(#parchment)" stroke="#d4b983" />
      <rect x="147" y="80" width="370" height="290" rx="2" fill="none" stroke="#c69b51" strokeWidth="1.3" />
      <rect x="151" y="84" width="362" height="282" fill="none" stroke="#d9b576" strokeWidth=".75" />
      <g className={s.address}>
        <text x="174" y="118" fontSize="12" fill="#a67034" fontWeight="700" letterSpacing="3.5">NORTH POLE POST</text>
        <text x="171" y="154" fontSize="27" fill="#313f32" fontFamily="var(--font-display)" fontStyle="italic">Special delivery</text>
        <Postage />
      </g>
      <g className={s.greeting}>
        <text x="332" y="126" textAnchor="middle" fill="#a12d25" fontSize="18" letterSpacing="4" fontWeight="700">YOU DREW</text>
        <text x="332" y="185" textAnchor="middle" fill="#173e31" fontSize="53" fontFamily="var(--font-display)" fontStyle="italic">Mira Chen</text>
        <path d="M233 207h81m36 0h81" stroke="#b98033" strokeWidth="1.3" />
        <use href="#twinkle" x="332" y="207" fill="#bf892f" />
        <text x="332" y="251" textAnchor="middle" fill="#934133" fontSize="22" fontWeight="700">On her wishlist</text>
        <text x="332" y="281" textAnchor="middle" fill="#163f31" fontSize="26" fontWeight="550">Sketchbook &amp; chai</text>
      </g>
    </g>
  );
}

function Seal() {
  return (
    <g transform="translate(330 332)" filter="url(#seal-depth)">
      <g className={s.seal}>
        <path d={waxShape} fill="#701e11" transform="translate(0 3)" />
        <path d={waxShape} fill="url(#wax)" stroke="#a22b18" strokeWidth="1.5" />
        <circle r="46" fill="none" stroke="#f26046" strokeWidth="2" />
        <circle r="44" fill="#ad291e" stroke="#7b140d" strokeWidth="2.4" />
        <circle r="41" fill="none" stroke="#ec6644" strokeWidth="1.7" strokeDasharray="1.5 4" />
        <use href="#flake" color="#6f170e" transform="translate(0 2) rotate(12)" />
        <use href="#flake" color="#ffdb85" transform="rotate(12)" />
        <circle r="5" fill="#f4bd5c" stroke="#d27430" />
        <path d="M-53-25Q-40-48-25-49M29 48q16-9 21-21" fill="none" stroke="#ff9a74" strokeWidth="3.5" strokeLinecap="round" opacity=".7" />
      </g>
    </g>
  );
}

export function LetterArt() {
  return (
    <svg
      viewBox="0 0 660 555"
      className={s.letterArt}
      aria-hidden="true"
      focusable="false"
      fill="none"
    >
      <LetterDefs />
      <Sprigs />
      <g className={s.envelope}>
        <g>
          <rect filter="url(#letter-depth)" x="84" y="173" width="492" height="296" rx="6" fill="#10382c" />
          <Stationery />
          <path d="M84 179Q84 173 90 174l240 173 241-173q5-1 5 5v284q0 6-6 6H90q-6 0-6-6Z" fill="url(#fold)" />
          <path d="M86 467 304 309q26-19 52 0l218 158q-1 2-6 2H92q-5 0-6-2Z" stroke="#0c3d32" strokeWidth="2" fill="url(#bottom)" />
          <path d="m98 450 209-151m48 1 207 150" stroke="#3b8363" strokeWidth="1.5" />
          <path d="M97 197v256h466V197" stroke={gold} strokeWidth="1" opacity=".65" />
          <path d="M102 201v247h456V201" stroke={gold} strokeWidth=".65" opacity=".65" />
          <path d="M84 179Q84 173 90 174l240 173 241-173q5-1 5 5v284q0 6-6 6H90q-6 0-6-6Z" fill="url(#fibers)" opacity=".48" />
          <g className={s.flap}>
            <path d="M85 179Q85 173 91 173h478q6 0 6 6L359 342q-30 22-58 0L85 179Z" fill="#002f24" opacity=".47" transform="translate(0 6)" />
            <path d="M85 179Q85 173 91 173h478q6 0 6 6L359 342q-30 22-58 0L85 179Z" fill="url(#flap)" stroke="#447e62" />
            <path d="M85 179Q85 173 91 173h478q6 0 6 6L359 342q-30 22-58 0L85 179Z" fill="url(#fibers)" opacity=".48" />
            <path d="M103 183h454L351 335q-21 15-42 0L103 183Z" stroke="url(#raised-gold)" strokeWidth="1.65" />
            <path d="M118 188h425L350 329q-20 16-40 0L118 188Z" stroke={gold} strokeWidth=".8" opacity=".84" />
            <g fill={gold}>
              <use href="#twinkle" transform="translate(330 235) scale(.87)" />
              <use href="#twinkle" transform="translate(305 246) scale(.42)" />
              <use href="#twinkle" transform="translate(355 246) scale(.42)" />
            </g>
          </g>
          <g stroke="#d6b67f" opacity=".92" strokeWidth="1.25">
            <path d="M139 437q-28 0-28-28m410 28q28 0 28-28" />
            <path d="m111 441 17-17m421 17-17-17" />
          </g>
          <g fill={gold}>
            <use href="#twinkle" transform="translate(330 427) scale(.5)" />
            <path d="M269 427h47m28 0h47" stroke={gold} strokeWidth="1.3" />
            <circle cx="259" cy="427" r="1.75" /><circle cx="401" cy="427" r="1.75" />
          </g>
          <Seal />
        </g>
      </g>
    </svg>
  );
}
