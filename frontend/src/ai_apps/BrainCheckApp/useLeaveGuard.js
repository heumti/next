import { useEffect, useRef } from 'react';

// 게임 중 실수로 나가는 일을 막습니다 (설계서 §20-1).
//
// 이 앱은 화면이 바뀌어도 주소가 그대로라, 그냥 두면 뒤로 가기 한 번에 앱을 통째로 떠나 하던 판이 사라집니다.
// 그래서 홈을 벗어날 때 같은 주소의 방문 기록을 한 칸 쌓아 두고, 뒤로 가기가 그 칸만 먼저 소비하게 합니다.
// 화면마다 쌓지 않고 한 칸만 쓰는 이유: 여러 칸이면 나가려는 사람이 뒤로 가기를 여러 번 눌러야 합니다.
export default function useLeaveGuard({ view, inGame, onAsk, onHome }) {
  // 새로고침하면 화면은 홈인데 쌓아 둔 칸은 남습니다. 표시를 보고 이어받아 아래 효과가 정리하게 합니다.
  const pushed = useRef(Boolean(window.history.state?.brainCheck));
  const ignoreNext = useRef(false); // 우리가 부른 history.back()의 popstate는 이용자가 누른 것이 아니므로 무시
  const latest = useRef({});
  latest.current = { view, inGame, onAsk, onHome };

  useEffect(() => {
    if (view !== 'home' && !pushed.current) {
      push();
      pushed.current = true;
    } else if (view === 'home' && pushed.current) {
      pushed.current = false;
      ignoreNext.current = true;
      window.history.back();
    }
  }, [view]);

  useEffect(() => {
    const onPop = () => {
      if (ignoreNext.current) {
        ignoreNext.current = false;
        return;
      }
      if (!pushed.current) return; // 홈에서 누른 뒤로 가기: 포털이 앞 페이지로 보냅니다
      const now = latest.current;
      if (now.inGame || now.view === 'submitting') {
        push(); // 방금 소비된 칸을 다시 쌓아 제자리에 머무릅니다
        if (now.inGame) now.onAsk();
      } else {
        pushed.current = false;
        now.onHome();
      }
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // 새로고침·탭 닫기는 브라우저 기본 경고만 띄울 수 있고 문구는 브라우저가 정합니다.
  useEffect(() => {
    if (!inGame) return undefined;
    const warn = (e) => {
      e.preventDefault();
      e.returnValue = ''; // 예전 브라우저는 이 값이 있어야 경고를 띄웁니다
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [inGame]);
}

function push() {
  // 기존 state를 그대로 복사합니다. 포털 라우터가 이 안에 자기 순번을 넣어 두고 쓰기 때문입니다.
  window.history.pushState({ ...window.history.state, brainCheck: true }, '');
}
