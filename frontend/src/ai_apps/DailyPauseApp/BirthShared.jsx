import { useCallback, useEffect, useRef, useState } from 'react';

// 별자리·사주 입력 화면이 함께 쓰는 조각.

// "이 기기에 생일 기억하기" (선택, 기본 꺼짐).
// 켜면 생일을 이 브라우저(localStorage)에만 남긴다. 서버에는 보내 계산만 하고 저장하지 않는 원칙은 그대로다.
// 공용 PC에서 남지 않도록 기본은 꺼 두고, 끄면 바로 지운다.
// 같은 브라우저를 여러 계정이 쓸 수 있어 계정 번호를 이름에 붙여 따로 남긴다. 그러지 않으면 다음 사람에게 앞사람 생일이 보인다.
const PREFIX = 'daily-pause:birthday:';
const keyOf = (kind, owner) => `${PREFIX}${kind}:${owner}`;

function read(kind, owner) {
  try {
    // 계정 구분 없이 남기던 예전 값은 누구 것인지 알 수 없어 쓰지 않고 지운다.
    window.localStorage.removeItem(PREFIX + kind);
    const raw = window.localStorage.getItem(keyOf(kind, owner));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null; // 저장소를 막은 브라우저(사생활 보호 모드 등)에서도 화면은 그대로 쓸 수 있게
  }
}

function write(kind, owner, value) {
  if (owner == null) return; // 누구 것인지 모르면 남기지 않는다
  try {
    if (value == null) window.localStorage.removeItem(keyOf(kind, owner));
    else window.localStorage.setItem(keyOf(kind, owner), JSON.stringify(value));
  } catch {
    /* 저장하지 못해도 운세 보기에는 지장이 없다 */
  }
}

// owner: 로그인한 계정 번호. 화면이 뜬 뒤에 알게 되므로(그 전에는 null), 알게 된 순간 저장된 생일을 onLoad로 넘긴다.
export function useRemembered(kind, owner, onLoad) {
  const [remembered, setChecked] = useState(false);
  const onLoadRef = useRef(onLoad);
  onLoadRef.current = onLoad;

  useEffect(() => {
    if (owner == null) return;
    const saved = read(kind, owner);
    if (!saved) return;
    setChecked(true);
    onLoadRef.current(saved);
  }, [kind, owner]);

  const setRemembered = useCallback(
    (on) => {
      setChecked(on);
      if (!on) write(kind, owner, null);
    },
    [kind, owner]
  );

  // 운세를 볼 때 부른다: 기억하기가 켜져 있을 때만 남긴다.
  const remember = useCallback((value) => remembered && write(kind, owner, value), [kind, owner, remembered]);

  return { remembered, setRemembered, remember };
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
