import { useEffect, useRef } from 'react';

// 게임 키 입력 공통 처리. 모든 게임이 이 훅으로만 키를 받습니다.
//
// 왜 e.key가 아니라 e.code를 보나: 한글 입력 상태에서는 F 키가 e.key로 'ㄹ'(또는 조합 중 'Process')로 들어와
// "f인지" 비교가 실패합니다. e.code는 자판의 물리 위치('KeyF')라 입력기 상태와 상관없이 같습니다.
// 숫자도 윗줄('Digit1')과 숫자 패드('Numpad1')를 같은 키로 봅니다.
//
// 왜 e.repeat를 거르나: 키를 조금 길게 누르면 브라우저가 같은 키를 반복해서 보내, 다음 문항들까지
// 한꺼번에 답해집니다(0.15초 미만 답은 서버가 오답 처리). 누를 때 한 번만 받도록 반복 입력은 버립니다.
const CODE_TO_KEY = {
  Space: 'space',
  Enter: 'enter',
  NumpadEnter: 'enter',
  Backspace: 'back',
};

export function normalizeKey(e) {
  if (CODE_TO_KEY[e.code]) return CODE_TO_KEY[e.code];
  const letter = /^Key([A-Z])$/.exec(e.code);
  if (letter) return letter[1].toLowerCase();
  const digit = /^(?:Digit|Numpad)([0-9])$/.exec(e.code);
  if (digit) return digit[1];
  return null;
}

// onKey(key, event): key는 'f', '1', 'space', 'enter', 'back' 같은 정리된 이름입니다.
// 처리한 키면 true를 돌려주세요. 그 키의 기본 동작(스페이스 스크롤 등)을 막습니다.
export default function useGameKeys(onKey) {
  // 핸들러가 렌더마다 바뀌어도 리스너를 다시 달지 않게 최신 함수를 ref에 둡니다.
  const ref = useRef(onKey);
  ref.current = onKey;

  useEffect(() => {
    const listener = (e) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return; // 길게 누름·단축키는 무시
      const key = normalizeKey(e);
      if (key && ref.current(key, e)) e.preventDefault();
    };
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);
}
