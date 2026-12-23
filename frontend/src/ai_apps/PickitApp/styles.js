// =========================================================
// Pickit 꾸미기 (체리 핑크 + 파랑)
// 다른 서비스 화면에 영향을 주지 않도록 모든 이름 앞에 pk- 를 붙이고,
// .pk 안에서만 적용돼요. 화면 너비는 포털 안의 앱 영역 너비(@container)로 판단해요.
// =========================================================

export const PICKIT_CSS = `
.pk {
  --pk-main: #F0457A;
  --pk-deep: #C42A5C;
  --pk-soft: #FFE1EB;
  --pk-bg: #FFF5F8;
  --pk-line: #FBD2DF;
  --pk-ink: #2E1A22;
  --pk-mute: #8A6B76;
  --pk-pink1: #FFD6E3;
  --pk-pink2: #FFA6C2;
  --pk-blue1: #DDEBFF;
  --pk-blue2: #A6C8FF;
  container-type: inline-size;
  container-name: pk;
  color: var(--pk-ink);
  line-height: 1.5;
  font-size: 16px;
  -webkit-tap-highlight-color: transparent;
}
/* :where() 는 우선순위가 0 이라서, 아래의 pk- 꾸미기를 덮어쓰지 않아요 */
:where(.pk) *, :where(.pk) *::before, :where(.pk) *::after { box-sizing: border-box; }
:where(.pk) :where(p, h1, h2) { margin: 0; }
:where(.pk) button { font: inherit; color: inherit; cursor: pointer; }
:where(.pk) img { max-width: none; }

.pk-logo { font-weight: 900; letter-spacing: -0.03em; }
.pk-logo b { color: var(--pk-main); }

.pk-btn { height: 56px; padding: 0 26px; border-radius: 16px; border: 0; font-size: 17px; font-weight: 900; }
.pk-btn-main { background: var(--pk-main); color: #fff; box-shadow: 0 3px 0 var(--pk-deep); }
.pk-btn-main:hover { filter: brightness(1.06); }
.pk-btn-main:disabled { background: #F4AFC4; box-shadow: none; cursor: default; }
.pk-btn-sub { background: #fff; border: 1.5px solid var(--pk-line); }
.pk-btn-sub:hover { background: var(--pk-soft); }

/* ---------- 위쪽 정보 줄 (대결 · 결과 화면) ---------- */
.pk-bar {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  background: #fff; border: 1px solid var(--pk-line); border-radius: 18px;
  padding: 10px 20px; margin-bottom: 14px;
}
.pk-bar .pk-logo { font-size: 22px; }
.pk-bar-info { color: var(--pk-mute); font-size: 14px; text-align: right; }
.pk-bar-info b { color: var(--pk-main); }

/* ---------- 홈 화면 ---------- */
.pk-home {
  background: var(--pk-bg); border: 1px solid var(--pk-line); border-radius: 32px;
  padding: 40px; display: grid; grid-template-columns: 1fr 1fr; gap: 40px; align-items: center;
}
.pk-home-logo { font-size: 84px; line-height: 1; }
.pk-home-sub { color: var(--pk-mute); font-size: 19px; margin: 14px 0 26px; }
.pk-label { font-weight: 900; font-size: 16px; margin: 18px 0 10px; }
.pk-cats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; }
.pk-cat {
  background: #fff; border: 1.5px solid var(--pk-line); border-radius: 18px; padding: 12px 4px;
  font-weight: 900; font-size: 15px; display: flex; flex-direction: column; align-items: center; gap: 2px;
}
.pk-cat-e { font-size: 30px; line-height: 1.2; }
.pk-cat.on { border: 2.5px solid var(--pk-main); background: var(--pk-soft); }
.pk-btn-start { width: 100%; height: 62px; font-size: 19px; margin-top: 28px; }
.pk-start-note { text-align: center; color: var(--pk-mute); font-size: 14px; margin-top: 10px; }

.pk-hero {
  position: relative; height: 480px; border-radius: 36px; overflow: hidden;
  background: linear-gradient(160deg, var(--pk-pink1), var(--pk-pink2));
}
.pk-hero img { position: absolute; height: auto; filter: drop-shadow(0 14px 16px rgba(0, 0, 0, 0.18)); }
.pk-hero .h1 { width: 40%; left: 3%; top: 12%; transform: rotate(-6deg); }
.pk-hero .h2 { width: 42%; right: 3%; top: 13%; transform: rotate(6deg); }
.pk-hero .h3 { width: 58%; left: 21%; top: 30%; z-index: 2; }
.pk-hero .h4 { width: 36%; left: 2%; bottom: 2%; }
.pk-hero .h5 { width: 36%; right: 2%; bottom: 3%; }
.pk-hero-badge {
  position: absolute; left: 22px; top: 20px; z-index: 3; background: #fff;
  font-weight: 900; font-size: 15px; padding: 7px 16px; border-radius: 999px;
}

/* ---------- 내 기록 ---------- */
.pk-records { margin-top: 18px; background: #fff; border: 1px solid var(--pk-line); border-radius: 24px; padding: 20px 24px; }
.pk-records-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; margin-bottom: 12px; }
.pk-records-title { font-weight: 900; font-size: 18px; }
.pk-stats { display: flex; gap: 6px; flex-wrap: wrap; }
.pk-stat { font-size: 13px; font-weight: 700; padding: 3px 10px; border-radius: 999px; background: var(--pk-soft); color: var(--pk-deep); }
.pk-records-empty { color: var(--pk-mute); font-size: 14px; padding: 10px 0 4px; }
.pk-rec-list { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; }
.pk-rec-item {
  display: flex; align-items: center; gap: 12px; padding: 8px 10px; border-radius: 18px;
  background: var(--pk-bg); border: 1px solid var(--pk-line); min-width: 0;
}
.pk-rec-item img { width: 52px; height: 52px; flex-shrink: 0; }
.pk-rec-body { flex: 1; min-width: 0; }
.pk-rec-body b { display: block; font-size: 15px; font-weight: 900; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pk-rec-body span { display: block; font-size: 12.5px; color: var(--pk-mute); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pk-rec-del {
  width: 32px; height: 32px; flex-shrink: 0; border: 0; border-radius: 10px; background: transparent;
  color: #C8A9B4; font-size: 18px; line-height: 1;
}
.pk-rec-del:hover { background: #FFE6EC; color: var(--pk-deep); }

/* ---------- 대결 화면 (넓을 때: 왼쪽 · 오른쪽 반반) ---------- */
.pk-match {
  position: relative; display: flex; overflow: hidden; border-radius: 30px;
  height: clamp(520px, calc(100vh - 230px), 760px);
}
.pk-side {
  flex: 1; border: 0; position: relative; display: flex; flex-direction: column;
  align-items: center; justify-content: center; gap: 10px; padding: 20px; min-width: 0;
  transition: filter 0.2s, transform 0.2s;
}
.pk-side-a { background: linear-gradient(160deg, var(--pk-pink1), var(--pk-pink2)); }
.pk-side-b { background: linear-gradient(160deg, var(--pk-blue1), var(--pk-blue2)); }
.pk-side > img {
  width: min(340px, 34cqw, 46vh); height: auto;
  filter: drop-shadow(0 16px 18px rgba(0, 0, 0, 0.16)); transition: transform 0.2s;
}
.pk-side:hover > img { transform: scale(1.04); }
.pk-name {
  background: #fff; border-radius: 999px; padding: 8px 30px; font-size: 28px; font-weight: 900;
  box-shadow: 0 6px 16px rgba(0, 0, 0, 0.08); text-align: center; max-width: 100%;
}
.pk-tags { display: flex; gap: 6px; flex-wrap: wrap; justify-content: center; }
.pk-tag { font-size: 13px; font-weight: 700; padding: 3px 11px; border-radius: 999px; background: rgba(255, 255, 255, 0.88); color: #3A2E2A; }
.pk-check {
  position: absolute; top: 26px; left: 26px; width: 50px; height: 50px; border-radius: 50%;
  background: var(--pk-main); color: #fff; font-weight: 900; font-size: 24px;
  display: none; align-items: center; justify-content: center; box-shadow: 0 0 0 5px #fff;
}
.pk-side-b .pk-check { left: auto; right: 26px; }   /* 오른쪽 카드는 오른쪽 위에 (가운데 질문 글과 안 겹치게) */
.pk-side.picked .pk-check { display: flex; }
.pk-side.picked > img { transform: scale(1.08); }
.pk-side.lost { filter: grayscale(0.7) brightness(0.92); }

.pk-vs {
  position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%);
  width: 90px; height: 90px; border-radius: 50%; background: var(--pk-ink); color: #fff;
  font-weight: 900; font-size: 30px; display: flex; align-items: center; justify-content: center;
  border: 6px solid #fff; pointer-events: none;
}
.pk-question {
  position: absolute; top: 22px; left: 50%; transform: translateX(-50%); background: #fff;
  border-radius: 999px; padding: 8px 22px; font-weight: 900; font-size: 17px; white-space: nowrap;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.06); pointer-events: none;
}
.pk-hint {
  position: absolute; bottom: 52px; left: 50%; transform: translateX(-50%); font-size: 13px; color: #5B4A52;
  background: rgba(255, 255, 255, 0.75); padding: 4px 12px; border-radius: 999px; white-space: nowrap; pointer-events: none;
}
.pk-dots { position: absolute; bottom: 22px; left: 50%; transform: translateX(-50%); display: flex; gap: 6px; pointer-events: none; }
.pk-dots i { width: 22px; height: 8px; border-radius: 4px; background: rgba(255, 255, 255, 0.75); }
.pk-dots i.done { background: var(--pk-ink); }
.pk-dots i.now { background: var(--pk-main); width: 36px; }
.pk-dots.many i { width: 12px; }
.pk-dots.many i.now { width: 22px; }
.pk-undo {
  position: absolute; right: 20px; bottom: 16px; border: 0; background: rgba(255, 255, 255, 0.85);
  border-radius: 999px; padding: 6px 14px; font-size: 13px; font-weight: 700;
}
.pk-undo:disabled { opacity: 0; pointer-events: none; }
.pk-hud { display: none; }

.pk-toast {
  position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); z-index: 5;
  background: var(--pk-main); color: #fff; font-size: 32px; font-weight: 900; padding: 16px 38px;
  border-radius: 24px; box-shadow: 0 10px 30px rgba(196, 42, 92, 0.35); white-space: nowrap;
  animation: pk-pop 0.25s ease-out; pointer-events: none;
}
@keyframes pk-pop { from { transform: translate(-50%, -50%) scale(0.8); opacity: 0; } }

/* ---------- 결과 화면 (넓을 때: 왼쪽 우승 카드 · 오른쪽 분석) ---------- */
.pk-result { display: grid; grid-template-columns: 380px 1fr; gap: 20px; }
.pk-win {
  border-radius: 30px; background: linear-gradient(165deg, #FF6A97, #DB2E66); color: #fff;
  text-align: center; padding: 28px 22px 22px; display: flex; flex-direction: column; align-items: center;
}
.pk-win-label { font-weight: 700; font-size: 17px; }
.pk-win-img {
  margin: 14px 0 6px; width: 250px; height: 250px; background: rgba(255, 255, 255, 0.2);
  border-radius: 54px; display: flex; align-items: center; justify-content: center;
}
.pk-win-img img { width: 228px; height: auto; }
.pk-win-name { font-size: 50px; font-weight: 900; letter-spacing: -0.04em; line-height: 1.1; word-break: keep-all; }
.pk-win-sub { font-size: 15px; margin-top: 6px; }
.pk-win-films { margin-top: 10px; background: rgba(255, 255, 255, 0.22); border-radius: 12px; padding: 6px 14px; font-size: 14px; font-weight: 700; }
.pk-win-type {
  margin-top: auto; background: #fff; color: var(--pk-ink); border-radius: 16px; padding: 12px 18px;
  font-weight: 900; font-size: 18px; width: 100%;
}
.pk-win-type b { color: var(--pk-main); }
.pk-win-type-desc { font-weight: 500; font-size: 14px; color: var(--pk-mute); }
.pk-win-spacer { height: 16px; flex-shrink: 0; }

.pk-detail { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
.pk-box { background: #fff; border: 1px solid var(--pk-line); border-radius: 24px; padding: 20px 24px; }
.pk-box-title { font-weight: 900; font-size: 18px; margin-bottom: 14px; }
.pk-box-title small { font-size: 13px; color: var(--pk-mute); font-weight: 500; margin-left: 4px; }

.pk-taste { display: grid; grid-template-columns: 1fr 1fr; gap: 14px 26px; }
.pk-taste-row { display: flex; align-items: center; gap: 10px; font-size: 15px; font-weight: 700; }
.pk-taste-row .t-name { width: 64px; }
.pk-taste-row .t-track { flex: 1; height: 12px; border-radius: 6px; background: #FCE6EE; overflow: hidden; }
.pk-taste-row .t-track i { display: block; height: 100%; background: var(--pk-main); border-radius: 6px; }
.pk-taste-row .t-val { width: 42px; text-align: right; font-weight: 900; }

.pk-recs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
.pk-rec { border: 1px solid var(--pk-line); border-radius: 20px; text-align: center; padding: 10px 8px 14px; background: var(--pk-bg); min-width: 0; }
.pk-rec img { width: 100%; max-width: 130px; height: auto; margin: 0 auto; }
.pk-rec-name { font-weight: 900; font-size: 16px; }
.pk-rec-tags { font-size: 12px; color: var(--pk-mute); margin: 2px 0; }
.pk-rec-titles { font-size: 12px; font-weight: 700; color: var(--pk-mute); line-height: 1.4; margin: 2px 0; }
.pk-rec-pct { font-weight: 900; color: var(--pk-main); font-size: 16px; }

.pk-bracket { display: flex; flex-direction: column; gap: 10px; }
.pk-b-row { display: flex; align-items: center; gap: 12px; }
.pk-b-label { width: 40px; flex-shrink: 0; font-size: 13px; font-weight: 900; color: var(--pk-mute); }
.pk-b-pairs { flex: 1; display: grid; grid-template-columns: repeat(var(--cm), auto); justify-content: center; gap: 5px; min-width: 0; }
.pk-b-pair { display: flex; gap: 2px; background: #FCE6EE; border-radius: 10px; padding: 3px; }
.pk-b-item { width: 30px; height: 30px; border-radius: 8px; background: #fff; display: flex; align-items: center; justify-content: center; }
.pk-b-item img { width: 27px; height: 27px; }
.pk-b-item.lose { opacity: 0.35; filter: grayscale(0.8); }
.pk-b-row.champ .pk-b-pair { background: var(--pk-main); padding: 4px; }
.pk-b-row.champ .pk-b-item { width: 46px; height: 46px; }
.pk-b-row.champ .pk-b-item img { width: 42px; height: 42px; }

.pk-save-note { font-size: 13.5px; font-weight: 700; color: var(--pk-mute); text-align: center; }
.pk-save-note.ok { color: #2E8B57; }
.pk-save-note.err { color: var(--pk-deep); }
.pk-save-note button { border: 0; background: none; color: var(--pk-main); font-weight: 900; text-decoration: underline; padding: 0 4px; }
.pk-result-btns { display: flex; gap: 12px; }
.pk-result-btns .pk-btn { flex: 1; }

/* ---------- 효과 (고를 때 '뿅!', 우승 별 꽃가루) ---------- */
.pk-fx-burst { position: absolute; width: 0; height: 0; pointer-events: none; z-index: 6; }
.pk-fx-ring {
  position: absolute; left: 0; top: 0; border-radius: 50%; border: 5px solid rgba(255, 255, 255, .95);
  transform: translate(-50%, -50%) scale(.2); opacity: 1; animation: pk-ring .55s ease-out forwards;
}
.pk-fx-spark { position: absolute; left: 0; top: 0; font-size: 22px; line-height: 1; transform: translate(-50%, -50%); animation: pk-spark .55s ease-out forwards; }
.pk-fx-pop {
  position: absolute; left: 0; top: 0; white-space: nowrap; font-weight: 900; font-size: 26px; color: #fff;
  background: var(--pk-main); border-radius: 999px; padding: 4px 16px; box-shadow: 0 5px 0 var(--pk-deep);
  animation: pk-fxpop .55s ease-out forwards;
}
.pk-fx-bounce { animation: pk-bounce .4s ease-out; }
@keyframes pk-ring { to { transform: translate(-50%, -50%) scale(1); opacity: 0; } }
@keyframes pk-spark { 70% { opacity: 1; } to { transform: translate(calc(-50% + var(--dx)), calc(-50% + var(--dy))) rotate(180deg); opacity: 0; } }
@keyframes pk-fxpop {
  0% { transform: translate(-10%, -40%) scale(.4); opacity: 0; }
  30% { transform: translate(-10%, -120%) scale(1.1); opacity: 1; }
  80% { transform: translate(-10%, -140%) scale(1); opacity: 1; }
  to { transform: translate(-10%, -160%) scale(1); opacity: 0; }
}
@keyframes pk-bounce { 0% { transform: scale(1); } 40% { transform: scale(1.18); } 100% { transform: scale(1.08); } }
.pk-confetti { position: fixed; inset: 0; pointer-events: none; z-index: 60; overflow: hidden; }
.pk-star {
  position: absolute; top: -40px;
  clip-path: polygon(50% 0%, 61% 35%, 98% 35%, 68% 57%, 79% 91%, 50% 70%, 21% 91%, 32% 57%, 2% 35%, 39% 35%);
  animation: pk-fall var(--t) linear var(--d) forwards;
}
@keyframes pk-fall {
  0% { transform: translate(0, 0) rotate(0deg); opacity: 1; }
  85% { opacity: 1; }
  100% { transform: translate(var(--sway), 110vh) rotate(var(--spin)); opacity: 0; }
}

/* ---------- 앱 영역이 좁을 때 (태블릿) ---------- */
@container pk (max-width: 860px) {
  .pk-home { grid-template-columns: 1fr; gap: 26px; padding: 30px 26px; }
  .pk-home-logo { font-size: 68px; }
  .pk-hero { height: 400px; order: -1; }
  .pk-result { grid-template-columns: 1fr; }
  .pk-win-img { width: 220px; height: 220px; border-radius: 48px; }
  .pk-win-img img { width: 200px; }
}

/* ---------- 휴대폰 ---------- */
@container pk (max-width: 640px) {
  .pk-btn:active, .pk-side:active { transform: scale(0.98); }

  .pk-home { padding: 22px 16px; gap: 14px; border-radius: 26px; }
  .pk-home-left { display: contents; }
  .pk-home-logo { font-size: 44px; text-align: center; order: -3; }
  .pk-home-sub { font-size: 14px; text-align: center; margin: -6px 0 0; order: -2; }
  .pk-hero { height: 210px; border-radius: 24px; order: -1; }
  .pk-hero-badge { font-size: 12px; left: 14px; top: 12px; padding: 4px 10px; }
  .pk-label { margin: 4px 0 -4px; font-size: 14px; }
  .pk-cats { gap: 8px; }
  .pk-cat { padding: 8px 2px; font-size: 13px; border-radius: 16px; }
  .pk-cat-e { font-size: 24px; }
  .pk-btn-start { height: 56px; margin: 0; }
  .pk-start-note { margin-top: -6px; font-size: 13px; }

  .pk-records { padding: 16px; border-radius: 20px; }
  .pk-records-title { font-size: 16px; }
  .pk-rec-list { grid-template-columns: 1fr; }

  .pk-bar.in-match { display: none; }
  .pk-bar { padding: 8px 14px; border-radius: 14px; }
  .pk-bar .pk-logo { font-size: 18px; }
  .pk-bar-info { font-size: 12px; }

  .pk-match { flex-direction: column; height: calc(100dvh - 170px); min-height: 540px; border-radius: 24px; }
  .pk-side { gap: 6px; padding: 50px 12px 26px; min-height: 0; }
  .pk-side-b { padding: 28px 12px 44px; }
  .pk-side > img { width: min(200px, 52cqw, 22vh); }
  .pk-name { font-size: 22px; padding: 6px 20px; }
  .pk-tag { font-size: 12px; padding: 2px 9px; }
  .pk-check { top: 62px; left: auto; right: 18px; width: 40px; height: 40px; font-size: 19px; box-shadow: 0 0 0 4px #fff; }
  .pk-side-b .pk-check { top: 18px; }
  .pk-vs { width: 66px; height: 66px; font-size: 22px; border-width: 5px; }
  .pk-question, .pk-hint { display: none; }
  .pk-hud {
    display: flex; position: absolute; top: 0; left: 0; right: 0; z-index: 4; padding: 12px 14px;
    justify-content: space-between; pointer-events: none;
  }
  .pk-pill { background: #fff; border-radius: 999px; padding: 5px 14px; font-weight: 900; font-size: 13px; }
  .pk-pill.pk-logo { font-size: 15px; }
  .pk-dots { bottom: 16px; gap: 5px; }
  .pk-dots i { width: 18px; height: 6px; }
  .pk-dots i.now { width: 30px; }
  .pk-dots.many { gap: 4px; }
  .pk-dots.many i { width: 8px; }
  .pk-dots.many i.now { width: 16px; }
  .pk-undo { right: 12px; bottom: 30px; padding: 4px 10px; font-size: 12px; }
  .pk-toast { font-size: 24px; padding: 12px 26px; }
  .pk-fx-spark { font-size: 16px; }
  .pk-fx-pop { font-size: 18px; padding: 3px 12px; }

  .pk-result { gap: 0; }
  .pk-win { border-radius: 26px; padding: 22px 16px 18px; }
  .pk-win-label { font-size: 14px; }
  .pk-win-img { width: 170px; height: 170px; border-radius: 40px; margin: 8px 0 4px; }
  .pk-win-img img { width: 155px; }
  .pk-win-name { font-size: 36px; }
  .pk-win-sub { font-size: 13px; }
  .pk-win-type { margin-top: 14px; font-size: 15px; padding: 10px 14px; }
  .pk-win-type-desc { font-size: 12px; }
  .pk-win-spacer { display: none; }
  .pk-detail { padding-top: 14px; gap: 12px; }
  .pk-box { border-radius: 20px; padding: 16px; }
  .pk-box-title { font-size: 15px; margin-bottom: 10px; }
  .pk-box-title small { display: block; margin: 2px 0 0; font-size: 12px; }

  .pk-taste { display: flex; flex-wrap: wrap; gap: 7px; }
  .pk-taste-row { background: #fff; border: 1.5px solid var(--pk-line); border-radius: 14px; padding: 5px 11px; font-size: 13.5px; gap: 4px; }
  .pk-taste-row .t-name { width: auto; }
  .pk-taste-row .t-track { display: none; }
  .pk-taste-row .t-val { width: auto; color: var(--pk-main); }
  .pk-taste-row:first-child { background: var(--pk-main); border-color: var(--pk-main); color: #fff; }
  .pk-taste-row:first-child .t-val { color: #fff; }

  .pk-recs { gap: 8px; }
  .pk-rec { border-radius: 16px; padding: 6px 4px 10px; }
  .pk-rec-name { font-size: 14px; }
  .pk-rec-tags { display: none; }
  .pk-rec-pct { font-size: 13px; }
  .pk-b-row { gap: 6px; }
  .pk-b-label { width: 30px; font-size: 11px; }
  .pk-b-pairs { gap: 4px; }
  .pk-b-pair { padding: 2px; border-radius: 8px; }
  .pk-b-item { width: 22px; height: 22px; border-radius: 6px; }
  .pk-b-item img { width: 20px; height: 20px; }
  .pk-result-btns { gap: 10px; }
  .pk-result-btns .pk-btn { height: 50px; font-size: 15px; }
}

@container pk (max-width: 360px) {
  .pk-b-label { width: 26px; font-size: 10px; }
  .pk-b-item { width: 18px; height: 18px; border-radius: 5px; }
  .pk-b-item img { width: 16px; height: 16px; }
  .pk-b-row.champ .pk-b-item { width: 38px; height: 38px; }
  .pk-b-row.champ .pk-b-item img { width: 34px; height: 34px; }
}

@media (prefers-reduced-motion: reduce) {
  .pk-fx-burst, .pk-confetti { display: none; }
  .pk-fx-bounce, .pk-toast { animation: none; }
}
`;
