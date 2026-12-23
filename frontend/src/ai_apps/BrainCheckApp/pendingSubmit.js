// 보내지 못한 판의 답을 브라우저에 보관합니다 (설계서 §18-2).
// 왜 localStorage인가: 연결이 끊기거나 로그인이 만료돼 화면이 새로 열려도 남아 있어야 해서입니다(state는 사라짐).
// 이름·점수는 넣지 않습니다. 다른 사람이 로그인해 보내면 서버가 남의 판으로 보고 404로 거절합니다.
const KEY = 'brain-check-pending-submit';
const KEEP_MS = 24 * 60 * 60 * 1000;

// 저장 공간이 막힌 브라우저(비공개 창 설정 등)에서는 보관만 못 할 뿐, 게임과 제출은 그대로 되게 오류를 삼킵니다.
// saved_at이 이미 있으면(다시 보내는 답) 그대로 둡니다. 새로 찍으면 보낼 때마다 24시간이 늘어나기 때문입니다.
export function savePending({ session_id, game, answers, saved_at = Date.now() }) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ session_id, game, answers, saved_at }));
  } catch {
    // 보관 실패는 무시
  }
}

export function clearPending() {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // 무시
  }
}

export function loadPending() {
  try {
    const p = JSON.parse(window.localStorage.getItem(KEY));
    if (!p) return null;
    if (!p.session_id || !Array.isArray(p.answers) || Date.now() - p.saved_at > KEEP_MS) {
      clearPending();
      return null;
    }
    return p;
  } catch {
    clearPending(); // 깨진 값이 남아 매번 오류가 나지 않게
    return null;
  }
}
