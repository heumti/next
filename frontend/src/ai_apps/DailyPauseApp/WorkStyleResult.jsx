// 일하는 스타일 결과: 위쪽은 항상 보이는 요약, 아래는 펼쳐 보는 상세 (설계서 §4-4).
function Section({ title, children, open = false }) {
  return (
    <details open={open} className="border-t border-slate-100 py-3 group">
      <summary className="cursor-pointer text-sm font-semibold text-slate-800">{title}</summary>
      <div className="mt-2 text-sm leading-relaxed text-slate-700">{children}</div>
    </details>
  );
}

function AxisBar({ axis }) {
  const left = Math.round(axis.left_percent);
  return (
    <div className="text-xs">
      <div className="grid grid-cols-[7rem_1fr_7rem] items-center gap-2">
        <span className={`text-right ${axis.letter === axis.left_letter ? 'text-slate-900 font-medium' : 'text-slate-400'}`}>
          {axis.left_name} {left}%
        </span>
        <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
          <div className="h-full bg-violet-400" style={{ width: `${left}%` }} />
        </div>
        <span className={axis.letter === axis.right_letter ? 'text-slate-900 font-medium' : 'text-slate-400'}>
          {100 - left}% {axis.right_name}
        </span>
      </div>
      <p className="text-center text-slate-400 mt-0.5">
        {axis.name}: {axis.strength_label}
      </p>
    </div>
  );
}

export default function WorkStyleResult({ result, onRetry }) {
  const t = result.type;
  return (
    <div data-testid="daily-pause-test-result">
      <div className="flex items-center gap-3">
        <span
          data-testid="daily-pause-test-type-code"
          className="rounded-lg bg-violet-100 px-3 py-1 font-mono text-base font-bold text-violet-800"
        >
          {t.code}
        </span>
        <div>
          <p className="text-xl font-bold text-slate-900">{t.name}</p>
          <p className="text-sm text-slate-500">{t.summary}</p>
        </div>
      </div>

      <div className="mt-5 space-y-3">
        {result.axes.map((a) => (
          <AxisBar key={a.key} axis={a} />
        ))}
      </div>

      <div className="mt-5">
        <Section title="강점과 조심할 점" open>
          <p className="font-medium text-slate-800">강점</p>
          <ul className="list-disc pl-5">
            {t.strengths.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
          <p className="mt-2 font-medium text-slate-800">조심할 점</p>
          <ul className="list-disc pl-5">
            {t.cautions.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </Section>
        <Section title="업무 환경 속 모습">
          {t.scenes.map((s) => (
            <p key={s.key} className="mb-1.5">
              <b className="text-slate-800">{s.label}</b> — {s.text}
            </p>
          ))}
        </Section>
        <Section title="강점이 잘 드러나는 역할">
          <div className="flex flex-wrap gap-2">
            {t.roles.map((r) => (
              <span key={r} className="rounded-full bg-emerald-50 text-emerald-800 px-3 py-1 text-xs">
                {r}
              </span>
            ))}
          </div>
          <p className="mt-2 text-xs text-slate-400">
            진로를 정하기 위한 추천이 아니라, 이런 역할에서 강점이 잘 드러날 수 있다는 뜻이에요.
          </p>
        </Section>
        <Section title="잘 맞는 동료">
          <p>
            <span className="font-mono font-semibold text-violet-700">{result.mate.code}</span> {result.mate.name}
          </p>
          <p className="text-slate-600">{result.mate.text}</p>
        </Section>
        <Section title="부딪히기 쉬운 동료와 함께 일하는 팁">
          <p>
            <span className="font-mono font-semibold text-violet-700">{result.clash.code}</span> {result.clash.name}
          </p>
          <p className="text-slate-600">{result.clash.text}</p>
        </Section>
        <Section title="이 유형에게 맞는 쉬는 방법">
          <p>{t.rest}</p>
        </Section>
      </div>

      <p className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-400">{result.notice}</p>
      <button
        type="button"
        data-testid="daily-pause-test-retry"
        onClick={onRetry}
        className="mt-3 rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
      >
        다시 하기
      </button>
    </div>
  );
}
