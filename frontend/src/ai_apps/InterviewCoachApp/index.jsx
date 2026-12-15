import { useState } from 'react';
import apiClient from '../../api/client';
import { ServiceBadgeIcon } from '../../components/ServiceIconCard';
import { drafts } from './drafts';
import { DROPPED } from './dropped';
import QuestionPanel from './QuestionPanel';
import ReportPanel from './ReportPanel';
import ReviewPanel from './ReviewPanel';
import SummaryPanel from './SummaryPanel';

// 기술 면접 모의 코치 전용 UI. 이 폴더 밖의 다른 AI 앱, pages/, context/ 는 참조하지 않습니다.
// 화면 흐름: 트랙 선택(setup) → 문항 풀이(question) → 세션 요약(summary). '내 기록' 탭은 누를 때만 불러옵니다.
// '코드 점검' 탭(설계서 §13)은 점수 없이 내 코드를 함께 살펴보는 학습용 화면입니다.
// 진행 중인 연습 id (설계서 §22-4). 화면에 들어올 때 API를 부르지 않는 팀 규칙 때문에, 새로고침 뒤에는 이 값으로
// '이어 하기' 버튼만 보여 주고 누를 때 resume을 부릅니다. sessionStorage라 탭을 닫으면 지워지고 다른 탭과 섞이지 않습니다.
const STORED_SESSION = 'interview-coach:session';
const storage = {
  get: () => {
    try {
      return window.sessionStorage.getItem(STORED_SESSION);
    } catch {
      return null; // 저장소를 막아 둔 브라우저: 이어 하기만 못 쓰고 나머지는 그대로 동작
    }
  },
  set: (id) => {
    try {
      window.sessionStorage.setItem(STORED_SESSION, id);
    } catch {
      /* 위와 같음 */
    }
  },
  clear: () => {
    try {
      window.sessionStorage.removeItem(STORED_SESSION);
    } catch {
      /* 위와 같음 */
    }
  },
};

const TRACKS = [
  ['ai', 'AI 서비스 개발', 'LLM 호출 설계, 환각·비용·보안 대응'],
  ['backend', '백엔드', 'DB·트랜잭션, HTTP, 인증, 성능'],
  ['frontend', '프론트엔드', 'React, 브라우저 동작, 웹 보안'],
];

