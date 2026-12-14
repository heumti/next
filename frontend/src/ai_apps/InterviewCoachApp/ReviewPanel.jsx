import { useRef, useState } from 'react';
import CodeView from './CodeView';
import OutlinePanel from './OutlinePanel';
import TermText from './TermText';
import { StudyTermCard } from './WaitingPanel';

// 코드 점검 탭 (설계서 §13·§16·§17). 점수 없이 학습을 돕는 화면입니다.
// 흐름: 코드 붙여 넣기(input) → [review: 규칙 검사·코드 지도, 1초 안]
//       → AI가 볼 범위 고르기(pick, 큰 코드만) → 먼저 짚어 보기(self) → 결과(result) + [review_ai: AI 의견, 뒤이어]
// 확정 지적·'같은 곳' 판정·하루 제한은 서버 코드가 정하고, 이 화면은 보여 주기만 합니다.
// 규칙 검사 결과는 1단계에서 이미 받았지만 짚어 보기가 끝날 때까지 펼쳐 보이지 않습니다(답을 미리 보면 짚어 보기 의미가 없어서).

// 전문 상한. 규칙 검사는 큰 코드도 빠르고, AI는 고른 범위만 봅니다 (서버 schema와 같은 값).
const MAX_LINES = 1000;
const MAX_CHARS = 40000;
const MAX_NOTES = 3;

// 막막할 때 누르는 관점 칩. 결함 이름(SQL 인젝션 등)은 쓰지 않고 '생각할 질문'만 줍니다 (정답을 흘리지 않게).
const LENSES = [
  ['security', '보안', '사용자가 입력한 값이 그대로 어디에 쓰이나요? 코드에 남에게 보이면 안 되는 값이 있나요?'],
  ['errors', '오류 처리', '입력이 비어 있거나, 외부 서버가 응답하지 않으면 어떻게 되나요?'],
  ['performance', '성능', '같은 일을 반복해서 하는 곳이 있나요? 데이터가 1,000배 많아지면요?'],
  ['readability', '읽기 쉬움', '처음 보는 사람이 이름만 보고 무슨 일을 하는지 알 수 있나요?'],
];

const SEVERITY_CLS = {
  must: 'bg-rose-100 text-rose-700',
  should: 'bg-amber-100 text-amber-700',
  note: 'bg-slate-100 text-slate-600',
};

const VERDICT_TEXT = {
  reason_ok: '이유도 맞아요',
  reason_differs: '위치는 맞는데 이유는 달라요',
  valid: '타당해요',
  fine: '이 부분은 괜찮아요',
};

function splitLines(code) {
  // 서버와 같은 방식으로 셉니다: 끝의 빈 줄은 세지 않음
  return code.replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n');
}

function spansText(spans) {
  return spans.map(([s, e]) => (s === e ? `${s}` : `${s}~${e}`)).join(', ') + '줄';
}

// '리뷰 복사' 버튼: 서버를 거치지 않고 브라우저에서 바로 마크다운으로 만듭니다 (서버는 원문을 저장하지 않음).
function toMarkdown(result) {
  const lines = ['# 코드 점검 결과', ''];
  result.findings.forEach((f) => {
    lines.push(`## [${f.severity_label}] ${f.title} (${spansText(f.spans)})`, f.impact, '', `- 방향: ${f.direction}`, '```', f.example, '```', '');
  });
  result.ai_opinions.forEach((o) => {
    lines.push(`## [AI 의견·${o.severity_label}] ${o.title} (${spansText([o.span])})`, o.impact, '', `- 방향: ${o.direction}`);
    if (o.example) lines.push('```', o.example, '```');
    lines.push('');
  });
  return lines.join('\n');
}

