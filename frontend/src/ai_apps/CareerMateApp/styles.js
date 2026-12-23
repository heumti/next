// =========================================================
// CareerMate 꾸미기 (카드형 · 진한 라벤더)
// 다른 서비스 화면에 영향을 주지 않도록 모든 이름 앞에 cm- 를 붙이고,
// .cm 안에서만 적용돼요. 화면 너비는 포털 안의 앱 영역 너비(@container)로 판단해요.
// =========================================================

export const CM_CSS = `
.cm {
  --cm-bg: #E9E0F8;
  --cm-card: #FFFFFF;
  --cm-line: #D9CCF2;
  --cm-main: #6A44D4;
  --cm-deep: #4B2FA6;
  --cm-soft: #F3EEFD;
  --cm-track: #DCD0F5;
  --cm-ink: #2B2620;
  --cm-mute: #6F6680;
  container-type: inline-size;
  container-name: cm;
  position: relative;
  background: var(--cm-bg);
  color: var(--cm-ink);
  border-radius: 24px;
  font-size: 16px;
  line-height: 1.55;
  min-height: 70vh;
  overflow: hidden;
  -webkit-tap-highlight-color: transparent;
}
:where(.cm) *, :where(.cm) *::before, :where(.cm) *::after { box-sizing: border-box; }
:where(.cm) :where(p, h1) { margin: 0; }
:where(.cm) button { font: inherit; color: inherit; cursor: pointer; }
.cm img { image-rendering: pixelated; }

/* 공통: 카드, 버튼 */
.cm-card { background: var(--cm-card); border: 1px solid var(--cm-line); border-radius: 20px; padding: 20px; }
.cm-card-title { font-size: 16px; font-weight: 900; margin-bottom: 12px !important; }
.cm-card-title small { font-size: 13px; font-weight: 500; color: var(--cm-mute); }
.cm-btn { height: 52px; padding: 0 26px; border-radius: 14px; font-size: 16px; font-weight: 700; border: 0; }
.cm-btn-main { background: var(--cm-main); color: #fff !important; box-shadow: 0 3px 0 var(--cm-deep); }
.cm-btn-main:hover { filter: brightness(1.08); }
.cm-btn-main:disabled { background: #C9BFE0; box-shadow: none; cursor: not-allowed; filter: none; }
.cm-btn-sub { background: #fff; border: 1px solid var(--cm-line); }
.cm-btn-sub:hover { background: var(--cm-soft); }
.cm-btn-small { height: 42px; font-size: 14px; width: 100%; margin-top: 10px; }
.cm-full { width: 100%; }

/* 위쪽 줄 */
.cm-topbar { position: sticky; top: 0; z-index: 10; height: 60px; display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 0 24px; background: #fff; border-bottom: 1px solid var(--cm-line); }
.cm-logo { font-size: 21px; font-weight: 900; }
.cm-logo b, .cm-home-title span { color: var(--cm-main); }
.cm-topbar-info { color: var(--cm-mute); font-size: 13.5px; text-align: right; }

/* 홈 */
.cm-home { display: flex; flex-direction: column; align-items: center; gap: 26px; padding: 48px 20px 40px; text-align: center; }
.cm-home-title { font-size: 72px; font-weight: 900; letter-spacing: -0.03em; line-height: 1; }
.cm-home-sub { color: var(--cm-mute); font-size: 15px; margin-top: -10px !important; }
.cm-char-grid { display: grid; grid-template-columns: repeat(6, 1fr); gap: 12px; width: 100%; max-width: 960px; }
.cm-char-card { background: #fff; border: 1px solid var(--cm-line); border-radius: 20px; padding: 12px 6px 14px; min-width: 0; }
.cm-char-card img { width: 100%; max-width: 112px; display: block; margin: 0 auto; }
.cm-char-card p { font-size: 14px; font-weight: 700; }
.cm-btn-start { width: 320px; max-width: 100%; height: 58px; font-size: 18px; }
.cm-note { color: var(--cm-mute); font-size: 13px; margin-top: -14px !important; }
.cm-history { width: 100%; max-width: 720px; text-align: left; }
.cm-rec-list { display: flex; flex-direction: column; gap: 6px; }
.cm-rec { display: flex; align-items: center; border: 1px solid #F1ECF8; border-radius: 14px; }
.cm-rec-open { flex: 1; min-width: 0; display: flex; align-items: center; gap: 12px; padding: 8px 10px; background: none; border: 0; text-align: left; border-radius: 14px; }
.cm-rec-open:hover { background: var(--cm-soft); }
.cm-rec-open img { width: 40px; height: 48px; object-fit: contain; flex-shrink: 0; }
.cm-rec-txt { display: flex; flex-direction: column; min-width: 0; }
.cm-rec-txt b { font-size: 16px; font-weight: 900; }
.cm-rec-txt small { font-size: 12px; color: var(--cm-mute); }
.cm-rec-job { margin-left: auto; font-size: 13px; font-weight: 700; color: var(--cm-main); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 40%; }
.cm-rec-del { width: 40px; height: 40px; background: none; border: 0; color: #B5ABC6; flex-shrink: 0; }
.cm-empty { color: var(--cm-mute); font-size: 14px; }
.cm-error { color: #C0392B; font-size: 13px; margin-bottom: 8px !important; }

/* 검사 */
.cm-test { display: flex; justify-content: center; padding: 30px 20px 40px; }
.cm-test-box { width: 100%; max-width: 720px; display: flex; flex-direction: column; gap: 18px; }
.cm-progress-head { display: flex; justify-content: space-between; font-weight: 700; }
.cm-progress-label { color: var(--cm-main); font-weight: 900; }
.cm-progress-count { color: var(--cm-mute); }
.cm-progress-bar { height: 10px; border-radius: 5px; background: var(--cm-track); overflow: hidden; margin-top: -8px; }
.cm-progress-bar i { display: block; height: 100%; background: var(--cm-main); border-radius: 5px; transition: width .3s; }
.cm-question { padding: 28px 34px; }
.cm-q-num { color: #9A90A8; font-weight: 700; font-size: 14px; margin-bottom: 8px !important; }
.cm-q-text { font-size: 26px; font-weight: 900; line-height: 1.4; margin-bottom: 20px !important; }
.cm-options { display: flex; flex-direction: column; gap: 9px; }
.cm-option { display: flex; align-items: center; gap: 14px; height: 54px; padding: 0 20px; border-radius: 14px; border: 1.5px solid var(--cm-line); background: #fff; font-size: 16px; text-align: left; }
.cm-option:hover { border-color: var(--cm-main); }
.cm-radio { width: 22px; height: 22px; border-radius: 50%; border: 2px solid #C4B5E8; flex-shrink: 0; }
.cm-num { width: 16px; color: #9A90A8; font-weight: 700; }
.cm-option.selected { border: 2px solid var(--cm-main); background: var(--cm-soft); color: var(--cm-deep); font-weight: 700; }
.cm-option.selected .cm-radio { border: 7px solid var(--cm-main); }
.cm-test-nav { display: flex; justify-content: space-between; align-items: center; gap: 10px; }
.cm-hint { color: var(--cm-mute); font-size: 13px; }

/* 결과 */
.cm-result { padding: 22px 24px 36px; }
.cm-result-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; max-width: 1280px; margin: 0 auto; }
.cm-col { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
.cm-type-card { text-align: center; background: linear-gradient(180deg, #fff, var(--cm-soft)); }
.cm-small-title { color: var(--cm-mute); font-size: 13px; font-weight: 700; }
.cm-type-card img { width: 130px; display: block; margin: 6px auto 0; }
.cm-type-name { font-size: 18px; font-weight: 700; }
.cm-type-name b { font-size: 32px; font-weight: 900; }
.cm-type-sub { font-size: 14px; font-weight: 700; margin-top: 4px !important; }
.cm-type-desc { color: var(--cm-mute); font-size: 14px; margin-top: 8px !important; }
.cm-score-bars { display: flex; flex-direction: column; gap: 9px; }
.cm-score-row { display: flex; align-items: center; gap: 10px; font-size: 14px; }
.cm-score-name { width: 52px; }
.cm-score-row.top .cm-score-name { font-weight: 900; }
.cm-track { flex: 1; height: 12px; border-radius: 6px; background: #F1ECF8; overflow: hidden; }
.cm-track i { display: block; height: 100%; border-radius: 6px; }
.cm-val { width: 40px; text-align: right; font-weight: 700; }
.cm-radar-card { text-align: center; flex: 1; display: flex; flex-direction: column; }
.cm-radar-box { flex: 1; display: flex; align-items: center; justify-content: center; }
.cm-radar { width: 100%; max-width: 420px; height: auto; font-family: inherit; }
.cm-job-hint { font-size: 12px; color: var(--cm-mute); margin: -8px 0 8px !important; }
.cm-job-list { display: flex; flex-direction: column; }
.cm-job { display: flex; align-items: center; gap: 10px; width: 100%; padding: 8px 6px; border: 0; border-top: 1px solid #F1ECF8; border-radius: 12px; background: none; text-align: left; }
.cm-job:first-child { border-top: 0; }
.cm-job:hover { background: var(--cm-soft); }
.cm-job-rank { width: 20px; font-weight: 900; color: var(--cm-main); flex-shrink: 0; }
.cm-job-img { width: 48px; height: 48px; border-radius: 12px; background: var(--cm-soft); overflow: hidden; display: flex; justify-content: center; flex-shrink: 0; }
.cm-job-img img { width: 46px; margin-top: 4px; }
.cm-job-info { flex: 1; min-width: 0; }
.cm-job-name { display: block; font-weight: 700; font-size: 15px; }
.cm-job-code { display: block; font-size: 12px; color: var(--cm-mute); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.cm-job-match { font-weight: 900; color: var(--cm-main); }
.cm-job-arrow { color: #B5ABC6; font-size: 20px; font-weight: 700; line-height: 1; }
.cm-result-btns { display: flex; gap: 10px; }
.cm-result-btns .cm-btn { flex: 1; padding: 0 10px; }

/* 직업 상세 창 */
.cm-modal { position: fixed; inset: 0; z-index: 1000; background: rgba(43, 38, 32, .45); display: flex; align-items: center; justify-content: center; padding: 16px; }
.cm-modal-box { position: relative; width: 100%; max-width: 440px; max-height: 92vh; overflow-y: auto; background: #fff; border-radius: 24px; padding: 26px 24px 22px; text-align: center; color: var(--cm-ink); animation: cmPop .18s ease-out; }
@keyframes cmPop { from { transform: scale(.96); opacity: 0; } to { transform: none; opacity: 1; } }
.cm-modal-close { position: absolute; top: 12px; right: 12px; width: 36px; height: 36px; border-radius: 50%; border: 0; background: var(--cm-soft); color: var(--cm-mute) !important; font-size: 16px; }
.cm-jm-img { width: 150px; height: 150px; margin: 0 auto 12px; border-radius: 28px; background: var(--cm-soft); display: flex; justify-content: center; overflow: hidden; }
.cm-jm-img img { width: 140px; margin-top: 10px; }
.cm-jm-code { display: flex; justify-content: center; gap: 6px; }
.cm-jm-code span { color: #fff; font-size: 12px; font-weight: 900; border-radius: 7px; padding: 2px 10px; }
.cm-jm-name { font-size: 26px; font-weight: 900; margin-top: 6px !important; }
.cm-jm-match { color: var(--cm-main); font-weight: 900; font-size: 15px; }
.cm-jm-section { text-align: left; margin-top: 16px; padding-top: 14px; border-top: 1px solid #F1ECF8; }
.cm-jm-title { font-size: 13px; font-weight: 900; color: var(--cm-mute); margin-bottom: 6px !important; }
.cm-jm-text { font-size: 15px; line-height: 1.7; }
.cm-jm-bars { display: flex; flex-direction: column; gap: 10px; }
.cm-jm-bar { display: flex; align-items: center; gap: 10px; font-size: 14px; }
.cm-jm-bar-name { width: 92px; font-weight: 900; line-height: 1.2; }
.cm-jm-bar-name small { display: block; font-size: 11px; font-weight: 500; color: var(--cm-mute); }
.cm-jm-ok { width: 100%; margin-top: 20px; }

/* 좁은 화면 (휴대폰) */
@container cm (max-width: 640px) {
  .cm { font-size: 15px; }
  .cm-topbar { height: 54px; padding: 0 16px; }
  .cm-logo { font-size: 19px; }
  .cm-topbar-info { font-size: 12px; }
  .cm-home { gap: 22px; padding: 32px 16px 28px; }
  .cm-home-title { font-size: 46px; }
  .cm-char-grid { grid-template-columns: repeat(3, 1fr); gap: 10px; }
  .cm-char-card { border-radius: 16px; padding: 10px 4px; }
  .cm-char-card img { max-width: 72px; }
  .cm-char-card p { font-size: 13px; }
  .cm-btn-start { width: 100%; }
  .cm-test { padding: 16px 14px 0; }
  .cm-test-box { gap: 14px; }
  .cm-question { padding: 22px 16px; border-radius: 18px; }
  .cm-q-text { font-size: 20px; margin-bottom: 18px !important; }
  .cm-option { height: 52px; padding: 0 14px; gap: 12px; font-size: 15px; }
  .cm-hint { display: none; }
  .cm-test-nav { position: sticky; bottom: 0; z-index: 5; margin: 0 -14px; background: #fff; border-top: 1px solid var(--cm-line); padding: 12px 14px; }
  .cm-test-nav .cm-btn:first-child { flex: 1; padding: 0 10px; }
  .cm-test-nav .cm-btn:last-child { flex: 2; }
  .cm-result { padding: 14px 14px 28px; }
  .cm-card { padding: 18px 16px; border-radius: 18px; }
  .cm-radar { max-width: 300px; }
  .cm-modal { align-items: flex-end; padding: 0; }
  .cm-modal-box { max-width: none; max-height: 88vh; border-radius: 24px 24px 0 0; padding: 24px 18px 18px; }
  .cm-jm-img { width: 120px; height: 120px; }
  .cm-jm-img img { width: 112px; }
  .cm-jm-name { font-size: 23px; }
}

/* 중간 화면: 2칸 */
@container cm (min-width: 720px) {
  .cm-result-grid { grid-template-columns: 1fr 1fr; }
  .cm-result-grid .cm-col:last-child { grid-column: 1 / -1; }
}
/* 넓은 화면: 3칸 */
@container cm (min-width: 1100px) {
  .cm-result-grid { grid-template-columns: 320px 1fr 330px; gap: 18px; }
  .cm-result-grid .cm-col:last-child { grid-column: auto; }
  .cm-radar { max-width: 520px; }
}
@media (prefers-reduced-motion: reduce) {
  .cm-modal-box { animation: none; }
  .cm-progress-bar i { transition: none; }
}
`;
