// 점수 카드: 점수·등급, 채점표 포인트별 결과, 내 답변 속 근거 문장 하이라이트
const STATUS = {
  covered: { mark: '✓', label: '다룸', cls: 'bg-emerald-100 text-emerald-700' },
  partial: { mark: '△', label: '부분', cls: 'bg-amber-100 text-amber-700' },
  missing: { mark: '✕', label: '안 다룸', cls: 'bg-slate-100 text-slate-500' },
};

const GRADE_CLS = {
  우수: 'text-emerald-700',
  보통: 'text-amber-700',
  '보완 필요': 'text-rose-700',
};

// 근거 문장을 답변 안에서 찾아 <mark>로 감쌉니다. 서버는 공백 차이를 무시하고 찾으므로,
// 여기서 글자 그대로 못 찾는 인용은 하이라이트만 생략합니다 (판정에는 영향 없음).
function highlight(text, quotes) {
  const ranges = [];
  quotes.forEach((q) => {
    const at = q ? text.indexOf(q) : -1;
    if (at >= 0) ranges.push([at, at + q.length]);
  });
  ranges.sort((a, b) => a[0] - b[0]);
  const parts = [];
  let cursor = 0;
  ranges.forEach(([s, e], i) => {
    if (s < cursor) return; // 겹치는 인용은 앞의 것만
    parts.push(text.slice(cursor, s));
    parts.push(
      <mark key={i} className="rounded bg-emerald-100 px-0.5">
        {text.slice(s, e)}
      </mark>
    );
    cursor = e;
  });
  parts.push(text.slice(cursor));
  return parts;
}

// 다시 풀기의 '지난번과 비교' (설계서 §24). 나누는 규칙(부분은 다룬 것으로 치지 않음)은 서버 scoring.compare_points가 정합니다.
// 나빠진 포인트(lost)도 숨기지 않습니다. 고쳤다고 착각하지 않게 하려는 것입니다.
const COMPARE_GROUPS = [
  ['gained', '새로 다룬 포인트', 'text-emerald-700', '＋'],
  ['still', '아직 부족한 포인트', 'text-rose-700', '·'],
  ['lost', '이번에 놓친 포인트', 'text-amber-700', '－'],
];

// '부분'과 '다룸' 사이는 같은 답도 가끔 다르게 채점됩니다(설계서 §25-8 측정, 약 1%). 측정을 다시 하면 이 문장도 고칩니다.
const EDGE_NOTE = "'부분'과 '다룸' 사이는 같은 답도 가끔 다르게 채점돼요(측정 약 1%). 확실한 변화(✕ ↔ ✓)를 먼저 보세요.";