function ItemCard({ item, kind, onPractice }) {
  const [step, setStep] = useState(0); // 0: 문제·영향만, 1: 방향까지, 2: 예시까지 (단계별 공개)
  const [term, setTerm] = useState(null);
  const id = kind === 'finding' ? item.rule_id : `${item.category}-${item.span[0]}`;
  const spans = kind === 'finding' ? item.spans : [item.span];
  return (
    <li data-testid={`interview-coach-review-${kind}-${id}`} className="space-y-2 rounded-xl border border-slate-200 p-4">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className={`rounded-full px-2 py-0.5 font-medium ${SEVERITY_CLS[item.severity]}`}>{item.severity_label}</span>
        {kind === 'opinion' && (
          <span className="rounded-full bg-sky-100 px-2 py-0.5 text-sky-700">AI 의견 · 틀릴 수 있음</span>
        )}
        <span className="text-slate-500">
          {spansText(spans)}
          {kind === 'finding' && item.count > 1 && ` · 같은 문제가 ${item.count}곳에 있어요`}
        </span>
      </div>
      <p className="font-semibold text-slate-900">
        <TermText text={item.title} terms={item.terms} activeId={term?.id} onPick={(t) => setTerm(term?.id === t.id ? null : t)} />
      </p>
      <p className="text-sm text-slate-700">
        <TermText text={item.impact} terms={item.terms} activeId={term?.id} onPick={(t) => setTerm(term?.id === t.id ? null : t)} />
      </p>
      {item.tailored && <p className="text-sm text-slate-500">{item.tailored}</p>}
      {term && (
        <p data-testid="interview-coach-review-term-detail" className="rounded-lg bg-slate-50 p-2 text-xs text-slate-600">
          <strong>{term.word}</strong>: {term.short}
        </p>
      )}
      {step >= 1 && (
        <p data-testid="interview-coach-review-direction" className="text-sm text-slate-800">
          <span className="font-medium">고치는 방향 · </span>
          <TermText text={item.direction} terms={item.terms} activeId={term?.id} onPick={(t) => setTerm(term?.id === t.id ? null : t)} />
        </p>
      )}
      {step >= 2 && item.example && (
        <pre data-testid="interview-coach-review-example" className="overflow-x-auto rounded-lg bg-slate-900 p-3 text-xs text-slate-100">
          {item.example}
        </pre>
      )}
      <div className="flex flex-wrap gap-2 text-xs">
        {step < 2 && (
          <button
            type="button"
            data-testid="interview-coach-review-hint"
            onClick={() => setStep(step + 1)}
            className="rounded-lg border border-slate-300 px-3 py-1 text-slate-700 hover:bg-slate-50"
          >
            {step === 0 ? '방향 보기' : '예시 보기'}
          </button>
        )}
        {item.linked_question && (
          <button
            type="button"
            data-testid="interview-coach-review-practice"
            onClick={() => onPractice(item.linked_question.track)}
            title={item.linked_question.question}
            className="rounded-lg border border-emerald-300 px-3 py-1 text-emerald-700 hover:bg-emerald-50"
          >
            이 개념 면접 질문으로 연습하기
          </button>
        )}
      </div>
    </li>
  );
}

// 입력 화면의 '보는 것 / 보지 않는 것' 안내 (설계서 §15-A).
// 화면에 들어올 때 API를 부르지 않는 팀 규칙 때문에 서버 규칙 목록 대신 묶음 설명을 고정 문구로 둡니다.
// 실제로 확인한 항목 목록은 결과 화면에서 서버가 준 checks로 보여 줍니다.
function ScopeGuide() {
  return (
    <details data-testid="interview-coach-review-scope" className="rounded-lg border border-slate-200 p-3 text-sm">
      <summary className="cursor-pointer text-slate-700">이 점검이 보는 것 / 보지 않는 것</summary>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div>
          <p className="mb-1 font-medium text-emerald-700">보는 것</p>
          <ul className="list-disc space-y-1 pl-5 text-slate-600">
            <li>자동 검사: 입력이 코드로 실행될 위험, 비밀 값 노출, 오류 처리, 외부 호출 시간 제한, 자주 하는 버그 패턴</li>
            <li>AI 의견: 그 밖에 고치면 좋을 점을 확실한 것만 2~3개 (200줄이 넘는 코드는 고른 부분만)</li>
          </ul>
        </div>
        <div>
          <p className="mb-1 font-medium text-slate-700">보지 않는 것</p>
          <ul className="list-disc space-y-1 pl-5 text-slate-600">
            <li>코드를 실제로 실행한 결과 (논리 오류, 경계값)</li>
            <li>붙여 넣지 않은 다른 파일과 import 맥락</li>
            <li>전체 설계·아키텍처 평가</li>
            <li>코드 스타일 취향</li>
          </ul>
        </div>
      </div>
    </details>
  );
}

