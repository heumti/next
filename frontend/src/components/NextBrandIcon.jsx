export default function NextBrandIcon({ className = 'w-9 h-9 rounded-xl shrink-0' }) {
  return (
    <svg
      viewBox="0 0 100 100"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="NEXT 로고"
      className={className}
    >
      {/* Black rounded background */}
      <rect width="100" height="100" rx="18" fill="#09090b" />

      <g fill="#ff1a1a">
        {/* Geometric N (x: 8..26, y: 33..67) */}
        <rect x="8" y="33" width="4.2" height="34" />
        <rect x="8" y="33" width="11.1" height="4.5" />
        <rect x="14.9" y="33" width="4.2" height="34" />
        <rect x="14.9" y="62.5" width="11.1" height="4.5" />
        <rect x="21.8" y="33" width="4.2" height="34" />

        {/* Geometric E (x: 30..48, y: 33..67) */}
        <rect x="30" y="33" width="18" height="5.5" />
        <rect x="30" y="47.25" width="18" height="5.5" />
        <rect x="30" y="61.5" width="18" height="5.5" />

        {/* Geometric X (x: 52..70, y: 33..67) */}
        <rect x="52" y="33" width="4.2" height="12.5" />
        <rect x="65.8" y="33" width="4.2" height="12.5" />
        <rect x="52" y="41.8" width="18" height="4.2" />
        <rect x="58.9" y="33" width="4.2" height="34" />
        <rect x="52" y="54" width="18" height="4.2" />
        <rect x="52" y="54.5" width="4.2" height="12.5" />
        <rect x="65.8" y="54.5" width="4.2" height="12.5" />

        {/* Geometric T (x: 74..92, y: 33..67) */}
        <rect x="74" y="33" width="18" height="5" />
        <rect x="74" y="33" width="4.2" height="11" />
        <rect x="87.8" y="33" width="4.2" height="11" />
        <rect x="80.9" y="33" width="4.2" height="34" />
      </g>
    </svg>
  );
}
