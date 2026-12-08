// Animated, expressive SVG icons for Player, Enemy, and Treasure (1 tile each)

const DIR_ROTATION = {
  0: -90, // UP
  1: 0,   // RIGHT
  2: 90,  // DOWN
  3: 180, // LEFT
};

export function PlayerIcon({ dir = 1, danger = false }) {
  const flipX = dir === 3 ? -1 : 1;
  const tilt = dir === 0 ? -18 : dir === 2 ? 18 : 0;

  return (
    <svg
      viewBox="0 0 48 48"
      className={`w-[92%] h-[92%] drop-shadow-[0_2px_4px_rgba(0,0,0,0.55)] transition-transform duration-100 ${
        danger ? 'animate-pulse' : ''
      }`}
      style={{ transform: `scaleX(${flipX}) rotate(${tilt}deg)` }}
      aria-label="주인공"
    >
      {/* Rising Oxygen Bubbles */}
      <circle cx="38" cy="9" r="2.6" fill="#e0f2fe" opacity="0.9">
        <animate attributeName="cy" values="12;6;12" dur="1.4s" repeatCount="indefinite" />
      </circle>
      <circle cx="42" cy="15" r="1.8" fill="#bae6fd" opacity="0.85">
        <animate attributeName="cy" values="17;11;17" dur="1.1s" repeatCount="indefinite" />
      </circle>

      {/* Snorkel Tube */}
      <path
        d="M32 10 L35 10 Q38 10 38 15 L38 25 Q38 29 33 29"
        fill="none"
        stroke="#facc15"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      <rect x="30" y="7.5" width="5" height="4" rx="2" fill="#f97316" />

      {/* Diver Body / Suit */}
      <ellipse cx="22" cy="36" rx="11" ry="8" fill={danger ? '#ef4444' : '#2563eb'} stroke="#ffffff" strokeWidth="2" />
      <rect x="17" y="32" width="10" height="5" rx="2.5" fill="#facc15" />

      {/* Diver Head */}
      <circle cx="23" cy="21" r="12" fill="#fde68a" stroke="#ffffff" strokeWidth="2" />
      {/* Diving Cap */}
      <path d="M11 20 A12 12 0 0 1 35 20 Q23 15 11 20 Z" fill={danger ? '#dc2626' : '#4f46e5'} />

      {/* Diving Goggles */}
      <rect x="14" y="17" width="19" height="9" rx="4.5" fill="#0ea5e9" stroke="#1e293b" strokeWidth="2.2" />
      <rect x="17" y="19" width="6" height="3" rx="1.5" fill="#e0f2fe" opacity="0.9" />
      {/* Cheerful Eyes inside Goggles */}
      <circle cx="20" cy="22" r="1.7" fill="#0f172a" />
      <circle cx="28" cy="22" r="1.7" fill="#0f172a" />
      {/* Smile */}
      <path d="M21 28 Q24 30.5 27 28" fill="none" stroke="#92400e" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function EnemyIcon({ dir = 1 }) {
  const rot = DIR_ROTATION[dir] ?? 0;

  return (
    <svg
      viewBox="0 0 48 48"
      className="w-[92%] h-[92%] drop-shadow-[0_2px_4px_rgba(0,0,0,0.6)] transition-transform duration-100"
      style={{ transform: `rotate(${rot}deg)` }}
      aria-label="적"
    >
      {/* Tail Fin (Animated wag) */}
      <polygon points="4,15 14,24 4,33 9,24" fill="#be123c" stroke="#fda4af" strokeWidth="1.4">
        <animateTransform
          attributeName="transform"
          type="rotate"
          values="-8 14 24; 8 14 24; -8 14 24"
          dur="0.45s"
          repeatCount="indefinite"
        />
      </polygon>

      {/* Top & Bottom Spiky Fins */}
      <polygon points="18,12 26,4 30,13" fill="#9f1239" stroke="#fecdd3" strokeWidth="1.2" />
      <polygon points="19,35 25,43 30,35" fill="#9f1239" stroke="#fecdd3" strokeWidth="1.2" />

      {/* Piranha / Shark Body */}
      <ellipse cx="27" cy="24" rx="15" ry="12" fill="#e11d48" stroke="#fff1f2" strokeWidth="2" />
      {/* Belly Stripe */}
      <path d="M16 28 Q27 35 39 27 Q27 31 16 28 Z" fill="#fda4af" opacity="0.85" />

      {/* Fierce Glowing Eye */}
      <circle cx="33" cy="19.5" r="4.2" fill="#fef08a" stroke="#1e293b" strokeWidth="1.5" />
      <circle cx="34.2" cy="19.5" r="2" fill="#0f172a" />
      {/* Angry Brow */}
      <line x1="29" y1="15" x2="37" y2="17" stroke="#0f172a" strokeWidth="2.2" strokeLinecap="round" />

      {/* Chomping Teeth */}
      <path d="M32 27 L35 24 L37.5 27.5 L40 24.5 L42 27" fill="none" stroke="#ffffff" strokeWidth="2" strokeLinejoin="round" />
    </svg>
  );
}

export function TreasureIcon() {
  return (
    <svg
      viewBox="0 0 48 48"
      className="w-[88%] h-[88%] drop-shadow-[0_2px_5px_rgba(245,158,11,0.75)]"
      aria-label="보물"
    >
      {/* Pulsing Halo */}
      <circle cx="24" cy="24" r="19" fill="#fef08a" opacity="0.28">
        <animate attributeName="r" values="16;20;16" dur="1.6s" repeatCount="indefinite" />
        <animate attributeName="opacity" values="0.2;0.42;0.2" dur="1.6s" repeatCount="indefinite" />
      </circle>

      {/* Treasure Chest Base */}
      <rect x="8" y="21" width="32" height="19" rx="4" fill="#b45309" stroke="#fef3c7" strokeWidth="2" />
      {/* Lid */}
      <path d="M8 22 Q24 10 40 22 Z" fill="#d97706" stroke="#fef3c7" strokeWidth="2" />
      {/* Gold Trim & Lock */}
      <rect x="8" y="21" width="32" height="4" fill="#facc15" />
      <rect x="20.5" y="19.5" width="7" height="9" rx="2" fill="#fde047" stroke="#92400e" strokeWidth="1.5" />
      <circle cx="24" cy="24" r="1.5" fill="#78350f" />

      {/* Sparkling Gem Star */}
      <path d="M24 4 L26 9.5 L31.5 11.5 L26 13.5 L24 19 L22 13.5 L16.5 11.5 L22 9.5 Z" fill="#fef08a">
        <animate attributeName="opacity" values="0.65;1;0.65" dur="1.1s" repeatCount="indefinite" />
      </path>
    </svg>
  );
}