// 결과 화면의 자동 검사 범위 요약 (설계서 §15-B). '0개 발견'을 '6가지를 확인했고 걸린 게 없다'로 읽히게 합니다.
function CheckSummary({ checks }) {
  if (!checks?.length) return null;
  const passed = checks.filter((c) => c.found === 0);
  return (
    <details data-testid="interview-coach-review-checks" className="mt-3 text-sm">
      <summary className="cursor-pointer text-slate-500">
        자동 검사 {checks.length}개 항목 확인 · 문제 {checks.length - passed.length}개 · 통과 {passed.length}개
      </summary>
      <ul className="mt-2 space-y-1 pl-1">
        {checks.map((c) => (
          <li
            key={c.rule_id}
            data-testid={`interview-coach-review-check-${c.rule_id}`}
            className={c.found ? 'text-rose-700' : 'text-slate-600'}
          >
            {c.found ? `! ${c.label} — ${c.found}곳` : `✓ ${c.label} — 발견 안 됨`}
          </li>
        ))}
      </ul>
    </details>
  );
}

function Comparison({ result, titleOf }) {
  const matched = result.self_review.filter((s) => s.status === 'matched');
  const observed = result.self_review.filter((s) => s.status === 'observation');
  const findingById = Object.fromEntries(result.findings.map((f) => [f.rule_id, f]));
  const box = 'rounded-xl border border-slate-200 p-3 text-sm';
  return (
    <div data-testid="interview-coach-review-compare" className="grid gap-3 md:grid-cols-3">
      <section className={box}>
        <p className="mb-2 font-semibold text-emerald-700">✅ 함께 찾음 {matched.length}</p>
        <ul data-testid="interview-coach-review-matched" className="space-y-2">
          {matched.map((s) => (
            <li key={s.line}>
              <p className="text-slate-800">{s.line}줄 · {titleOf(s.rule_id)}</p>
              <p className="text-xs text-slate-500">내 메모: {s.note}</p>
              {s.verdict && <p className="text-xs text-sky-700">AI 의견: {VERDICT_TEXT[s.verdict]} {s.opinion}</p>}
            </li>
          ))}
        </ul>
      </section>
      <section className={box}>
        <p className="mb-2 font-semibold text-rose-700">🔍 놓친 곳 {result.missed.length}</p>
        <ul data-testid="interview-coach-review-missed" className="space-y-2">
          {result.missed.map((id) => (
            <li key={id} className="text-slate-800">
              {spansText(findingById[id].spans)} · {findingById[id].title}
            </li>
          ))}
        </ul>
      </section>
      <section className={box}>
        <p className="mb-2 font-semibold text-sky-700">💬 내 관찰 {observed.length}</p>
        <ul data-testid="interview-coach-review-observed" className="space-y-2">
          {observed.map((s) => (
            <li key={s.line}>
              <p className="text-slate-800">{s.line}줄 · {s.note}</p>
              {s.verdict ? (
                <p className="text-xs text-sky-700">AI 의견(틀릴 수 있음): {VERDICT_TEXT[s.verdict]} {s.opinion}</p>
              ) : (
                <p className="text-xs text-slate-400">AI 의견 없음</p>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function RecheckView({ recheck }) {
  if (recheck.syntax_error) {
    return (
      <p data-testid="interview-coach-review-recheck-syntax" className="text-sm text-rose-700">
        {recheck.syntax_error.line}번째 줄 근처에 문법 오류가 있어 확인하지 못했어요. ({recheck.syntax_error.message})
      </p>
    );
  }
  return (
    <ul data-testid="interview-coach-review-recheck-result" className="space-y-1 text-sm">
      {recheck.resolved.map((r) => (
        <li key={r.rule_id} data-testid={`interview-coach-review-resolved-${r.rule_id}`} className="text-emerald-700">
          ✅ 해결: {r.title} ({r.before}곳 → 0곳)
        </li>
      ))}
      {recheck.remaining.map((r) => (
        <li key={r.rule_id} data-testid={`interview-coach-review-remaining-${r.rule_id}`} className="text-amber-700">
          ⏳ {r.after < r.before ? '일부 남음' : '남음'}: {r.title} ({r.before}곳 → {r.after}곳, {spansText(r.spans)})
        </li>
      ))}
      {recheck.new.map((f) => (
        <li key={f.rule_id} data-testid={`interview-coach-review-new-${f.rule_id}`} className="text-rose-700">
          ⚠️ 새로 생김: {f.title} ({spansText(f.spans)})
        </li>
      ))}
      {recheck.resolved.length + recheck.remaining.length + recheck.new.length === 0 && (
        <li className="text-slate-500">자동 검사로 확인한 항목이 없어요.</li>
      )}
    </ul>
  );
}

// 확정 지적들의 용어를 중복 없이 모읍니다.
function findingTerms(findings = []) {
  const seen = new Set();
  return findings
    .flatMap((f) => f.terms || [])
    .filter((t) => !seen.has(t.id) && seen.add(t.id));
}

export default function ReviewPanel({ call, loading, onPractice }) {
  const [stage, setStage] = useState('input');
  const [language, setLanguage] = useState('python');
  const [code, setCode] = useState('');
  const [notes, setNotes] = useState([]); // [{ line, note }]
  const [lens, setLens] = useState(null);
  const [result, setResult] = useState(null);
  const [range, setRange] = useState([1, 1]); // AI가 볼 줄 범위 [시작, 끝]
  const [edited, setEdited] = useState('');
  const [recheck, setRecheck] = useState(null);
  const [rechecksLeft, setRechecksLeft] = useState(0);
  const [copied, setCopied] = useState(false);
  // AI 의견 상태: idle(안 부름) · pending(기다리는 중) · done · failed(실패) · limited(오늘 횟수 소진)
  const [aiState, setAiState] = useState('idle');
  // 지금 기다리는 점검 id. 기다리는 동안 새로 점검하면 늦게 온 예전 응답이 새 결과를 덮지 않게 비교합니다.
  const pendingRef = useRef(null);

  const lines = splitLines(code);
  const tooLong = lines.length > MAX_LINES || code.length > MAX_CHARS;
  const editedLines = splitLines(edited);
  const editedTooLong = editedLines.length > MAX_LINES || edited.length > MAX_CHARS;

  const pickLine = (n) => {
    if (notes.some((x) => x.line === n)) {
      setNotes(notes.filter((x) => x.line !== n));
    } else if (notes.length < MAX_NOTES) {
      setNotes([...notes, { line: n, note: '' }].sort((a, b) => a.line - b.line));
    }
  };

  // 1단계: 전문을 규칙 검사·코드 지도로 봅니다(AI 없음, 하루 횟수 차감 없음). 큰 코드면 범위 고르기로, 아니면 짚어 보기로.
  const startReview = async (source) => {
    pendingRef.current = null;
    setAiState('idle');
    setNotes([]);
    const res = await call({ action: 'review', language, code: source });
    if (!res) return;
    setResult(res);
    setEdited(source);
    setRecheck(null);
    setRechecksLeft(res.rechecks_left);
    setCopied(false);
    if (res.syntax_error) {
      setStage('result');
      return;
    }
    setRange(res.suggested_range);
    setStage(res.needs_range ? 'pick' : 'self');
  };

  const submit = (withNotes) => {
    const selfNotes = withNotes ? notes.filter((x) => x.note.trim()).map((x) => ({ line: x.line, note: x.note.trim() })) : [];
    if (!withNotes) setNotes([]); // 건너뛰면 고른 줄 표시도 지움
    setStage('result');
    loadOpinions(result.review_id, selfNotes);
  };

  // 2단계: 고른 범위의 AI 의견과 짚어 보기 판정. 서버는 코드 원문을 저장하지 않으므로 같은 코드를 다시 보냅니다
  // (서버가 1단계 기록과 대조). 한도에 걸렸어도 부릅니다: 짚어 보기 판정은 AI 없이 코드가 하므로 받을 수 있습니다.
  const loadOpinions = async (reviewId, selfNotes) => {
    pendingRef.current = reviewId;
    setAiState(result.ai_pending ? 'pending' : 'limited');
    const ai = await call(
      { action: 'review_ai', review_id: reviewId, language, code, range, self_notes: selfNotes },
      { background: true },
    );
    if (pendingRef.current !== reviewId) return; // 그사이 새 점검을 시작함
    pendingRef.current = null;
    if (!ai) {
      setAiState('failed');
      return;
    }
    setResult((prev) => ({
      ...prev,
      ai_available: ai.ai_available,
      remaining_today: ai.remaining_today,
      limited: ai.limited ?? prev.limited,
      self_review_used: ai.self_review_used,
      self_review: ai.self_review,
      missed: ai.missed,
      ...(ai.ai_available ? { findings: ai.findings, ai_opinions: ai.ai_opinions } : {}),
    }));
    setAiState(ai.ai_available ? 'done' : ai.limited ? 'limited' : 'failed');
  };

  const doRecheck = async () => {
    const res = await call({ action: 'recheck', review_id: result.review_id, code: edited });
    if (!res) return;
    setRecheck(res);
    setRechecksLeft(res.rechecks_left);
  };

  // '새로 리뷰받기': 고친 코드로 처음부터 (AI를 다시 부르므로 하루 제한에서 1회 차감)
  const reviewAgain = () => {
    setCode(edited);
    startReview(edited);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(toMarkdown(result));
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  // ---------- 1. 코드 붙여 넣기 ----------
  if (stage === 'input') {
    return (
      <div data-testid="interview-coach-review" className="space-y-4">
        <p className="text-sm text-slate-600">
          면접 준비를 돕는 <strong>학습용 점검</strong>이에요. 점수는 매기지 않아요. 입력한 코드는 외부 AI 서비스로 전송되며,
          원문은 저장되지 않아요.
        </p>
        <ScopeGuide />
        <div className="flex gap-2">
          {[
            ['python', 'Python'],
            ['javascript', 'JavaScript · JSX'],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              data-testid={`interview-coach-review-lang-${key}`}
              onClick={() => setLanguage(key)}
              aria-pressed={language === key}
              className={`rounded-lg border px-3 py-1.5 text-sm ${
                language === key ? 'border-emerald-500 bg-emerald-50 text-emerald-800' : 'border-slate-300 text-slate-600'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <textarea
          data-testid="interview-coach-review-input"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          rows={14}
          spellCheck={false}
          placeholder="여기에 코드를 붙여 넣으세요"
          className="w-full rounded-xl border border-slate-300 p-3 font-mono text-xs"
        />
        <div className="flex items-center justify-between text-xs">
          <span className={tooLong ? 'text-rose-600' : 'text-slate-400'}>
            {code.trim() ? lines.length : 0} / {MAX_LINES}줄 · {code.length.toLocaleString()} / {MAX_CHARS.toLocaleString()}자
            {' '}· 200줄이 넘으면 AI가 볼 부분을 골라요
          </span>
          <button
            type="button"
            data-testid="interview-coach-review-next"
            disabled={loading || !code.trim() || tooLong}
            onClick={() => startReview(code)}
            className="shrink-0 whitespace-nowrap rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
          >
            {loading ? '자동 검사 중...' : '다음'}
          </button>
        </div>
      </div>
    );
  }

  // ---------- 2. AI가 볼 범위 고르기 (큰 코드만) ----------
  if (stage === 'pick') {
    return (
      <OutlinePanel
        lines={lines}
        outline={result.outline}
        exact={result.outline_exact}
        findingTotal={result.findings.reduce((sum, f) => sum + f.count, 0)}
        range={range}
        onChange={setRange}
        onNext={() => {
          setNotes([]);
          setStage('self');
        }}
        onBack={() => setStage('input')}
      />
    );
  }

  // ---------- 3. 먼저 짚어 보기 (고른 범위 안에서) ----------
  if (stage === 'self') {
    return (
      <div data-testid="interview-coach-review-self" className="space-y-4">
        <div>
          <p className="font-semibold text-slate-900">리뷰를 보기 전에, 걱정되는 곳을 먼저 짚어 보세요</p>
          <p className="text-sm text-slate-500">
            줄 번호를 눌러 최대 {MAX_NOTES}곳을 고르고 이유를 한 줄로 적어 보세요. 리뷰와 나란히 비교해 드려요.
            {result.needs_range && ` 고른 ${range[0]}~${range[1]}줄 안에서 짚어 주세요.`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {LENSES.map(([key, label, hint]) => (
            <button
              key={key}
              type="button"
              data-testid={`interview-coach-review-lens-${key}`}
              onClick={() => setLens(lens?.[0] === key ? null : [key, label, hint])}
              className={`rounded-full border px-3 py-1 text-xs ${
                lens?.[0] === key ? 'border-slate-700 bg-slate-800 text-white' : 'border-slate-300 text-slate-600'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {lens && (
          <p data-testid="interview-coach-review-lens-hint" className="rounded-lg bg-slate-50 p-2 text-sm text-slate-700">
            {lens[2]}
          </p>
        )}
        <CodeView
          lines={lines.slice(range[0] - 1, range[1])}
          start={range[0]}
          selectable
          selected={notes.map((x) => x.line)}
          onPick={pickLine}
        />
        {notes.length > 0 && (
          <ul className="space-y-2">
            {notes.map((x) => (
              <li key={x.line} className="flex items-center gap-2">
                <span className="w-12 shrink-0 text-sm font-medium text-amber-700">{x.line}줄</span>
                <input
                  data-testid={`interview-coach-review-note-${x.line}`}
                  value={x.note}
                  maxLength={200}
                  onChange={(e) => setNotes(notes.map((y) => (y.line === x.line ? { ...y, note: e.target.value } : y)))}
                  placeholder="왜 걱정되나요? (한 줄)"
                  className="flex-1 rounded-lg border border-slate-300 px-2 py-1 text-sm"
                />
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            data-testid="interview-coach-review-submit"
            disabled={!notes.some((x) => x.note.trim())}
            onClick={() => submit(true)}
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
          >
            리뷰 받고 비교하기
          </button>
          <button
            type="button"
            onClick={() => setStage(result.needs_range ? 'pick' : 'input')}
            className="text-sm text-slate-500 hover:underline"
          >
            {result.needs_range ? '범위 다시 고르기' : '코드 고치기'}
          </button>
          <button
            type="button"
            data-testid="interview-coach-review-skip"
            onClick={() => submit(false)}
            className="ml-auto text-xs text-slate-400 hover:underline"
          >
            건너뛰고 리뷰만 보기
          </button>
        </div>
      </div>
    );
  }

  // ---------- 4. 결과 ----------
  if (result.syntax_error) {
    return (
      <div data-testid="interview-coach-review-syntax" className="space-y-3 text-sm">
        <p className="rounded-lg bg-rose-50 p-3 text-rose-700">
          {result.syntax_error.line}번째 줄 근처에 문법 오류가 있어요. 먼저 고친 뒤 다시 점검해 주세요. (
          {result.syntax_error.message}) 하루 횟수에는 들어가지 않아요.
        </p>
        <button
          type="button"
          data-testid="interview-coach-review-fix"
          onClick={() => setStage('input')}
          className="text-slate-600 hover:underline"
        >
          코드 고치기
        </button>
      </div>
    );
  }

  const marks = {};
  notes.forEach((x) => { marks[x.line] = 'self'; });
  result.ai_opinions.forEach((o) => { for (let n = o.span[0]; n <= o.span[1]; n += 1) marks[n] = 'opinion'; });
  result.findings.forEach((f) => f.spans.forEach(([s, e]) => { for (let n = s; n <= e; n += 1) marks[n] = 'finding'; }));
  const titleOf = (id) => result.findings.find((f) => f.rule_id === id)?.title || '';
  const shown = result.findings.slice(0, 5);
  const folded = result.findings.slice(5);

  return (
    <div data-testid="interview-coach-review-result" className="space-y-5">
      <div className="flex flex-wrap items-center gap-3 rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
        <span>코드와 리뷰 내용은 저장되지 않아요. 필요하면 복사해 두세요.</span>
        <button
          type="button"
          data-testid="interview-coach-review-copy"
          onClick={copy}
          className="rounded border border-slate-300 bg-white px-2 py-0.5 hover:bg-slate-100"
        >
          {copied ? '복사했어요' : '리뷰 복사'}
        </button>
        <span data-testid="interview-coach-review-remaining" className="ml-auto">오늘 남은 점검 {result.remaining_today}회</span>
      </div>

      {aiState === 'pending' && (
        <div data-testid="interview-coach-review-ai-pending" className="space-y-2 rounded-lg bg-sky-50 p-3 text-sm text-sky-800">
          <p>AI 의견을 불러오고 있어요(1~3분). 그동안 아래 자동 검사 결과를 먼저 살펴보세요.</p>
          {/* 확정 지적에 이미 달린 용어를 모아 하나씩 보여 줍니다 (설계서 §22-5). 점검은 채점이 아니라 정답 누출 걱정이 없습니다. */}
          <StudyTermCard terms={findingTerms(result.findings)} testid="interview-coach-review-study-term" />
        </div>
      )}
      {aiState === 'failed' && (
        <p data-testid="interview-coach-review-ai-down" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
          {/* 연결이 끊긴 경우(앞단 서버 시간 초과 포함, 설계서 §23-2) 서버는 끝까지 처리해 횟수를 썼을 수 있어 그렇게 안내합니다. */}
          AI 의견을 받지 못했어요(연결이 끊겼어요). 자동 검사 결과만 보여 드려요. 서버에서 처리가 끝났다면 하루 횟수 1회가
          쓰였을 수 있어요.
        </p>
      )}
      {aiState === 'limited' && (
        <p data-testid="interview-coach-review-limited" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
          {result.limited === 'global'
            ? '오늘은 AI 의견이 마감됐어요.'
            : '오늘 받을 수 있는 AI 의견을 모두 썼어요.'}{' '}
          자동 검사 결과는 그대로 볼 수 있어요. 한국 시간 0시에 다시 열려요.
        </p>
      )}

      {result.needs_range && (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <p data-testid="interview-coach-review-ai-range" className="text-slate-600">
            AI가 본 범위: {range[0]}~{range[1]}줄 · 자동 검사는 전체 {lines.length}줄
          </p>
          <button
            type="button"
            data-testid="interview-coach-review-other-range"
            disabled={loading}
            onClick={() => startReview(code)}
            className="text-emerald-700 hover:underline"
          >
            다른 부분 점검하기 (AI 의견 1회 사용)
          </button>
        </div>
      )}

      <CodeView lines={lines} marks={marks} />

      {result.self_review_used && <Comparison result={result} titleOf={titleOf} />}

      <section>
        <p className="mb-2 text-sm font-semibold text-slate-700">자동 검사 결과</p>
        {result.findings.length === 0 ? (
          <p data-testid="interview-coach-review-no-findings" className="text-sm text-slate-500">
            자동 검사로 찾은 문제가 없어요. 문제가 전혀 없다는 뜻은 아니니 아래 AI 의견도 살펴보세요.
          </p>
        ) : (
          <ul className="space-y-3">
            {shown.map((f) => <ItemCard key={f.rule_id} item={f} kind="finding" onPractice={onPractice} />)}
          </ul>
        )}
        {folded.length > 0 && (
          <details className="mt-3">
            <summary className="cursor-pointer text-sm text-slate-500">그 밖에 {folded.length}개</summary>
            <ul className="mt-3 space-y-3">
              {folded.map((f) => <ItemCard key={f.rule_id} item={f} kind="finding" onPractice={onPractice} />)}
            </ul>
          </details>
        )}
        <CheckSummary checks={result.checks} />
      </section>

      {/* AI가 정상인데 의견이 없을 때도 영역을 남겨, 'AI가 안 봤다'가 아니라 '찾지 못했다'로 읽히게 합니다. */}
      {result.ai_available && result.ai_opinions.length === 0 && (
        <section>
          <p className="mb-2 text-sm font-semibold text-slate-700">AI 의견</p>
          <p data-testid="interview-coach-review-no-opinions" className="text-sm text-slate-500">
            AI가 추가로 짚을 점을 찾지 못했어요. 확실한 것만 보여 드려요.
          </p>
        </section>
      )}

      {result.ai_opinions.length > 0 && (
        <section>
          <p className="mb-2 text-sm font-semibold text-slate-700">AI 의견</p>
          <ul className="space-y-3">
            {result.ai_opinions.map((o) => (
              <ItemCard key={`${o.category}-${o.span[0]}`} item={o} kind="opinion" onPractice={onPractice} />
            ))}
          </ul>
        </section>
      )}

      <section className="space-y-2 rounded-xl border border-slate-200 p-4">
        <p className="text-sm font-semibold text-slate-700">직접 고쳐서 다시 확인하기</p>
        <p className="text-xs text-slate-500">
          다시 확인은 자동 검사만 다시 돌려요(무료, 이 점검에서 {rechecksLeft}번 남음). AI 의견은 처음 리뷰 기준이에요.
        </p>
        <textarea
          data-testid="interview-coach-review-edit"
          value={edited}
          onChange={(e) => setEdited(e.target.value)}
          rows={10}
          spellCheck={false}
          className="w-full rounded-xl border border-slate-300 p-3 font-mono text-xs"
        />
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            data-testid="interview-coach-review-recheck"
            disabled={loading || rechecksLeft <= 0 || !edited.trim() || editedTooLong}
            onClick={doRecheck}
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
          >
            다시 확인
          </button>
          <button
            type="button"
            data-testid="interview-coach-review-again"
            disabled={loading || !edited.trim() || editedTooLong}
            onClick={reviewAgain}
            className="text-sm text-slate-500 hover:underline"
          >
            새로 리뷰받기 (하루 횟수 1회 사용)
          </button>
        </div>
        {recheck && <RecheckView recheck={recheck} />}
      </section>

      <button
        type="button"
        data-testid="interview-coach-review-new"
        onClick={() => {
          pendingRef.current = null;
          setAiState('idle');
          setCode('');
          setNotes([]);
          setResult(null);
          setStage('input');
        }}
        className="text-sm text-slate-500 hover:underline"
      >
        다른 코드 점검하기
      </button>
    </div>
  );
}
