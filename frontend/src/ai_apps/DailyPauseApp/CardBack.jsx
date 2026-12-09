// 타로 카드 뒷면. 원판 뒷면 그림 대신 우리 SVG 무늬를 그립니다 (설계서 §12-1).
// 22장을 한꺼번에 펼쳐도 가볍도록 이미지 파일이 아니라 코드로 그립니다.
export default function CardBack({ className = '' }) {
  return (
    <div
      className={`h-full w-full overflow-hidden rounded-lg border-2 border-violet-300 bg-gradient-to-br from-violet-800 via-indigo-900 to-slate-900 ${className}`}
    >
      <svg viewBox="0 0 60 100" className="h-full w-full" aria-hidden="true">
        {/* pattern(id)을 쓰면 22장에 같은 id가 반복되므로, 무늬는 모양만으로 그립니다. */}
        <rect x="5" y="5" width="50" height="90" rx="4" fill="rgb(196 181 253 / 0.08)" stroke="rgb(196 181 253 / 0.6)" strokeWidth="0.8" />
        <circle cx="30" cy="50" r="13" fill="none" stroke="rgb(221 214 254 / 0.7)" strokeWidth="0.8" />
        <path d="M30 39 L32.5 47.5 L41 50 L32.5 52.5 L30 61 L27.5 52.5 L19 50 L27.5 47.5 Z" fill="rgb(221 214 254 / 0.85)" />
        <path d="M30 14 l1.2 3 3 1.2 -3 1.2 -1.2 3 -1.2 -3 -3 -1.2 3 -1.2 Z M30 78 l1.2 3 3 1.2 -3 1.2 -1.2 3 -1.2 -3 -3 -1.2 3 -1.2 Z" fill="rgb(221 214 254 / 0.6)" />
      </svg>
    </div>
  );
}
