import { useEffect, useRef, useState } from 'react';
import { draftKey, drafts } from './drafts';
import { DROPPED } from './dropped';
import ScoreCard from './ScoreCard';
import TermText from './TermText';
import WaitingPanel from './WaitingPanel';

// 서버 스키마와 같은 길이 제한 (schema.py AnswerText, FollowupText)
const ANSWER_MIN = 20;
const ANSWER_MAX = 2000;
const FOLLOWUP_MIN = 10;
const FOLLOWUP_MAX = 1000;
// 연결이 끊긴 뒤 저장된 결과를 다시 확인하는 간격·횟수 (설계서 §22-8: 15초 × 12번, 약 3분).
// 처음엔 8번(약 2분)이었지만 실제 모델 채점이 약 110초 걸려 7번째에야 찾은 일이 있어 늘렸습니다.
// 첫 확인은 바로 합니다. 서버가 이미 저장을 끝냈으면 기다릴 필요가 없기 때문입니다.
const RECOVER_INTERVAL_MS = 15000;
const RECOVER_MAX = 12;

// 기다리다가도 '그만'을 누르면 바로 깨어나도록 짧게 나눠 잡니다.
const sleepUnless = async (ms, stopped) => {
  for (let waited = 0; waited < ms && !stopped(); waited += 250) {
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
};

export default function QuestionPanel({
  session, index, question, initialCard, initialAnswerText, initialFollowupText, studyTerms, call, loading, onNext,
}) {
  // 쓴 답 임시 보관 키 (설계서 §23-3). 오류 화면 뒤 '이어 하기'로 돌아오면 여기서 다시 채웁니다.
  const answerKey = draftKey(session.session_id, index, 'answer');
  const followupKey = draftKey(session.session_id, index, 'followup');
  // 이어 하기 카드면 서버에 저장된 답 원문, 아니면 임시 보관해 둔 초안으로 시작합니다.
  const [text, setText] = useState(() => initialAnswerText || drafts.get(answerKey));
  const [card, setCard] = useState(initialCard || null);
  const [waiting, setWaiting] = useState(false); // 채점 요청을 보내고 결과를 기다리는 중
  const [recovering, setRecovering] = useState(null); // { attempt, max }: 끊긴 뒤 다시 확인 중
  const [notice, setNotice] = useState('');
  const [heldCard, setHeldCard] = useState(null); // 용어를 읽는 중에 도착한 결과 ('보기'를 누르면 보여 줌)
  const readingRef = useRef(false);
  const stopRef = useRef(false);
  const aliveRef = useRef(true);
  const doneRef = useRef(() => true); // 마지막 채점 요청의 '저장됐다' 판단 (다시 확인 버튼이 씀)
  const [followupText, setFollowupText] = useState(() => initialFollowupText || drafts.get(followupKey));
  const [activeTerm, setActiveTerm] = useState(null); // 펼쳐 둔 용어 설명
  const [opened, setOpened] = useState([]); // 답하기 전에 열어 본 용어 id (답변과 함께 서버에 보냄)
  const isLast = index + 1 >= session.total;
  const trimmed = text.trim().length;

  // 문항을 떠나면 다시 확인을 멈춥니다. 개발 모드(StrictMode)는 효과를 '붙였다 떼고 다시 붙이므로'
  // 다시 붙을 때 참으로 되돌려야 합니다(안 그러면 처음부터 떠난 것으로 보여 다시 확인을 아예 안 함).
  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  // 결과 도착: 사용자가 기다리는 동안 용어 설명을 펼쳐 읽고 있었으면 바로 바꾸지 않고 '보기' 버튼을 띄웁니다.
  const arrive = (result) => {
    // 서버에 저장된 답의 초안은 더 필요 없습니다 (점수 카드가 왔다 = 첫 답변 저장, followup_answered = 꼬리질문 답 저장).
    drafts.remove(answerKey);
    if (result.followup_answered) drafts.remove(followupKey);
    setWaiting(false);
    setRecovering(null);
    if (readingRef.current) setHeldCard(result);
    else setCard(result);
    setActiveTerm(null);
  };

  // 연결이 끊긴 뒤: 서버가 채점을 끝내고 저장했는지 resume으로 확인합니다. done(card)이 참이면 저장된 것.
  const recover = async (done = doneRef.current) => {
    stopRef.current = false;
    setNotice('');
    setWaiting(true);
    for (let attempt = 1; attempt <= RECOVER_MAX; attempt += 1) {
      if (!aliveRef.current || stopRef.current) break;
      setRecovering({ attempt, max: RECOVER_MAX });
      const res = await call({ action: 'resume', session_id: session.session_id }, { background: true });
      if (res?.state === 'card' && res.index === index && done(res.card)) {
        arrive(res.card);
        return;
      }
      if (attempt < RECOVER_MAX) await sleepUnless(RECOVER_INTERVAL_MS, () => stopRef.current || !aliveRef.current);
    }
    if (!aliveRef.current) return;
    // 저장되지 않았으면 하루 답변 수도 줄지 않았습니다. 쓴 답은 입력칸에 그대로 남아 있습니다.
    // 확인을 멈췄거나 서버가 아주 늦게 저장한 경우, 다시 제출하면 '이미 답한 문항'이 나올 수 있어 다시 확인 버튼을 함께 둡니다.
    setWaiting(false);
    setRecovering(null);
    setNotice(
      stopRef.current
        ? '확인을 멈췄어요. 쓴 답은 그대로 두었으니 다시 제출해 주세요.'
        : '채점 결과가 저장되지 않았어요. 쓴 답은 그대로 두었으니 다시 제출해 주세요.',
    );
  };

  // 채점 요청 공통: 기다리는 화면을 띄우고, 끊기면 recover로 넘깁니다.
  const grade = async (body, done) => {
    setNotice('');
    setHeldCard(null);
    readingRef.current = false;
    setWaiting(true);
    doneRef.current = done;
    const result = await call(body, { recover: true });
    if (result === DROPPED) {
      await recover(done);
      return;
    }
    if (result) arrive(result);
    else setWaiting(false); // 4xx·5xx: 문구나 오류 화면은 call이 처리
  };

  const submit = async (e) => {
    e.preventDefault();
    await grade(
      { action: 'answer', session_id: session.session_id, index, text, opened_terms: opened },
      () => true,
    );
  };

  // 같은 용어를 다시 누르면 접습니다. 답하기 전에 연 용어만 '용어 도움' 기록 대상입니다.
  const pickTerm = (term) => {
    setActiveTerm((cur) => (cur?.id === term.id ? null : term));
    if (!card && !opened.includes(term.id)) setOpened([...opened, term.id]);
  };

  const submitFollowup = async (e) => {
    e.preventDefault();
    await grade(
      { action: 'followup', session_id: session.session_id, index, text: followupText },
      (saved) => saved.followup_answered,
    );
  };

  // 건너뛰기도 서버에 알립니다. 서버가 '꼬리질문을 마쳤다'고 기록해야 모범 답안 요지를 내려 주기 때문입니다.
  const skipFollowup = async () => {
    const result = await call({ action: 'skip', session_id: session.session_id, index });
    if (result) {
      drafts.remove(followupKey);
      setCard(result);
    }
  };

  const showFollowupForm = card?.followup && !card.followup_answered && !card.followup_skipped;
  const busy = loading || waiting || Boolean(heldCard);
  const showHeld = () => {
    setCard(heldCard);
    setHeldCard(null);
    readingRef.current = false;
  };
  // 결과가 먼저 와도(heldCard) 대기 화면을 같은 자리에 그대로 둡니다. 읽던 용어 카드가 사라지거나
  // 화면이 위로 튀지 않게, 지난 시간 줄만 '보기' 버튼으로 바뀝니다.
  const waitingPanel = (waiting || heldCard) && (
    <WaitingPanel
      studyTerms={studyTerms}
      recovering={recovering}
      onShowResult={heldCard ? showHeld : null}
      onStop={() => {
        stopRef.current = true;
      }}
      onRead={() => {
        readingRef.current = true;
      }}
    />
  );
  // 답하기 전에는 서버가 거른 용어만, 채점 뒤에는 질문이 묻는 개념까지 포함한 전체 목록이 옵니다.
  const terms = card ? card.question.terms : question.terms || [];

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between text-sm text-slate-500">
        <span data-testid="interview-coach-progress">
          {session.retry_of ? (
            // 다시 풀기(설계서 §24): 문항이 1개라 번호 대신 지난번 점수를 보여 줍니다. 답 원문은 채점 뒤에만.
            <span data-testid="interview-coach-retry-badge">
              {session.track_label} · 다시 풀기 · 지난번 {session.retry_of.prev_score}점 ({session.retry_of.prev_date})
            </span>
          ) : (
            <>
              {session.track_label} · 문항 {index + 1} / {session.total}
            </>
          )}
        </span>
        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs">{question.topic}</span>
      </div>
      {/* 코드 점검에서 고치지 않은 지적과 이어진 질문 (설계서 §27). 문구는 서버가 채점 단어 흘림을 검사해 만듭니다. */}
      {question.review_link && (
        <p
          data-testid="interview-coach-review-link"
          className="w-fit rounded-md bg-amber-50 px-2 py-1 text-xs text-amber-800"
        >
          {question.review_link}
        </p>
      )}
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
            onChange={(e) => {
              setText(e.target.value);
              drafts.set(answerKey, e.target.value);
            }}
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
              disabled={busy || trimmed < ANSWER_MIN}
              className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
            >
              {heldCard ? '채점 완료' : busy ? '채점 중...' : '답변 제출'}
            </button>
          </div>
        </form>
      )}
      {!card && waitingPanel}
      {notice && (
        <div data-testid="interview-coach-notice" className="space-y-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
          <p>{notice}</p>
          <p className="text-xs">
            다시 제출했는데 &apos;이미 답한 문항&apos;이라고 나오면 채점이 늦게 저장된 것이에요.{' '}
            <button
              type="button"
              data-testid="interview-coach-recheck-saved"
              onClick={() => recover()}
              className="underline"
            >
              저장된 결과 다시 확인
            </button>
          </p>
        </div>
      )}

      {card && (
        <ScoreCard card={card} answerText={text} followupText={card.followup_answered ? followupText : ''} />
      )}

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
            onChange={(e) => {
              setFollowupText(e.target.value);
              drafts.set(followupKey, e.target.value);
            }}
            maxLength={FOLLOWUP_MAX}
            rows={3}
            className="w-full rounded-lg border border-amber-300 bg-white p-3 text-sm"
            placeholder="10자 이상 답해 주세요. 이 포인트만 다시 채점합니다."
          />
          <div className="flex gap-2">
            <button
              type="submit"
              data-testid="interview-coach-followup-submit"
              disabled={busy || followupText.trim().length < FOLLOWUP_MIN}
              className="rounded-lg bg-amber-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
            >
              꼬리질문 답하기
            </button>
            <button
              type="button"
              data-testid="interview-coach-followup-skip"
              onClick={skipFollowup}
              disabled={busy}
              className="rounded-lg px-4 py-2 text-sm text-amber-800 hover:bg-amber-100"
            >
              건너뛰기
            </button>
          </div>
          {waitingPanel}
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
          disabled={busy}
          className="rounded-lg bg-emerald-600 px-5 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {isLast ? '결과 보기' : '다음 질문'}
        </button>
      )}
    </div>
  );
}
