import { useState } from 'react';
import CodeView from './CodeView';
import TermText from './TermText';

// 코드 점검 탭 (설계서 §13). 점수 없이 학습을 돕는 화면입니다.
// 흐름: 코드 붙여 넣기(input) → 먼저 짚어 보기(self) → 결과(result) → 고쳐서 다시 확인
// 확정 지적·'같은 곳' 판정·하루 제한은 서버 코드가 정하고, 이 화면은 보여 주기만 합니다.

const MAX_LINES = 200;
const MAX_CHARS = 6000;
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

export default function ReviewPanel({ call, loading, onPractice }) {
  const [stage, setStage] = useState('input');
  const [language, setLanguage] = useState('python');
  const [code, setCode] = useState('');
  const [notes, setNotes] = useState([]); // [{ line, note }]
  const [lens, setLens] = useState(null);
  const [result, setResult] = useState(null);
  const [edited, setEdited] = useState('');
  const [recheck, setRecheck] = useState(null);
  const [rechecksLeft, setRechecksLeft] = useState(0);
  const [copied, setCopied] = useState(false);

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

  const submit = async (withNotes) => {
    const selfNotes = withNotes ? notes.filter((x) => x.note.trim()).map((x) => ({ line: x.line, note: x.note.trim() })) : [];
    if (!withNotes) setNotes([]); // 건너뛰면 고른 줄 표시도 지움
    const res = await call({ action: 'review', language, code, self_notes: selfNotes });
    if (!res) return;
    setResult(res);
    setEdited(code);
    setRecheck(null);
    setRechecksLeft(res.rechecks_left);
    setCopied(false);
    setStage('result');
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
    setNotes([]);
    setResult(null);
    setStage('self');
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
          내 코드를 붙여 넣으면 점수 없이 함께 살펴봅니다. 입력한 코드는 외부 AI 서비스로 전송되며, 원문은 저장되지 않아요.
        </p>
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
            {code.trim() ? lines.length : 0} / {MAX_LINES}줄 · {code.length} / {MAX_CHARS}자
          </span>
          <button
            type="button"
            data-testid="interview-coach-review-next"
            disabled={!code.trim() || tooLong}
            onClick={() => setStage('self')}
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
          >
            다음: 먼저 짚어 보기
          </button>
        </div>
      </div>
    );
  }

  // ---------- 2. 먼저 짚어 보기 ----------
  if (stage === 'self') {
    return (
      <div data-testid="interview-coach-review-self" className="space-y-4">
        <div>
          <p className="font-semibold text-slate-900">리뷰를 보기 전에, 걱정되는 곳을 먼저 짚어 보세요</p>
          <p className="text-sm text-slate-500">
            줄 번호를 눌러 최대 {MAX_NOTES}곳을 고르고 이유를 한 줄로 적어 보세요. 리뷰와 나란히 비교해 드려요.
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
        <CodeView lines={lines} selectable selected={notes.map((x) => x.line)} onPick={pickLine} />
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
            disabled={loading || !notes.some((x) => x.note.trim())}
            onClick={() => submit(true)}
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
          >
            {loading ? '살펴보는 중...' : '리뷰 받고 비교하기'}
          </button>
          <button type="button" onClick={() => setStage('input')} className="text-sm text-slate-500 hover:underline">
            코드 고치기
          </button>
          <button
            type="button"
            data-testid="interview-coach-review-skip"
            disabled={loading}
            onClick={() => submit(false)}
            className="ml-auto text-xs text-slate-400 hover:underline"
          >
            건너뛰고 리뷰만 보기
          </button>
        </div>
      </div>
    );
  }

  // ---------- 3. 결과 ----------
  if (result.limited) {
    return (
      <div data-testid="interview-coach-review-limited" className="space-y-3 text-sm">
        <p className="rounded-lg bg-amber-50 p-3 text-amber-800">
          {result.limited === 'user'
            ? '오늘 받을 수 있는 코드 점검을 모두 썼어요. 내일(한국 시간 0시 이후) 다시 이용해 주세요.'
            : '오늘은 코드 점검이 마감됐어요. 내일 다시 이용해 주세요.'}
        </p>
        <button type="button" onClick={() => setStage('self')} className="text-slate-500 hover:underline">
          돌아가기
        </button>
      </div>
    );
  }
  if (result.syntax_error) {
    return (
      <div data-testid="interview-coach-review-syntax" className="space-y-3 text-sm">
        <p className="rounded-lg bg-rose-50 p-3 text-rose-700">
          {result.syntax_error.line}번째 줄 근처에 문법 오류가 있어요. 먼저 고친 뒤 다시 점검해 주세요. (
          {result.syntax_error.message}) 이번 요청은 하루 횟수에 들어가지 않아요.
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

      {!result.ai_available && (
        <p data-testid="interview-coach-review-ai-down" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
          AI 의견을 불러오지 못했어요. 자동 검사 결과만 보여 드려요. 이번 요청은 하루 횟수에 들어가지 않아요.
        </p>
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
        <p className="mt-2 text-xs text-slate-400">자동 검사로 확인한 항목 기준이에요.</p>
      </section>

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
