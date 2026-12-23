// 줄 번호가 붙은 코드 보기 (설계서 §13-11).
// 코드 하이라이트 라이브러리를 쓰지 않는 이유: 팀이 함께 쓰는 package.json을 바꾸지 않으려는 것과,
// 여기서 필요한 것은 색칠보다 '몇 번째 줄인지'를 정확히 보여 주고 누를 수 있게 하는 것이라서입니다.

// 줄 표시 색: 확정 지적(빨강) > AI 의견(파랑) > 내가 짚은 줄(노랑) 순으로 우선합니다.
// range: AI가 볼 범위로 고른 줄(초록)
const MARK_CLS = {
  finding: 'bg-rose-50',
  opinion: 'bg-sky-50',
  self: 'bg-amber-50',
  range: 'bg-emerald-50',
};

// start: 첫 줄의 번호. 큰 파일에서 고른 범위만 보여 줄 때도 원본 줄 번호를 그대로 쓰려고 둡니다(서버·AI와 같은 번호).
export default function CodeView({
  lines, start = 1, marks = {}, selectable = false, selected = [], onPick, pickTitle = '이 줄 짚어 보기',
}) {
  const width = String(start + lines.length - 1).length;
  return (
    <div
      data-testid="interview-coach-review-code"
      className="max-h-96 overflow-auto rounded-xl border border-slate-200 bg-slate-50 font-mono text-xs leading-5"
    >
      <table className="w-full border-collapse">
        <tbody>
          {lines.map((line, i) => {
            const n = start + i;
            const picked = selected.includes(n);
            return (
              <tr key={n} className={picked ? 'bg-amber-100' : MARK_CLS[marks[n]] || ''}>
                <td className="w-0 select-none border-r border-slate-200 px-2 text-right align-top text-slate-400">
                  {selectable ? (
                    <button
                      type="button"
                      data-testid={`interview-coach-review-line-${n}`}
                      onClick={() => onPick(n)}
                      aria-pressed={picked}
                      title={pickTitle}
                      className="w-full text-right hover:text-amber-700"
                      style={{ minWidth: `${width}ch` }}
                    >
                      {n}
                    </button>
                  ) : (
                    <span style={{ minWidth: `${width}ch`, display: 'inline-block' }}>{n}</span>
                  )}
                </td>
                {/* whitespace-pre: 들여쓰기가 의미인 Python 코드가 그대로 보이게 */}
                <td className="whitespace-pre px-3 text-slate-800">{line || ' '}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
