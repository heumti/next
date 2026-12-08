// 질문 문장 속 사전 용어에 점선 밑줄을 긋고, 누르면 onPick(term)을 부릅니다 (설계서 §11-2).
// 어떤 용어를 보여 줄지는 서버가 정해서 보냅니다. 화면은 서버가 알려 준 표기(surfaces)를 문장에서 찾아 밑줄만 긋습니다.

// 문장에서 용어 표기가 나오는 구간을 찾습니다. "REST API"와 "API"처럼 겹치면 긴 쪽을 씁니다.
function findRanges(text, terms) {
  const candidates = [];
  terms.forEach((term) => {
    term.surfaces.forEach((surface) => {
      const at = surface ? text.indexOf(surface) : -1;
      if (at >= 0) candidates.push({ start: at, end: at + surface.length, term });
    });
  });
  candidates.sort((a, b) => a.start - b.start || b.end - b.start - (a.end - a.start));
  const ranges = [];
  let cursor = 0;
  candidates.forEach((c) => {
    if (c.start < cursor) return; // 앞 구간과 겹치면 건너뜀
    ranges.push(c);
    cursor = c.end;
  });
  return ranges;
}

export default function TermText({ text, terms, activeId, onPick }) {
  const parts = [];
  let cursor = 0;
  findRanges(text, terms).forEach(({ start, end, term }) => {
    parts.push(text.slice(cursor, start));
    parts.push(
      <button
        key={`${term.id}-${start}`}
        type="button"
        data-testid={`interview-coach-term-${term.id}`}
        onClick={() => onPick(term)}
        aria-expanded={activeId === term.id}
        className="cursor-help border-b border-dashed border-slate-500 hover:bg-slate-100"
      >
        {text.slice(start, end)}
      </button>
    );
    cursor = end;
  });
  parts.push(text.slice(cursor));
  return parts;
}
