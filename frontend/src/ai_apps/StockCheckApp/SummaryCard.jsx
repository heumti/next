// 30초 요약 카드 (설계서 §16-3). 단계·문구·확인 목록은 서버(rules.summarize)가 정한 값을 그대로 보여 줍니다.
// 화면에서 단계를 다시 계산하지 않는 이유: 판정은 코드 한 곳에서만 해야 테스트와 화면이 어긋나지 않습니다.

// 'low'를 초록이 아니라 회색으로 두는 이유: 초록은 '사도 된다'로 읽힐 수 있어서 (원칙 2, 매매 권유 금지)
const LEVEL_STYLE = {
  high: { box: 'border-rose-300 bg-rose-50', badge: 'bg-rose-600 text-white', label: '확인 필요 많음' },
  caution: { box: 'border-amber-300 bg-amber-50', badge: 'bg-amber-500 text-white', label: '근거 부족' },
  low: { box: 'border-slate-200 bg-slate-50', badge: 'bg-slate-500 text-white', label: '큰 어긋남 없음' },
};

// 등급 집계 표시 순서와 이용자에게 보일 이름 (서버 등급 이름은 그대로 두고 표시만 바꿈)
const COUNT_LABELS = [
  ['일치', '근거 있음'],
  ['불일치', '어긋남'],
  ['맥락 누락', '맥락 부족'],
  ['확인 불가', '확인 안 됨'],
  ['판단 제외', '판단 제외'],
];

export default function SummaryCard({ summary }) {
  const style = LEVEL_STYLE[summary.level] || LEVEL_STYLE.caution;
  return (
    <div data-testid="stock-check-summary" className={`rounded-2xl border-2 p-4 ${style.box}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span
          data-testid="stock-check-summary-level"
          data-level={summary.level}
          className={`rounded-full px-3 py-1 text-xs font-bold ${style.badge}`}
        >
          {style.label}
        </span>
        <p className="text-sm font-semibold text-slate-900">{summary.headline}</p>
      </div>

      <p className="mt-2 text-xs text-slate-600">
        {COUNT_LABELS.filter(([key]) => summary.grade_counts[key]).map(([key, label], i) => (
          <span key={key}>
            {i > 0 && ' · '}
            {label} {summary.grade_counts[key]}
          </span>
        ))}
        {summary.signal_count > 0 && <span className="font-semibold text-rose-700"> · 위험 신호 {summary.signal_count}</span>}
      </p>

      {summary.checklist.length > 0 && (
        <div className="mt-3">
          <p className="text-xs font-semibold text-slate-700">먼저 확인할 것</p>
          <ol className="mt-1 list-decimal space-y-1 pl-5">
            {summary.checklist.map((item) => (
              <li key={item.code} data-testid="stock-check-checklist-item" className="text-sm text-slate-800">
                {item.text}
                {item.url && (
                  <>
                    {' '}
                    {/* 외부 링크는 새 탭 + noopener: 우리 페이지 정보를 외부 페이지가 건드리지 못하게 */}
                    <a href={item.url} target="_blank" rel="noopener noreferrer" className="text-blue-600 underline">
                      바로가기
                    </a>
                  </>
                )}
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}
