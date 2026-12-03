import { useState } from 'react';
import apiClient from '../../api/client';
import CandleChart from './CandleChart';

// 판단 훈련 화면 (설계서 §11). 정답·사실은 서버(코드)가 정한 값을 그대로 보여 주고, 화면에서 판정하지 않습니다.
// 답하기 전에는 서버가 종목명·날짜·이후 시세를 보내지 않으므로, 이 화면에도 그 정보가 없습니다.

const QUESTION_NOTE =
  '가격은 공시 전날(D-1) 종가 = 100, 거래량은 직전 60거래일 평균 = 100인 지수입니다. 날짜는 공시일(D0) 기준으로 표시합니다.';
const REVEAL_NOTE = '실제 날짜·가격입니다 (D-60 ~ D+20). 과거 결과이며 현재 종목에 대한 매매 신호가 아닙니다.';
const CHOICE_STYLE = {
  buy: 'border-rose-300 text-rose-700 hover:bg-rose-50',
  hold: 'border-slate-300 text-slate-700 hover:bg-slate-50',
  sell: 'border-blue-300 text-blue-700 hover:bg-blue-50',
};

const pct = (v) => `${v > 0 ? '+' : ''}${v.toFixed(1)}%`;

export default function QuizPanel({ slug, onFatal }) {
  const [question, setQuestion] = useState(null);
  const [result, setResult] = useState(null);
  const [message, setMessage] = useState('');
  const [disclaimer, setDisclaimer] = useState('');
  const [loading, setLoading] = useState(false);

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
  };

  const answer = async (choice) => {
    const data = await call({ action: 'quiz_answer', quiz_id: question.quiz_id, choice });
    if (data) setResult(data);
  };

  const labelOf = (value) => question?.choices.find((c) => c.value === value)?.label ?? value;

  return (
    <div className="space-y-4">
      {disclaimer && (
        <p data-testid="stock-check-quiz-disclaimer" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
          {disclaimer}
        </p>
      )}
      {!question && (
        <p className="text-sm text-slate-600">
          과거 공시와 그때까지의 차트만 보고 매수·현금 관망·매도 중 하나를 고르는 연습입니다. 회사 이름과 날짜는 답한 뒤에 공개됩니다.
        </p>
      )}
      <button
        type="button"
        data-testid="stock-check-quiz-next"
        onClick={nextQuestion}
        disabled={loading}
        className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
      >
        {loading ? '불러오는 중...' : question ? '다음 문제' : '문제 받기'}
      </button>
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
            <p className="mt-1 text-xs text-slate-500">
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
              내 선택: {labelOf(result.choice)} · 결과 기준 정답: <b>{labelOf(result.correct_choice)}</b> · D+1 시가 → D+20 종가{' '}
              {pct(result.return_pct)}
            </span>
          </div>
          <p className="text-xs text-slate-500">
            기간 중 최고 D+{result.path.high_day} ({pct(result.path.high_pct)}), 최저 D+{result.path.low_day} (
            {pct(result.path.low_pct)})
          </p>
          <p data-testid="stock-check-quiz-reveal" className="text-sm text-slate-700">
            실제 회사: <b>{result.reveal.stock.name}</b> ({result.reveal.stock.code}) · 공시일 {result.reveal.event_date} ·{' '}
            {/* 외부 링크는 새 탭 + noopener: 우리 페이지 정보를 외부 페이지가 건드리지 못하게 */}
            <a href={result.reveal.url} target="_blank" rel="noopener noreferrer" className="text-blue-600 underline">
              DART 원문
            </a>
          </p>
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
          <div className="rounded-lg bg-slate-50 p-3">
            <p className="text-xs font-semibold text-slate-500">모범답안</p>
            <p data-testid="stock-check-quiz-model-answer" className="mt-1 text-sm text-slate-800">
              {result.model_answer}
            </p>
          </div>
          <p className="text-xs text-amber-700">{result.caution}</p>
          <CandleChart chart={result.chart} note={REVEAL_NOTE} testId="stock-check-quiz-reveal-chart" />
        </section>
      )}
    </div>
  );
}