function CompareBox({ cmp, score, grade }) {
  const diff = score - cmp.prev_score;
  const hasEdge = COMPARE_GROUPS.some(([key]) => cmp[key].some((p) => p.edge));
  return (
    <div data-testid="interview-coach-compare" className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-3 text-sm">
      <p className="font-semibold text-slate-800">지난번과 비교 ({cmp.prev_date})</p>
      <p data-testid="interview-coach-compare-score" className="mt-1 text-slate-700">
        {cmp.prev_score}점 → {score}점{' '}
        <span className={diff > 0 ? 'text-emerald-700' : diff < 0 ? 'text-rose-700' : 'text-slate-500'}>
          ({diff > 0 ? '+' : ''}
          {diff})
        </span>
        {cmp.prev_grade !== grade && (
          <span className="ml-2 text-slate-500">
            {cmp.prev_grade} → {grade}
          </span>
        )}
      </p>
      <div className="mt-2 space-y-1">
        {COMPARE_GROUPS.map(([key, title, cls, mark]) =>
          cmp[key].length > 0 ? (
            <div key={key} data-testid={`interview-coach-compare-${key}`}>
              <span className={`font-medium ${cls}`}>{title}</span>
              <ul className="ml-4">
                {cmp[key].map((p) => (
                  <li key={p.id} data-testid={`interview-coach-compare-point-${p.id}`} className="text-slate-700">
                    {mark} {p.label}
                    {/* 판정 변화: 점수 카드와 같은 기호(✓ 다룸, △ 부분, ✕ 안 다룸) */}
                    {p.prev !== p.now && (
                      <span className="ml-2 whitespace-nowrap text-xs text-slate-500">
                        {STATUS[p.prev].mark} → {STATUS[p.now].mark}
                      </span>
                    )}
                    {p.edge && (
                      <span
                        data-testid={`interview-coach-compare-edge-${p.id}`}
                        className="ml-1 rounded bg-slate-100 px-1 text-xs text-slate-500"
                      >
                        경계
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ) : null,
        )}
      </div>
      {hasEdge && (
        <p data-testid="interview-coach-compare-edge-note" className="mt-2 text-xs text-slate-500">
          {EDGE_NOTE}
        </p>
      )}
      <details className="mt-2">
        <summary className="cursor-pointer text-slate-500">지난번 내 답 보기</summary>
        <p data-testid="interview-coach-compare-prev-answer" className="mt-2 whitespace-pre-wrap text-slate-600">
          {cmp.prev_answer_text}
        </p>
      </details>
    </div>
  );
}

export default function ScoreCard({ card, answerText, followupText }) {
  return (
    <div data-testid="interview-coach-score-card" className="space-y-4 rounded-xl border border-slate-200 p-4 sm:p-5">
      <div className="flex items-baseline gap-3">
        <span data-testid="interview-coach-score" className="text-3xl font-bold text-slate-900">
          {card.score}
          <span className="text-base font-normal text-slate-400"> / 100</span>
        </span>
        <span data-testid="interview-coach-grade" className={`font-semibold ${GRADE_CLS[card.grade] || ''}`}>
          {card.grade}
        </span>
        {/* 답하기 전에 용어 설명을 열어 본 문항 표시. 점수는 바꾸지 않습니다. */}
        {card.term_help && (
          <span data-testid="interview-coach-term-help" className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
            용어 도움
          </span>
        )}
      </div>

      {card.compare && <CompareBox cmp={card.compare} score={card.score} grade={card.grade} />}

      <ul className="space-y-2">
        {card.points.map((p) => {
          const s = STATUS[p.status];
          return (
            <li key={p.id} data-testid={`interview-coach-point-${p.id}`} className="text-sm">
              <div className="flex items-start gap-2">
                <span className={`shrink-0 rounded px-1.5 py-0.5 text-xs font-medium ${s.cls}`}>
                  {s.mark} {s.label}
                </span>
                <span className="text-slate-800">
                  {p.label}
                  {p.required && <span className="ml-1 text-xs text-rose-600">(핵심)</span>}
                </span>
              </div>
              {p.quote && <p className="ml-4 sm:ml-14 mt-1 text-xs text-slate-500">근거: “{p.quote}”</p>}
              {p.downgraded && (
                <p className="ml-4 sm:ml-14 mt-1 text-xs text-slate-400">AI가 다뤘다고 판단했지만 답변에서 근거 문장을 찾지 못해 인정하지 않았습니다.</p>
              )}
            </li>
          );
        })}
      </ul>

      {card.misconceptions.length > 0 && (
        <div data-testid="interview-coach-misconceptions" className="rounded-lg bg-rose-50 p-3 text-sm">
          <p className="mb-1 font-semibold text-rose-800">다시 확인해 볼 설명</p>
          <ul className="space-y-1 text-rose-900">
            {card.misconceptions.map((m, i) => (
              <li key={i}>
                “{m.quote}” → {m.note}
              </li>
            ))}
          </ul>
        </div>
      )}

      {card.extras.length > 0 && (
        <div data-testid="interview-coach-extras" className="rounded-lg bg-sky-50 p-3 text-sm">
          <p className="mb-1 font-semibold text-sky-800">채점표 밖의 좋은 언급 (점수에는 반영하지 않음)</p>
          <ul className="space-y-1 text-sky-900">
            {card.extras.map((x, i) => (
              <li key={i}>
                “{x.quote}” → {x.note}
              </li>
            ))}
          </ul>
        </div>
      )}

      <p data-testid="interview-coach-feedback" className="rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
        {card.feedback}
      </p>

      {/* 모범 답안 요지는 꼬리질문을 마치거나 건너뛴 뒤에만 서버가 내려 줍니다. */}
      {card.model_answer && (
        <div data-testid="interview-coach-model-answer" className="rounded-lg border border-emerald-200 p-3 text-sm">
          <p className="mb-2 font-semibold text-emerald-800">모범 답안 요지</p>
          <ul className="space-y-2">
            {card.model_answer.map((m) => {
              const status = card.points.find((p) => p.id === m.id)?.status;
              return (
                <li key={m.id}>
                  <p className="font-medium text-slate-800">
                    {STATUS[status]?.mark ?? ''} {m.label}
                  </p>
                  <p className="text-slate-600">{m.explain}</p>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <details className="text-sm">
        <summary className="cursor-pointer text-slate-500">내 답변 보기 (근거 문장 표시)</summary>
        <p data-testid="interview-coach-my-answer" className="mt-2 whitespace-pre-wrap text-slate-700">
          {highlight(answerText, card.points.map((p) => p.quote))}
        </p>
        {/* 꼬리질문 답으로 인정된 포인트의 근거는 이 답에 있으므로 함께 보여 줍니다. */}
        {followupText && (
          <div data-testid="interview-coach-my-followup" className="mt-3">
            <p className="text-xs font-semibold text-slate-500">꼬리질문 답</p>
            <p className="mt-1 whitespace-pre-wrap text-slate-700">
              {highlight(followupText, card.points.map((p) => p.quote))}
            </p>
          </div>
        )}
      </details>
    </div>
  );
}
