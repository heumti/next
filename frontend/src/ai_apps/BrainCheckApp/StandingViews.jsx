import { useEffect, useState } from 'react';
import { GAME_INFO } from './gameInfo';

// 참여자 중 내 위치 구간 (설계서 §14). 구간 판정은 서버가 하고, 화면은 받은 구간만 보여 줍니다.
// 순위·퍼센트 숫자를 보여 주지 않는 이유: 참여자가 적을 때 다른 사람 점수를 거꾸로 추측할 수 있어서.
const BANDS = [
  ['top10', '상위 10%'],
  ['top25', '상위 25%'],
  ['top50', '상위 50%'],
  ['rest', '그 밖'],
];

const SENTENCE = {
  top10: '상위 10% 구간이에요. 아주 잘하고 있어요.',
  top25: '상위 25% 구간이에요.',
  top50: '상위 50% 구간이에요.',
  rest: '상위 50% 밖이에요. 연습할수록 올라가요.',
};

// target: { session_id } (이 판) 또는 { game, level } (내 최고 점수)
export function StandingLine({ run, target, label }) {
  const [data, setData] = useState(null);
  const key = JSON.stringify(target); // 객체가 매번 새로 만들어져도 내용이 같으면 다시 부르지 않게

  useEffect(() => {
    let alive = true;
    setData(null);
    run({ mode: 'standing', ...JSON.parse(key) }).then(({ result }) => {
      if (alive && result) setData(result);
    });
    return () => {
      alive = false;
    };
  }, [run, key]);

  if (!data || data.reason === 'no_record') return null;
  const title = `${GAME_INFO[data.game].title}${data.level ? ` ${data.level}단계` : ''}`;

  let message;
  if (data.reason === 'excluded') {
    message = '너무 빨리 누른 답이 많아 이번 판은 참여자 비교에서 빠졌어요.';
  } else if (data.reason === 'too_short') {
    message = '도형·숫자가 정해진 속도보다 빨리 지나간 판이라 참여자 비교에서 빠졌어요.';
  } else if (data.reason === 'few_participants') {
    message = `참여자가 20명 이상 모이면 내 위치를 보여 드려요 (지금 ${data.participants}명).`;
  } else {
    message = `${label} ${title} 참여자 ${data.participants}명 중 ${SENTENCE[data.band]}`;
  }

  return (
    <section data-testid="brain-check-standing" data-band={data.band ?? ''} className="rounded-xl border border-slate-200 px-4 py-3">
      <p data-testid="brain-check-standing-text" className="text-sm text-slate-700">
        {message}
      </p>
      {data.band && (
        <>
          {/* 색만으로 구분하지 않도록 칸마다 이름을 적고, 내 구간에는 「내 위치」 표시를 붙입니다. */}
          <ol className="mt-2 grid grid-cols-4 gap-1 text-center text-xs" aria-hidden="true">
            {BANDS.map(([key2, name]) => (
              <li
                key={key2}
                className={`rounded-md py-1.5 ${
                  key2 === data.band ? 'bg-indigo-600 font-semibold text-white' : 'bg-slate-100 text-slate-500'
                }`}
              >
                {name}
                {key2 === data.band && <span className="block text-[11px] font-normal">내 위치</span>}
              </li>
            ))}
          </ol>
          <p className="mt-2 text-[11px] text-slate-400">
            이 서비스 참여자끼리 각자 최고 점수로 비교한 것이며, 표준화된 검사 기준이 아니에요.
          </p>
        </>
      )}
    </section>
  );
}
