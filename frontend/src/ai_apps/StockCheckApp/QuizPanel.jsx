import { useRef, useState } from 'react';
import apiClient from '../../api/client';
import CandleChart from './CandleChart';

// 판단 훈련 화면 (설계서 §11). 정답·사실은 서버(코드)가 정한 값을 그대로 보여 주고, 화면에서 판정하지 않습니다.
// 답하기 전에는 서버가 종목명·날짜·이후 시세를 보내지 않으므로, 이 화면에도 그 정보가 없습니다.

const QUESTION_NOTE =
  '가격은 공시 전날(D-1) 종가 = 100, 거래량은 직전 60거래일 평균 = 100인 지수입니다. 날짜는 공시일(D0) 기준으로 표시합니다.';
const REVEAL_NOTE = '실제 날짜·가격입니다 (D-60 ~ D+20). 과거 결과이며 현재 종목에 대한 매매 신호가 아닙니다.';
const CHOICE_STYLE = {
  up: 'border-rose-300 text-rose-700 hover:bg-rose-50',
  flat: 'border-slate-300 text-slate-700 hover:bg-slate-50',
  down: 'border-blue-300 text-blue-700 hover:bg-blue-50',
};

// 기술적 신호의 tone(코드가 정한 값)별 색과 이름. 한국식으로 상승 빨강, 하락 파랑
const TONE = {
  up: { name: '상승 쪽', className: 'bg-rose-100 text-rose-700' },
  down: { name: '하락·경계 쪽', className: 'bg-blue-100 text-blue-700' },
  neutral: { name: '중립', className: 'bg-slate-100 text-slate-600' },
};
const TECH_NOTE = '기술적 지표는 과거 가격을 정리한 숫자이며 미래 움직임을 보장하지 않습니다.';

