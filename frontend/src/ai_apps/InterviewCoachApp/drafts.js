// 쓰고 있는 답의 임시 보관 (설계서 §23-3). 채점 중 서버 오류로 오류 화면이 뜨면 앱이 처음부터 다시 그려져
// 입력 상태가 사라지므로, 입력할 때마다 브라우저 탭 저장소(sessionStorage)에 넣어 두고 '이어 하기'로 돌아오면 채웁니다.
// 서버에는 아무것도 저장하지 않습니다. sessionStorage라 탭을 닫으면 지워져 공용 PC에서 다음 사람에게 남지 않습니다.
const PREFIX = 'interview-coach:draft:';

// kind: 'answer'(첫 답변) | 'followup'(꼬리질문 답)
export const draftKey = (sessionId, index, kind) => `${PREFIX}${sessionId}:${index}:${kind}`;

const store = () => {
  try {
    return window.sessionStorage;
  } catch {
    return null; // 저장소를 막아 둔 브라우저: 임시 보관만 못 하고 나머지는 그대로 동작
  }
};

export const drafts = {
  get(key) {
    try {
      return store()?.getItem(key) || '';
    } catch {
      return '';
    }
  },
  set(key, value) {
    try {
      if (value.trim()) store()?.setItem(key, value);
      else store()?.removeItem(key);
    } catch {
      /* 저장소가 가득 찼거나 막힘: 보관만 건너뜀 */
    }
  },
  remove(key) {
    try {
      store()?.removeItem(key);
    } catch {
      /* 위와 같음 */
    }
  },
  // 연습을 마치거나 새로 시작할 때 그 세션의 초안을 모두 지웁니다.
  clearSession(sessionId) {
    const s = store();
    if (!s || !sessionId) return;
    try {
      const prefix = `${PREFIX}${sessionId}:`;
      Object.keys(s)
        .filter((k) => k.startsWith(prefix))
        .forEach((k) => s.removeItem(k));
    } catch {
      /* 위와 같음 */
    }
  },
};
