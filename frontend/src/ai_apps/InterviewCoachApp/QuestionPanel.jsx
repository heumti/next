import { useState } from 'react';
import ScoreCard from './ScoreCard';
import TermText from './TermText';

// 서버 스키마와 같은 길이 제한 (schema.py AnswerText, FollowupText)
const ANSWER_MIN = 20;
const ANSWER_MAX = 2000;
const FOLLOWUP_MIN = 10;
const FOLLOWUP_MAX = 1000;

export default function QuestionPanel({ session, index, question, call, loading, onNext }) {
  const [text, setText] = useState('');
  const [card, setCard] = useState(null);
  const [followupText, setFollowupText] = useState('');
  const [activeTerm, setActiveTerm] = useState(null); // 펼쳐 둔 용어 설명
  const [opened, setOpened] = useState([]); // 답하기 전에 열어 본 용어 id (답변과 함께 서버에 보냄)
  const isLast = index + 1 >= session.total;
  const trimmed = text.trim().length;

  const submit = async (e) => {
    e.preventDefault();
    const result = await call({ action: 'answer', session_id: session.session_id, index, text, opened_terms: opened });
    if (result) {
      setCard(result);
      setActiveTerm(null);
    }
  };

  // 같은 용어를 다시 누르면 접습니다. 답하기 전에 연 용어만 '용어 도움' 기록 대상입니다.
  const pickTerm = (term) => {
    setActiveTerm((cur) => (cur?.id === term.id ? null : term));
    if (!card && !opened.includes(term.id)) setOpened([...opened, term.id]);
  };

  const submitFollowup = async (e) => {
    e.preventDefault();
    const result = await call({ action: 'followup', session_id: session.session_id, index, text: followupText });
    if (result) setCard(result);
  };

  // 건너뛰기도 서버에 알립니다. 서버가 '꼬리질문을 마쳤다'고 기록해야 모범 답안 요지를 내려 주기 때문입니다.
  const skipFollowup = async () => {
    const result = await call({ action: 'skip', session_id: session.session_id, index });
    if (result) setCard(result);
  };

  const showFollowupForm = card?.followup && !card.followup_answered && !card.followup_skipped;
  // 답하기 전에는 서버가 거른 용어만, 채점 뒤에는 질문이 묻는 개념까지 포함한 전체 목록이 옵니다.
  const terms = card ? card.question.terms : question.terms || [];

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between text-sm text-slate-500">
        <span data-testid="interview-coach-progress">
          {session.track_label} · 문항 {index + 1} / {session.total}
        </span>
        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs">{question.topic}</span>
      </div>
      <p data-testid="interview-coach-question" className="text-lg font-semibold text-slate-900">
        Q. <TermText text={question.text} terms={terms} activeId={activeTerm?.id} onPick={pickTerm} />
      </p>
      {activeTerm && (
        <div data-testid="interview-coach-term-detail" className="rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
          <span className="font-semibold text-slate-900">{activeTerm.word}</span> · {activeTerm.short}
        </div>
      )}
      {!card && terms.length > 0 && (
        <p className="text-xs text-slate-400">점선 밑줄 용어를 누르면 짧은 설명이 열립니다. 점수에는 영향이 없습니다.</p>
      )}
      {/* 상황 변형 질문이면, 채점 후에 같은 채점표의 원래 질문을 보여 줍니다. 답하기 전에 보이면 상황을 생각하는 연습이 안 되기 때문입니다. */}
      {card && question.base_text && question.base_text !== question.text && (
        <details data-testid="interview-coach-base-question" className="text-sm text-slate-500">
          <summary className="cursor-pointer">원래 질문 보기</summary>
          <p className="mt-1">{question.base_text}</p>
        </details>
      )}

      {!card && (
        <form onSubmit={submit} className="space-y-2">
          <textarea
            data-testid="interview-coach-answer"
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={ANSWER_MAX}
            rows={7}
            className="w-full rounded-lg border border-slate-300 p-3 text-sm"
            placeholder="면접관에게 말하듯 답변을 적어 주세요. (20자 이상)"
          />
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400">
              {trimmed} / {ANSWER_MAX}자
            </span>
            <button
              type="submit"
              data-testid="interview-coach-submit"
              disabled={loading || trimmed < ANSWER_MIN}
              className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
            >
              {loading ? '채점 중...' : '답변 제출'}
            </button>
          </div>
        </form>
      )}

      {card && <ScoreCard card={card} answerText={text} />}

      {/* 채점 뒤에는 원래 질문의 용어와 질문이 묻는 개념 설명까지 모아 보여 줍니다 (모범 답안 요지와 같은 시점). */}
      {card && terms.length > 0 && (
        <details data-testid="interview-coach-terms" className="rounded-lg border border-slate-200 p-3 text-sm">
          <summary className="cursor-pointer font-semibold text-slate-700">이 문항의 용어 ({terms.length})</summary>
          <dl className="mt-2 space-y-2">
            {terms.map((t) => (
              <div key={t.id}>
                <dt className="font-medium text-slate-800">{t.word}</dt>
                <dd className="text-slate-600">{t.short}</dd>
              </div>
            ))}
          </dl>
        </details>
      )}

      {showFollowupForm && (
        <form
          onSubmit={submitFollowup}
          data-testid="interview-coach-followup"
          className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-4"
        >
          <p className="text-sm font-semibold text-amber-900">꼬리질문</p>
          <p data-testid="interview-coach-followup-question" className="text-sm text-amber-900">
            {card.followup.question}
          </p>
          <textarea
            data-testid="interview-coach-followup-answer"
            value={followupText}
            onChange={(e) => setFollowupText(e.target.value)}
            maxLength={FOLLOWUP_MAX}
            rows={3}
            className="w-full rounded-lg border border-amber-300 bg-white p-3 text-sm"
            placeholder="10자 이상 답해 주세요. 이 포인트만 다시 채점합니다."
          />
          <div className="flex gap-2">
            <button
              type="submit"
              data-testid="interview-coach-followup-submit"
              disabled={loading || followupText.trim().length < FOLLOWUP_MIN}
              className="rounded-lg bg-amber-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
            >
              꼬리질문 답하기
            </button>
            <button
              type="button"
              data-testid="interview-coach-followup-skip"
              onClick={skipFollowup}
              disabled={loading}
              className="rounded-lg px-4 py-2 text-sm text-amber-800 hover:bg-amber-100"
            >
              건너뛰기
            </button>
          </div>
        </form>
      )}

      {card && card.improved !== null && card.improved !== undefined && (
        <p data-testid="interview-coach-improved" className="text-sm text-emerald-700">
          {card.improved ? '꼬리질문 답변으로 점수가 올랐습니다.' : '꼬리질문 답변에서도 이 포인트를 찾지 못했습니다.'}
        </p>
      )}

      {card && !showFollowupForm && (
        <button
          type="button"
          data-testid="interview-coach-next"
          onClick={onNext}
          disabled={loading}
          className="rounded-lg bg-emerald-600 px-5 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {isLast ? '결과 보기' : '다음 질문'}
        </button>
      )}
    </div>
  );
}