export default function InterviewCoachApp({ service }) {
  const [tab, setTab] = useState('practice');
  const [phase, setPhase] = useState('setup');
  const [track, setTrack] = useState('ai');
  const [count, setCount] = useState(3);
  const [session, setSession] = useState(null); // { session_id, total, track_label }
  const [question, setQuestion] = useState(null); // { index, question }
  const [summary, setSummary] = useState(null);
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  // 오늘 남은 답변 수. 시작·채점 응답에 함께 오며, 한도에 갑자기 막히지 않게 미리 보여 줍니다 (설계서 §14).
  const [answersLeft, setAnswersLeft] = useState(null);
  const [fatalError, setFatalError] = useState(null);
  const [storedSession, setStoredSession] = useState(() => storage.get());

  if (fatalError) {
    throw fatalError; // ServiceErrorBoundary가 이 앱 안에서만 격리 처리
  }

  // 모든 요청이 지나는 한 곳. 서버 오류(5xx)·연결 실패는 오류 화면으로 넘기고,
  // 4xx(입력 오류, 순서 위반 등)는 이 화면에 문구로 보여 줍니다.
  // background: 코드 점검의 AI 의견처럼 화면 뒤에서 오래 기다리는 요청. 버튼을 잠그지 않고(loading 그대로),
  // 응답 없이 연결이 끊기면(오래 걸려 중간에서 끊긴 경우 등) 오류 화면 대신 null을 돌려 그 자리만 안내합니다.
  // recover: 답변·꼬리질문 채점. 끊기면 DROPPED를 돌려 화면이 저장된 결과를 다시 확인합니다 (설계서 §22-4).
  //          서버가 응답한 오류(5xx)는 지금처럼 오류 화면입니다. 끊김만 복구 대상입니다.
  // 끊김에는 '앞단 서버가 끊은 경우'도 넣습니다 (설계서 §23-2). 배포 때 앞에 둔 서버(nginx 등)는 1~2분 걸리는
  // 채점을 60초쯤에서 끊고 502·503·504를 돌려주는데, 우리 서비스는 끝까지 채점해 저장합니다.
  // 우리 서비스가 직접 낸 502에는 항상 오류 문구(detail)가 있고, 앞단 서버의 응답에는 없습니다(HTML이나 빈 본문).
  const call = async (body, { background = false, recover = false } = {}) => {
    if (!background) setLoading(true);
    setError('');
    try {
      const res = await apiClient.post(`/api/ai-apps/${service.slug}/run`, body);
      const result = res.data?.result ?? null;
      if (typeof result?.answers_left_today === 'number') setAnswersLeft(result.answers_left_today);
      return result;
    } catch (err) {
      const status = err.response?.status;
      const gateway = [502, 503, 504].includes(status) && typeof err.response?.data?.detail !== 'string';
      const dropped = !status || gateway;
      if (dropped && recover) return DROPPED;
      if (dropped && background) return null;
      if (!status || status >= 500) {
        setFatalError(new Error(err.response?.data?.detail || '서비스 오류'));
        return null;
      }
      const detail = err.response?.data?.detail;
      setError(typeof detail === 'string' ? detail : '입력값을 확인해 주세요.');
      return null;
    } finally {
      if (!background) setLoading(false);
    }
  };

  const remember = (id) => {
    if (id) storage.set(id);
    else storage.clear();
    setStoredSession(id);
  };

  // body를 받는 이유: 일반 시작(트랙·문항 수)과 다시 풀기(question_id, 설계서 §24)가 같은 흐름을 탑니다.
  // 둘 다 진행 중이던 연습을 새 연습으로 바꾸고(§24-8 5번), 이어 하기 기억·초안 정리도 똑같이 합니다.
  const start = async (body = { track, count }) => {
    const result = await call({ action: 'start', ...body });
    if (!result) return;
    setTab('practice');
    setSession(result);
    setQuestion({ index: result.index, question: result.question });
    setSummary(null);
    setPhase('question');
    drafts.clearSession(storedSession); // 이어 하지 않고 새로 시작: 이전 연습의 초안은 버림
    remember(result.session_id);
  };

  const retry = (questionId) => start({ question_id: questionId });

  const finish = (result) => {
    setSummary(result);
    setPhase('summary');
    drafts.clearSession(storedSession);
    remember(null);
  };

  // 새로고침 뒤 '이어 하기': 저장된 상태(state)에 맞는 화면으로 돌아갑니다.
  const resumeSession = async () => {
    const result = await call({ action: 'resume', session_id: storedSession });
    if (!result) {
      drafts.clearSession(storedSession);
      remember(null); // 다른 계정이거나 없는 세션(404): 버튼을 지우고 처음 화면에 둡니다
      return;
    }
    setSession(result);
    if (result.state === 'finished') {
      finish(result.summary);
      return;
    }
    setQuestion(
      result.state === 'card'
        ? {
            index: result.index,
            question: result.card.question,
            card: result.card,
            // 서버에 저장된 내 답 원문 (설계서 §23-4): 이어 하기 카드의 '내 답변 보기'를 채웁니다.
            answerText: result.answer_text,
            followupAnswerText: result.followup_answer_text,
          }
        : { index: result.index, question: result.question },
    );
    setPhase('question');
  };

  const goNext = async () => {
    const result = await call({ action: 'next', session_id: session.session_id });
    if (!result) return;
    if (result.done) {
      finish(result.summary);
    } else {
      setQuestion({ index: result.index, question: result.question });
    }
  };

  const openReport = async () => {
    setTab('report');
    const result = await call({ action: 'report' });
    if (result) setReport(result);
  };

  // 코드 점검의 '이 개념 연습하기': 그 트랙을 골라 둔 시작 화면으로 보냅니다. 풀던 연습이 있으면 끊지 않습니다.
  const practiceTrack = (nextTrack) => {
    setTab('practice');
    if (phase !== 'question') {
      setTrack(nextTrack);
      setPhase('setup');
    }
  };

  const restart = () => {
    drafts.clearSession(storedSession);
    remember(null);
    setPhase('setup');
    setSession(null);
    setQuestion(null);
    setSummary(null);
    setTab('practice');
  };

  return (
    <div className="rounded-2xl bg-white border border-slate-200 shadow-sm p-4 sm:p-8">
      <div className="flex items-start gap-3 sm:gap-4 mb-6">
        <ServiceBadgeIcon iconKey={service.icon_key} badgeColor={service.badge_color} />
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">{service.name}</h1>
          <p className="text-sm text-slate-500 mt-1">{service.description}</p>
        </div>
      </div>

      <div className="mb-6 flex gap-1 border-b border-slate-200">
        {[
          ['practice', '연습하기', () => setTab('practice')],
          ['review', '코드 점검', () => setTab('review')],
          ['report', '내 기록', openReport],
        ].map(([key, name, onClick]) => (
          <button
            key={key}
            type="button"
            data-testid={`interview-coach-tab-${key}`}
            onClick={onClick}
            className={`-mb-px whitespace-nowrap border-b-2 px-3 sm:px-4 py-2 text-sm font-medium ${
              tab === key
                ? 'border-emerald-600 text-emerald-700'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            {name}
          </button>
        ))}
      </div>

      {error && (
        <p data-testid="interview-coach-error" className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">
          {error}
        </p>
      )}

      {tab === 'report' && <ReportPanel report={report} loading={loading} onRetry={retry} />}

      {/* 탭을 옮겨도 붙여 넣은 코드와 결과가 사라지지 않게, 숨기기만 하고 화면에서 빼지 않습니다. */}
      <div className={tab === 'review' ? '' : 'hidden'}>
        <ReviewPanel call={call} loading={loading} onPractice={practiceTrack} />
      </div>

      {tab === 'practice' && phase === 'setup' && (
        <div className="space-y-5" data-testid="interview-coach-setup">
          <div>
            <p className="mb-2 text-sm font-semibold text-slate-700">직무 트랙</p>
            <div className="grid gap-3 sm:grid-cols-3">
              {TRACKS.map(([key, label, hint]) => (
                <button
                  key={key}
                  type="button"
                  data-testid={`interview-coach-track-${key}`}
                  onClick={() => setTrack(key)}
                  aria-pressed={track === key}
                  className={`rounded-xl border p-4 text-left ${
                    track === key ? 'border-emerald-500 bg-emerald-50' : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <p className="font-semibold text-slate-900">{label}</p>
                  <p className="mt-1 text-xs text-slate-500">{hint}</p>
                </button>
              ))}
            </div>
          </div>
          <label className="flex items-center gap-3 text-sm text-slate-700">
            문항 수
            <select
              data-testid="interview-coach-count"
              value={count}
              onChange={(e) => setCount(Number(e.target.value))}
              className="rounded-lg border border-slate-300 px-2 py-1"
            >
              {[3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n}문항
                </option>
              ))}
            </select>
          </label>
          <p className="text-xs text-slate-500">
            답변은 질문마다 정해 둔 채점표로 평가합니다. 같은 답이면 같은 점수가 나오고, 자주 놓친 주제는 다음 연습에서 먼저 나옵니다.
          </p>
          {storedSession && (
            <div className="flex flex-wrap items-center gap-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">
              <span>풀던 연습이 있어요.</span>
              <button
                type="button"
                data-testid="interview-coach-resume"
                onClick={resumeSession}
                disabled={loading}
                className="rounded-lg bg-emerald-600 px-3 py-1 text-xs font-medium text-white disabled:opacity-50"
              >
                진행 중인 연습 이어 하기
              </button>
            </div>
          )}
          <button
            type="button"
            data-testid="interview-coach-start"
            onClick={() => start()}
            disabled={loading}
            className="rounded-lg bg-slate-900 px-5 py-2 text-sm font-medium text-white disabled:opacity-50"
          >
            {loading ? '준비 중...' : '연습 시작'}
          </button>
        </div>
      )}

      {tab === 'practice' && phase === 'question' && answersLeft !== null && (
        <p data-testid="interview-coach-answers-left" className="text-right text-xs text-slate-500">
          오늘 남은 답변 {answersLeft}개
        </p>
      )}

      {tab === 'practice' && phase === 'question' && session && question && (
        <QuestionPanel
          // 문항이 바뀌면 입력·결과 상태를 새로 시작하도록 key를 문항 번호로 둡니다.
          key={`${session.session_id}-${question.index}`}
          session={session}
          index={question.index}
          question={question.question}
          initialCard={question.card}
          initialAnswerText={question.answerText}
          initialFollowupText={question.followupAnswerText}
          studyTerms={session.study_terms}
          call={call}
          loading={loading}
          onNext={goNext}
        />
      )}

      {tab === 'practice' && phase === 'summary' && summary && (
        <SummaryPanel
          summary={summary}
          trackLabel={session?.track_label}
          onRestart={restart}
          onReport={openReport}
          onRetry={retry}
          loading={loading}
        />
      )}
    </div>
  );
}