// 공시 핵심 숫자 표 (설계서 §13). 문제 화면에는 비율·방향만, 답한 뒤에는 금액 칸이 더해집니다.
function FigureTable({ figures, withAmount, testId }) {
  if (!figures?.length) return null;
  return (
    <table className="mt-2 w-full text-left text-sm">
      <tbody className="text-slate-700">
        {figures.map((f) => (
          <tr key={f.name} data-testid={testId} className="border-t border-slate-200 align-top">
            <td className="whitespace-nowrap py-1 pr-3 font-medium">{f.name}</td>
            <td className="py-1 pr-3">
              {f.value}
              {f.basis && <span className="ml-1 text-xs text-slate-400">({f.basis})</span>}
            </td>
            {withAmount && <td className="py-1 text-xs text-slate-500">{f.amount}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const pct = (v) => `${v > 0 ? '+' : ''}${v.toFixed(1)}%`;

export default function QuizPanel({ slug, onFatal }) {
  const [question, setQuestion] = useState(null);
  const [result, setResult] = useState(null);
  const [message, setMessage] = useState('');
  const [disclaimer, setDisclaimer] = useState('');
  const [loading, setLoading] = useState(false);
  const topRef = useRef(null);

  const call = async (body) => {
    setLoading(true);
    try {
      const res = await apiClient.post(`/api/ai-apps/${slug}/run`, body);
      return res.data?.result ?? null;
    } catch (err) {
      const status = err.response?.status;
      if (!status || status >= 500) {
        onFatal(new Error(err.response?.data?.detail || '서비스 오류')); // 오류 화면으로 넘김 (이 앱 안에서만 격리)
      } else {
        setMessage('요청을 처리하지 못했습니다. 다음 문제를 받아 다시 시도해 주세요.');
      }
      return null;
    } finally {
      setLoading(false);
    }
  };

  const nextQuestion = async () => {
    const data = await call({ action: 'quiz_next' });
    if (!data) return;
    setResult(null);
    setQuestion(data.question);
    setMessage(data.message || '');
    setDisclaimer(data.disclaimer || '');
    // 다음 문제 버튼은 해설 맨 아래에 있으므로, 새 문제를 받으면 화면 위(문제 시작점)로 올려 줍니다
    topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const answer = async (choice) => {
    const data = await call({ action: 'quiz_answer', quiz_id: question.quiz_id, choice });
    if (data) setResult(data);
  };

  // 같은 testid를 쓰지만 위·아래 버튼이 동시에 보이는 일은 없습니다 (문제 전 / 해설 뒤)
  const nextButton = (label) => (
    <button
      type="button"
      data-testid="stock-check-quiz-next"
      onClick={nextQuestion}
      disabled={loading}
      className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
    >
      {loading ? '불러오는 중...' : label}
    </button>
  );

  const labelOf = (value) => question?.choices.find((c) => c.value === value)?.label ?? value;

  return (
    <div ref={topRef} className="space-y-4">
      {disclaimer && (
        <p data-testid="stock-check-quiz-disclaimer" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
          {disclaimer}
        </p>
      )}
      {!question && (
        <p className="text-sm text-slate-600">
          과거 공시와 그때까지의 차트만 보고, 이후 20거래일 동안 주가가 상승·보합·하락 중 어떻게 움직였을지 예상해 보는 연습입니다. 회사 이름과 날짜는 답한 뒤에 공개됩니다.
        </p>
      )}
      {/* 문제를 받기 전(또는 답 제출이 실패했을 때)에만 위에 둡니다. 평소에는 해설을 다 읽은 자리(아래)에서 넘어갑니다. */}
      {(!question || (message && !result)) && nextButton(question ? '다음 문제' : '문제 받기')}
      {message && (
        <p data-testid="stock-check-quiz-message" className="text-sm text-slate-600">
          {message}
        </p>
      )}

      {question && (
        <section className="space-y-4">
          <div data-testid="stock-check-quiz-disclosure" className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <p className="text-sm font-semibold text-slate-900">
              {question.company} · 공시: {question.disclosure.title}
            </p>
            <FigureTable figures={question.disclosure.figures} testId="stock-check-quiz-figure" />
            <p className="mt-2 text-xs text-slate-500">
              [{question.disclosure.kind_label}] {question.disclosure.meaning}
            </p>
          </div>
          <CandleChart chart={question.chart} note={QUESTION_NOTE} testId="stock-check-quiz-chart" />
          <p className="text-sm font-medium text-slate-900">{question.question}</p>
          <div className="flex flex-wrap gap-2">
            {question.choices.map((c) => (
              <button
                key={c.value}
                type="button"
                data-testid={`stock-check-quiz-choice-${c.value}`}
                onClick={() => answer(c.value)}
                disabled={loading || Boolean(result)}
                className={`rounded-lg border px-4 py-2 text-sm font-medium disabled:opacity-50 ${CHOICE_STYLE[c.value]} ${
                  result?.choice === c.value ? 'ring-2 ring-slate-900' : ''
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>
        </section>
      )}

      {result && (
        <section data-testid="stock-check-quiz-result" className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex flex-wrap items-center gap-2">
            <span
              data-testid="stock-check-quiz-verdict"
              className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                result.is_correct ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'
              }`}
            >
              {result.is_correct ? '정답' : '오답'}
            </span>
            <span className="text-sm text-slate-700">
              내 예상: {labelOf(result.choice)} · 실제 결과: <b>{labelOf(result.correct_choice)}</b> · D+1 시가 → D+20 종가{' '}
              {pct(result.return_pct)}
            </span>
          </div>
          <p className="text-xs text-slate-500">
            기간 중 최고 D+{result.path.high_day} ({pct(result.path.high_pct)}), 최저 D+{result.path.low_day} (
            {pct(result.path.low_pct)})
          </p>
          {/* 결과는 글보다 그림이 먼저 이해되므로, 이후 20거래일 차트를 해설 글보다 위에 둡니다 */}
          <CandleChart chart={result.chart} note={REVEAL_NOTE} testId="stock-check-quiz-reveal-chart" />
          <p data-testid="stock-check-quiz-reveal" className="text-sm text-slate-700">
            실제 회사: <b>{result.reveal.stock.name}</b> ({result.reveal.stock.code}) · 공시일 {result.reveal.event_date} ·{' '}
            {/* 외부 링크는 새 탭 + noopener: 우리 페이지 정보를 외부 페이지가 건드리지 못하게 */}
            <a href={result.reveal.url} target="_blank" rel="noopener noreferrer" className="text-blue-600 underline">
              DART 원문
            </a>
          </p>
          {result.reveal.figures?.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-slate-500">공시 핵심 숫자 (실제 금액 포함)</p>
              <FigureTable figures={result.reveal.figures} withAmount testId="stock-check-quiz-reveal-figure" />
            </div>
          )}
          <div>
            <p className="text-xs font-semibold text-slate-500">당시(D-1까지) 보이던 사실</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-slate-700">
              {result.facts.map((f) => (
                <li key={f.code} data-testid="stock-check-quiz-fact">
                  {f.label}
                </li>
              ))}
            </ul>
          </div>
          {result.technical.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-slate-500">기술적 신호 (D-1까지)</p>
              <ul className="mt-1 space-y-1 text-sm text-slate-700">
                {result.technical.map((t) => (
                  <li key={t.code} data-testid="stock-check-quiz-tech" className="flex flex-wrap items-baseline gap-x-2">
                    <span className="font-medium">{t.name}</span>
                    <span className="text-slate-500">{t.value}</span>
                    <span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${TONE[t.tone].className}`}>
                      {TONE[t.tone].name}
                    </span>
                    <span className="basis-full text-xs text-slate-500">{t.label}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {result.checkpoints.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-slate-500">대응 지점 (D+1 ~ D+20, 종가 기준)</p>
              <table className="mt-1 w-full text-left text-sm">
                <thead className="text-xs text-slate-500">
                  <tr>
                    <th className="py-1 font-medium">기준</th>
                    <th className="py-1 font-medium">처음 닿은 날</th>
                    <th className="py-1 font-medium">그날 나갔다면</th>
                  </tr>
                </thead>
                <tbody className="text-slate-700">
                  {result.checkpoints.map((c) => (
                    <tr key={c.code} data-testid="stock-check-quiz-checkpoint" title={c.label} className="border-t border-slate-100">
                      <td className="py-1">{c.name}</td>
                      <td className="py-1">{c.day ? `D+${c.day}` : '닿지 않음'}</td>
                      <td className="py-1">{c.day ? pct(c.exit_return_pct) : '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="rounded-lg bg-slate-50 p-3">
            <p className="text-xs font-semibold text-slate-500">모범답안</p>
            <p data-testid="stock-check-quiz-model-answer" className="mt-1 text-sm text-slate-800">
              {result.model_answer}
            </p>
          </div>
          {result.technical_answer && (
            <div className="rounded-lg bg-slate-50 p-3">
              <p className="text-xs font-semibold text-slate-500">기술적 분석 해설</p>
              <p data-testid="stock-check-quiz-technical-answer" className="mt-1 text-sm text-slate-800">
                {result.technical_answer}
              </p>
              <p className="mt-2 text-[11px] text-slate-400">{TECH_NOTE}</p>
            </div>
          )}
          <p className="text-xs text-amber-700">{result.caution}</p>
          <div className="flex justify-end">{nextButton('다음 문제')}</div>
        </section>
      )}
    </div>
  );
}
