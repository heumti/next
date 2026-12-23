// 응답 없이 연결이 끊겼음을 알리는 값 (설계서 §22-4). 채점처럼 서버가 끝까지 처리해 저장했을 수 있는 요청에서
// 오류 화면 대신 '저장된 결과 확인(resume)'으로 넘어가게 합니다. index.jsx와 QuestionPanel.jsx가 함께 쓰므로
// 서로를 import하지 않도록 따로 둡니다.
export const DROPPED = Object.freeze({ dropped: true });
