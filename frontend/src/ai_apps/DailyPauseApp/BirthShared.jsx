import { useCallback, useState } from 'react';

// 별자리·사주 입력 화면이 함께 쓰는 조각.

// "이 기기에 생일 기억하기" (선택, 기본 꺼짐).
// 켜면 생일을 이 브라우저(localStorage)에만 남긴다. 서버에는 보내 계산만 하고 저장하지 않는 원칙은 그대로다.
// 공용 PC에서 남지 않도록 기본은 꺼 두고, 끄면 바로 지운다.
const PREFIX = 'daily-pause:birthday:';

function read(kind) {
  try {
    const raw = window.localStorage.getItem(PREFIX + kind);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null; // 저장소를 막은 브라우저(사생활 보호 모드 등)에서도 화면은 그대로 쓸 수 있게
  }
}

function write(kind, value) {
  try {
    if (value == null) window.localStorage.removeItem(PREFIX + kind);
    else window.localStorage.setItem(PREFIX + kind, JSON.stringify(value));
  } catch {
    /* 저장하지 못해도 운세 보기에는 지장이 없다 */
  }
}

export function useRemembered(kind) {
  const [saved] = useState(() => read(kind));
  const [remembered, setChecked] = useState(saved != null);

  const setRemembered = useCallback(
    (on) => {
      setChecked(on);
      if (!on) write(kind, null);
    },
    [kind]
  );

  // 운세를 볼 때 부른다: 기억하기가 켜져 있을 때만 남긴다.
  const remember = useCallback((value) => remembered && write(kind, value), [kind, remembered]);

  return { saved, remembered, setRemembered, remember };
}

export function RememberBirthday({ checked, onChange, testid }) {
  return (
    <label className="flex items-center gap-2 text-xs text-slate-500">
      <input
        type="checkbox"
        data-testid={testid}
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4 rounded border-slate-300 accent-violet-600"
      />
      이 기기에 생일 기억하기 <span className="text-slate-400">(이 브라우저에만 남고, 끄면 바로 지워져요)</span>
    </label>
  );
}

// 별이 반짝이는 불러오기 표시. keyframes 이름은 다른 앱과 겹치지 않게 dp- 접두사를 붙였다.
const TWINKLE_CSS = `@keyframes dp-twinkle { 0%,100% { opacity: .25 } 50% { opacity: 1 } }`;

export function Twinkle({ label }) {
  return (
    <span className="inline-flex items-center gap-2">
      <style>{TWINKLE_CSS}</style>
      <span aria-hidden="true" className="tracking-widest">
        {['✦', '✧', '✦'].map((s, i) => (
          <span key={i} className="motion-safe:[animation:dp-twinkle_1.2s_ease-in-out_infinite]" style={{ animationDelay: `${i * 0.25}s` }}>
            {s}
          </span>
        ))}
      </span>
      {label}
    </span>
  );
}
