import { useEffect, useState } from 'react';
import { GAME_INFO, NBACK_DEFAULT_LEVEL, NBACK_LEVELS } from './gameInfo';
import { tzOffsetMin } from './HabitViews';
import { SET_ORDER } from './SetViews';

// 선택 참여 리더보드 (설계서 §15). 참여를 켠 사람끼리만, 별명과 점수로 순위를 보여 줍니다.
// 순위 계산은 서버가 하고, 화면은 받은 순위표를 그대로 그립니다.

export function LeaderboardPanel({ run }) {
  const [profile, setProfile] = useState(null);
  const [game, setGame] = useState('rule');
  const [level, setLevel] = useState(NBACK_DEFAULT_LEVEL);
  // 기본은 이번 주: 매주 새로 시작해야 새로 온 사람도 1위를 노려 볼 수 있습니다(§15-9).
  const [period, setPeriod] = useState('week');
  const [board, setBoard] = useState(null);
  const [version, setVersion] = useState(0); // 별명·참여를 바꾸면 순위표를 다시 읽게

  useEffect(() => {
    let alive = true;
    run({ mode: 'profile' }).then(({ result }) => {
      if (alive && result) setProfile(result);
    });
    return () => {
      alive = false;
    };
  }, [run]);

  useEffect(() => {
    let alive = true;
    setBoard(null);
    const payload = { mode: 'leaderboard', game, period, tz_offset_min: tzOffsetMin() };
    if (game === 'nback') payload.level = level;
    run(payload).then(({ result }) => {
      if (alive && result) setBoard(result);
    });
    return () => {
      alive = false;
    };
  }, [run, game, level, period, version]);

  const onProfileSaved = (p) => {
    setProfile(p);
    setVersion((v) => v + 1);
  };

  return (
    <div data-testid="brain-check-leaderboard" className="space-y-4">
      {profile && <ProfileCard profile={profile} run={run} onSaved={onProfileSaved} />}

      <div className="inline-flex rounded-lg border border-slate-200 p-0.5 text-xs" role="group" aria-label="기간 고르기">
        {PERIODS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            data-testid={`brain-check-lb-period-${key}`}
            aria-pressed={period === key}
            onClick={() => setPeriod(key)}
            className={`rounded-md px-3 py-1 font-semibold transition ${
              period === key ? 'bg-slate-800 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="게임 고르기">
        {SET_ORDER.map((g) => (
          <button
            key={g}
            type="button"
            role="tab"
            aria-selected={game === g}
            data-testid={`brain-check-lb-game-${g}`}
            onClick={() => setGame(g)}
            className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
              game === g ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            {GAME_INFO[g].title}
          </button>
        ))}
      </div>
      {game === 'nback' && (
        <div className="flex items-center gap-2 text-xs text-slate-600">
          <span>단계</span>
          {NBACK_LEVELS.map((n) => (
            <button
              key={n}
              type="button"
              data-testid={`brain-check-lb-level-${n}`}
              aria-pressed={level === n}
              onClick={() => setLevel(n)}
              className={`rounded-md border px-2 py-0.5 ${
                level === n ? 'border-indigo-500 bg-indigo-50 text-indigo-700' : 'border-slate-200'
              }`}
            >
              {n}
            </button>
          ))}
        </div>
      )}

      {!board ? (
        <p className="py-8 text-center text-sm text-slate-400">불러오는 중…</p>
      ) : (
        <BoardTable board={board} />
      )}
      <p className="text-[11px] text-slate-400">
        참여를 켠 사람끼리 각자 최고 점수로 매긴 연습 기록 순위예요. 이번 주는 월요일 0시부터 낸 기록만 셈해요. 같은 점수면 먼저 낸 사람이 위예요. 표준화된 검사
        기준이 아니에요.
      </p>
    </div>
  );
}

// 홈 위쪽의 리더보드 미리보기(§15-10). 리더보드 탭은 게임 카드 아래에 있어 스크롤해야 보이므로,
// 첫 화면에서 이번 주 상위 3명과 내 위치만 짧게 보여 주고 「전체 순위 보기」로 탭에 이어 줍니다.
// 게임은 가장 최근에 한 게임(기록이 없으면 규칙 찾기)을 보여 줍니다. 내가 하고 있는 게임의 순위가 가장 궁금하기 때문.
const PEEK_TOP = 3;

export function LeaderboardPeek({ run, history, onOpen }) {
  const last = history.find((h) => !h.adaptive_levels); // 자동 단계 판은 순위에 없으므로 고를 때도 건너뜀
  const game = last?.game ?? 'rule';
  const level = game === 'nback' ? (last?.level ?? NBACK_DEFAULT_LEVEL) : null;
  const [board, setBoard] = useState(null);

  useEffect(() => {
    let alive = true;
    const payload = { mode: 'leaderboard', game, period: 'week', tz_offset_min: tzOffsetMin() };
    if (level) payload.level = level;
    run(payload).then(({ result }) => {
      if (alive && result) setBoard(result);
    });
    return () => {
      alive = false;
    };
  }, [run, game, level]);

  if (!board) return null;
  const top = board.entries.slice(0, PEEK_TOP);
  const { me } = board;
  return (
    <section data-testid="brain-check-lb-peek" className="rounded-2xl border border-amber-200 bg-amber-50/40 p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-bold text-slate-900">
          이번 주 리더보드
          <span className="ml-2 text-sm font-semibold text-slate-500">
            {GAME_INFO[game].title}
            {level ? ` ${level}단계` : ''}
          </span>
        </h2>
        <button
          type="button"
          data-testid="brain-check-lb-peek-open"
          onClick={onOpen}
          className="text-xs font-semibold text-indigo-700 hover:underline"
        >
          전체 순위 보기 ›
        </button>
      </div>
      {top.length === 0 ? (
        <p className="mt-3 text-sm text-slate-500">이번 주에는 아직 기록이 없어요. 첫 1위가 되어 보세요.</p>
      ) : (
        <ol className="mt-3 grid gap-2 sm:grid-cols-3">
          {top.map((e) => (
            <li
              key={e.rank}
              data-testid="brain-check-lb-peek-row"
              data-me={e.is_me}
              className={`flex items-center gap-2 rounded-xl px-3 py-2 text-sm ${
                e.is_me ? 'bg-indigo-600 font-semibold text-white' : 'bg-white text-slate-700'
              }`}
            >
              <span className="w-5 font-bold">{e.rank}</span>
              <span className="flex-1 truncate">
                {e.nickname}
                {e.is_me ? ' (나)' : ''}
              </span>
              <span className="font-bold tabular-nums">{e.score}</span>
            </li>
          ))}
        </ol>
      )}
      <p data-testid="brain-check-lb-peek-me" className="mt-3 text-xs text-slate-600">
        {me
          ? me.gap === null
            ? `나: ${me.rank}위 · 지금 1위예요.`
            : me.gap === 0
              ? `나: ${me.rank}위 · ${me.rank - 1}위와 같은 점수예요.`
              : `나: ${me.rank}위 · ${me.rank - 1}위와 ${me.gap}점 차이예요.`
          : '별명을 정하고 참여하면 이번 주 순위에 들어가요.'}
      </p>
    </section>
  );
}

const PERIODS = [
  ['week', '이번 주'],
  ['all', '전체'],
];

function BoardTable({ board }) {
  if (board.entries.length === 0) {
    return (
      <p data-testid="brain-check-lb-empty" className="py-8 text-center text-sm text-slate-400">
        {board.period === 'week'
          ? '이번 주에는 아직 기록이 없어요. 첫 기록을 남겨 보세요.'
          : '아직 이 게임에 참여한 사람이 없어요. 첫 번째로 참여해 보세요.'}
      </p>
    );
  }
  const meInTable = board.entries.some((e) => e.is_me);
  return (
    <div>
      <table data-testid="brain-check-lb-table" className="w-full text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
            <th className="w-12 py-2 font-medium">순위</th>
            <th className="py-2 font-medium">별명</th>
            <th className="py-2 text-right font-medium">점수</th>
            <th className="py-2 text-right font-medium">날짜</th>
          </tr>
        </thead>
        <tbody>
          {board.entries.map((e) => (
            <tr
              key={e.rank}
              data-testid="brain-check-lb-row"
              data-me={e.is_me}
              // 내 줄은 색만이 아니라 굵은 글씨와 「나」 표시로도 구분합니다.
              className={`border-b border-slate-100 ${e.is_me ? 'bg-indigo-50 font-semibold text-indigo-900' : ''}`}
            >
              <td className="py-2">{e.rank}</td>
              <td className="py-2">
                {e.nickname}
                {e.is_me && (
                  <span className="ml-2 rounded-full bg-indigo-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">나</span>
                )}
              </td>
              <td className="py-2 text-right">{e.score}</td>
              <td className="py-2 text-right text-xs text-slate-500">{e.achieved_on.slice(5).replace('-', '/')}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {board.me && !meInTable && (
        <p data-testid="brain-check-lb-me" className="mt-2 text-sm text-slate-700">
          참여자 {board.participants}명 중 <strong>{board.me.rank}위</strong> ({board.me.score}점)
        </p>
      )}
      {board.me && <GapLine me={board.me} />}
    </div>
  );
}

// 바로 위 순위와의 차이. 낮은 순위 자체보다 「조금만 더」에 눈이 가게 하려는 줄입니다.
function GapLine({ me }) {
  if (me.gap === null) {
    return (
      <p data-testid="brain-check-lb-gap" className="mt-1 text-xs font-semibold text-indigo-700">
        지금 1위예요.
      </p>
    );
  }
  const above = me.rank - 1;
  return (
    <p data-testid="brain-check-lb-gap" className="mt-1 text-xs text-slate-600">
      {me.gap === 0
        ? `${above}위와 같은 점수예요. 먼저 낸 사람이 위예요.`
        : `${above}위와 ${me.gap}점 차이예요.`}
    </p>
  );
}

function ProfileCard({ profile, run, onSaved }) {
  const [editing, setEditing] = useState(!profile.nickname);
  const [nickname, setNickname] = useState(profile.nickname ?? '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async (on) => {
    setBusy(true);
    setError('');
    const { result, error: err } = await run({ mode: 'set_profile', nickname, leaderboard_on: on });
    setBusy(false);
    if (result) {
      setEditing(false);
      onSaved(result);
    } else if (err) {
      setError(err);
    }
  };

  if (profile.leaderboard_on && !editing) {
    return (
      <section data-testid="brain-check-lb-profile" className="flex flex-wrap items-center gap-3 rounded-xl border border-indigo-200 bg-indigo-50/60 px-4 py-3 text-sm">
        <span data-testid="brain-check-lb-joined" className="flex-1 text-slate-700">
          <strong>{profile.nickname}</strong>(으)로 참여 중
        </span>
        <button type="button" data-testid="brain-check-lb-rename" onClick={() => setEditing(true)} className="text-xs font-semibold text-indigo-700 hover:underline">
          별명 바꾸기
        </button>
        <button type="button" data-testid="brain-check-lb-leave" disabled={busy} onClick={() => save(false)} className="text-xs font-semibold text-slate-500 hover:underline">
          참여 끄기
        </button>
        {error && <p className="w-full text-rose-600">{error}</p>}
      </section>
    );
  }

  return (
    <section data-testid="brain-check-lb-profile" className="space-y-2 rounded-xl border border-slate-200 px-4 py-3 text-sm">
      <p className="text-slate-700">
        {profile.nickname && !profile.leaderboard_on
          ? `지금은 참여하지 않고 있어요(별명: ${profile.nickname}). 참여하면 이 별명과 최고 점수가 순위표에 보여요.`
          : '별명을 정하고 참여하면 내 최고 점수가 순위표에 보여요. 언제든 끌 수 있어요.'}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <input
          data-testid="brain-check-lb-nickname"
          value={nickname}
          onChange={(e) => setNickname(e.target.value)}
          maxLength={12}
          placeholder="별명 (2~12자)"
          aria-label="리더보드 별명"
          className="w-40 rounded-lg border border-slate-300 px-2 py-1"
        />
        <button
          type="button"
          data-testid="brain-check-lb-join"
          disabled={busy || nickname.trim().length < 2}
          onClick={() => save(true)}
          className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
        >
          {profile.leaderboard_on ? '별명 저장' : '참여하기'}
        </button>
        {profile.leaderboard_on && (
          <button type="button" onClick={() => setEditing(false)} className="text-xs text-slate-500 hover:underline">
            취소
          </button>
        )}
      </div>
      <p className="text-[11px] text-slate-400">한글·영문·숫자·밑줄(_)만 쓸 수 있어요. 실명·아이디·연락처는 쓰지 마세요.</p>
      {error && (
        <p data-testid="brain-check-lb-error" className="text-rose-600">
          {error}
        </p>
      )}
    </section>
  );
}
