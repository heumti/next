// =========================================================
// BuddyTrip 꾸미기 (텐저린)
// 다른 서비스 화면에 영향을 주지 않도록 모든 이름 앞에 bt- 를 붙이고,
// .bt 안에서만 적용돼요. 화면 너비는 포털 안의 앱 영역 너비(@container)로 판단해요.
// 저절로 계속 움직이는 효과는 넣지 않아요 (눌렀을 때 한 번만).
// =========================================================

export const BT_CSS = `
.bt {
  --pri: #FF8A00;
  --deep: #E36F00;
  --dark: #7A3A00;
  --soft: #FFEBD2;
  --light: #FFC27A;
  --bg: #FFF9F2;
  --line: #F6E0C6;
  --mute: #A88A6E;
  --faint: #D0B79E;
  --ink: #2E1C0C;
  --grad: linear-gradient(135deg, #FF8A00, #FFB347);
  --shadow: 0 4px 14px rgba(122, 58, 0, .08);
  container-type: inline-size;
  container-name: bt;
  position: relative;
  color: var(--ink);
  background: var(--bg);
  border-radius: 24px;
  border: 1px solid var(--line);
  font-family: "Pretendard", "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", sans-serif;
  font-size: 15px;
  line-height: 1.5;
  letter-spacing: -0.025em;
  min-height: 72vh;
  overflow: hidden;
  -webkit-tap-highlight-color: transparent;
}
.bt.bt-layer { container-type: normal; border: 0; border-radius: 0; min-height: 0; background: none; overflow: visible; position: static; }
:where(.bt) *, :where(.bt) *::before, :where(.bt) *::after { box-sizing: border-box; }
:where(.bt) :where(p, h1, h2, h3, h4, ul) { margin: 0; padding: 0; }
:where(.bt) button { font: inherit; color: inherit; background: none; border: 0; cursor: pointer; padding: 0; }
:where(.bt) input, :where(.bt) select, :where(.bt) textarea { font: inherit; color: var(--ink); }
.bt a { color: inherit; text-decoration: none; }
.bt [role="button"] { cursor: pointer; }
.bt-paw { width: 1em; height: 1em; color: var(--pri); display: inline-block; vertical-align: -0.1em; transform: rotate(-15deg); }

/* ---------- 위쪽 메뉴 ---------- */
.bt-tabs {
  position: sticky; top: 0; z-index: 600;
  display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
  padding: 12px 16px;
  background: rgba(255, 255, 255, .95); backdrop-filter: blur(10px);
  border-bottom: 1px solid var(--line);
}
.bt-logo { display: flex; align-items: center; gap: 7px; font-size: 19px; font-weight: 900; color: var(--deep); }
.bt-logo .bt-paw { width: 20px; height: 20px; }
.bt-tab-row { display: flex; gap: 2px; padding: 4px; background: #FFF1DF; border-radius: 14px; overflow-x: auto; scrollbar-width: none; }
.bt-tab-row::-webkit-scrollbar { display: none; }
.bt-tab-row button { display: flex; align-items: center; gap: 6px; padding: 8px 12px; border-radius: 11px; font-size: 13.5px; font-weight: 700; color: var(--mute); white-space: nowrap; }
.bt-tab-row button svg { width: 17px; height: 17px; flex-shrink: 0; }
.bt-tab-row button.on { background: #fff; color: var(--deep); font-weight: 900; box-shadow: 0 2px 8px rgba(122, 58, 0, .1); }
.bt-main { padding: 0 0 36px; }
.bt-main.enter { animation: btPageIn .32s ease-out; }
@keyframes btPageIn { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: none; } }
@container bt (max-width: 560px) {
  .bt-tab-row { width: 100%; }
  .bt-tab-row button { flex: 1; justify-content: center; padding: 8px 4px; font-size: 12.5px; }
  .bt-tab-row button svg { display: none; }
}

/* ---------- 공통 ---------- */
.bt-img { background: var(--soft) center / cover no-repeat; }
.bt-img.noimg { display: flex; align-items: center; justify-content: center; font-size: 30px; background: linear-gradient(135deg, #FFEBD2, #FFD19A); }
.bt-tg { display: inline-block; font-size: 11px; font-weight: 800; padding: 3px 9px; border-radius: 20px; background: var(--soft); color: var(--deep); }
.bt-sec { display: flex; justify-content: space-between; align-items: center; padding: 20px 20px 10px; font-size: 17px; font-weight: 900; }
.bt-sec a, .bt-sec button { font-size: 12.5px; color: var(--mute); font-weight: 700; }
.bt-chips { display: flex; gap: 7px; padding: 0 20px; overflow-x: auto; scrollbar-width: none; }
.bt-chips::-webkit-scrollbar { display: none; }
.bt-chip { flex-shrink: 0; font-size: 12.5px; font-weight: 800; padding: 7px 13px; border-radius: 18px; background: #fff; color: var(--mute); border: 1.5px solid var(--line); }
.bt .bt-chip.on { background: var(--ink); color: #fff; border-color: var(--ink); }
.bt-empty { margin: 4px 20px 10px; padding: 22px 16px; text-align: center; color: var(--mute); font-size: 13.5px; line-height: 1.6; background: #fff; border-radius: 20px; }
.bt-empty b { color: var(--dark); display: block; font-size: 15px; margin-bottom: 4px; }
.bt-notice { margin: 12px 20px 0; padding: 11px 14px; border-radius: 16px; background: var(--soft); color: var(--dark); font-size: 12.5px; font-weight: 700; display: flex; align-items: center; gap: 8px; }
.bt-notice button { margin-left: auto; background: var(--pri); color: #fff; font-size: 12px; font-weight: 900; padding: 6px 10px; border-radius: 10px; flex-shrink: 0; }
.bt-skel { background: linear-gradient(90deg, #FDEBD6, #FFF9F2, #FDEBD6); background-size: 200% 100%; animation: btSk 1.2s infinite; }
@keyframes btSk { to { background-position: -200% 0; } }
.bt-more { display: block; margin: 6px 20px 0; width: calc(100% - 40px); padding: 12px 0; border-radius: 16px; background: #fff; color: var(--deep); font-size: 13px; font-weight: 900; box-shadow: var(--shadow); }
.bt-pop { animation: btPop .4s ease-out; }
@keyframes btPop { 0% { transform: scale(1); } 40% { transform: scale(1.45); } 100% { transform: scale(1); } }

/* 검색창 */
.bt-srch { margin: 14px 20px 0; background: #fff; border-radius: 18px; display: flex; align-items: center; gap: 6px; padding: 5px 6px 5px 14px; box-shadow: var(--shadow); }
.bt-srch input { flex: 1; border: 0; outline: 0; font-size: 14px; min-width: 0; padding: 8px 0; background: none; }
.bt-srch input::placeholder { color: var(--mute); }
.bt .bt-srch button { background: var(--pri); color: #fff; font-size: 12.5px; font-weight: 900; padding: 8px 13px; border-radius: 13px; }

/* ---------- 홈 ---------- */
.bt-greet { padding: 18px 20px 0; font-size: 25px; font-weight: 900; line-height: 1.32; }
.bt-greet em { font-style: normal; color: var(--pri); }
.bt-talk { margin: 14px 20px 0; display: flex; gap: 10px; align-items: flex-end; }
.bt-talk .ic { width: 54px; height: 54px; border-radius: 18px; background: var(--grad); display: flex; align-items: center; justify-content: center; font-size: 27px; flex-shrink: 0; box-shadow: var(--shadow); }
.bt-bubble { flex: 1; background: #fff; color: var(--ink); border-radius: 20px 20px 20px 6px; padding: 12px 14px; box-shadow: var(--shadow); animation: btBubble .45s cubic-bezier(.2, 1.4, .4, 1) both; transform-origin: 0 100%; }
.bt-bubble b { font-size: 15px; font-weight: 900; display: block; line-height: 1.4; }
.bt-bubble b em { font-style: normal; color: var(--pri); }
.bt-bubble small { font-size: 11.5px; color: var(--mute); display: block; margin-top: 3px; }
.bt .bt-bubble button { margin-top: 8px; background: var(--soft); color: var(--deep); font-size: 12px; font-weight: 900; padding: 6px 10px; border-radius: 11px; }
@keyframes btBubble { from { transform: scale(.6); opacity: 0; } to { transform: none; opacity: 1; } }

.bt-regions { display: flex; gap: 12px; padding: 0 20px 4px; overflow-x: auto; scrollbar-width: none; }
.bt-regions::-webkit-scrollbar { display: none; }
.bt-rg { flex-shrink: 0; width: 64px; text-align: center; font-size: 12px; font-weight: 800; }
.bt-rg i { display: flex; width: 64px; height: 64px; border-radius: 22px; margin-bottom: 6px; align-items: center; justify-content: center; font-style: normal; font-size: 27px; background: #fff; box-shadow: var(--shadow); transition: transform .15s; }

.bt-hs { display: flex; gap: 12px; padding: 0 20px 6px; overflow-x: auto; scroll-snap-type: x mandatory; scrollbar-width: none; }
.bt-hs::-webkit-scrollbar { display: none; }
.bt-hc { width: 168px; flex-shrink: 0; background: #fff; border-radius: 22px; overflow: hidden; box-shadow: var(--shadow); scroll-snap-align: start; display: block; text-align: left; }
.bt-hc .bt-img { height: 112px; position: relative; }
.bt-hc .t { padding: 9px 12px 12px; }
.bt-hc b { font-size: 14px; font-weight: 900; display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.bt-hc small { font-size: 11.5px; color: var(--mute); display: block; margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.bt-dist { position: absolute; left: 8px; bottom: 8px; background: rgba(255, 255, 255, .94); color: var(--deep); font-size: 10.5px; font-weight: 900; padding: 3px 8px; border-radius: 9px; }
.bt .bt-heart {
  position: absolute; top: 8px; right: 8px; width: 30px; height: 30px; border-radius: 50%;
  background: rgba(255, 255, 255, .95); color: var(--pri); font-size: 14px; display: flex; align-items: center; justify-content: center; z-index: 3;
}

.bt-banner { margin: 18px 20px 0; border-radius: 22px; background: var(--grad); color: #fff; padding: 15px 16px; display: flex; align-items: center; gap: 12px; width: calc(100% - 40px); text-align: left; }
.bt-banner b { font-size: 15px; font-weight: 900; display: block; }
.bt-banner small { font-size: 11.5px; opacity: .92; }
.bt-banner .go { margin-left: auto; width: 34px; height: 34px; border-radius: 50%; background: #fff; color: var(--deep); display: flex; align-items: center; justify-content: center; font-weight: 900; flex-shrink: 0; }
.bt-banner .ic { font-size: 28px; }

/* 세로 목록 한 줄 */
.bt-ln { display: flex; gap: 12px; align-items: center; margin: 0 20px 10px; background: #fff; border-radius: 18px; padding: 9px; box-shadow: 0 2px 8px rgba(122, 58, 0, .05); text-align: left; }
.bt-ln .bt-img { width: 58px; height: 58px; border-radius: 14px; flex-shrink: 0; }
.bt-ln .bt-img.noimg { font-size: 22px; }
.bt-ln .txt { flex: 1; min-width: 0; }
.bt-ln b { font-size: 14.5px; font-weight: 900; display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.bt-ln small { font-size: 12px; color: var(--mute); }
.bt-ln .r { display: flex; flex-direction: column; align-items: flex-end; gap: 5px; flex-shrink: 0; }
.bt .bt-lk { color: var(--pri); font-size: 16px; }

/* 누르면 살짝 눌림 */
.bt-hc, .bt-ln, .bt-chip, .bt-banner, .bt-more, .bt-stop { transition: transform .15s; }
.bt-hc:active, .bt-ln:active, .bt-rg:active i, .bt-chip:active, .bt-banner:active, .bt-more:active { transform: scale(.96); }

/* ---------- 지역 화면 ---------- */
.bt-rhero { height: 210px; position: relative; background: var(--grad) center / cover; }
.bt-rhero::after { content: ""; position: absolute; inset: 0; background: linear-gradient(180deg, rgba(0, 0, 0, .05), rgba(70, 15, 5, .65)); }
.bt-rhero .t { position: absolute; left: 20px; bottom: 20px; color: #fff; z-index: 2; }
.bt-rhero .t small { font-size: 12px; font-weight: 800; opacity: .9; }
.bt-rhero .t b { font-size: 30px; font-weight: 900; display: block; }
.bt-rhero .t span { font-size: 12px; opacity: .92; }
.bt-rhero .emo { position: absolute; right: 22px; bottom: 18px; font-size: 54px; z-index: 2; }
.bt .bt-round { position: absolute; top: 16px; left: 16px; width: 38px; height: 38px; border-radius: 50%; background: rgba(255, 255, 255, .94); display: flex; align-items: center; justify-content: center; font-size: 20px; font-weight: 900; color: var(--dark); z-index: 3; }
.bt-tabsline { display: flex; gap: 18px; margin: 14px 20px 12px; border-bottom: 1.5px solid var(--line); overflow-x: auto; }
.bt-tabsline button { font-size: 13.5px; font-weight: 800; color: var(--mute); padding-bottom: 9px; flex-shrink: 0; }
.bt .bt-tabsline button.on { color: var(--ink); border-bottom: 2.5px solid var(--pri); margin-bottom: -1.5px; }

/* ---------- 지도 화면 ---------- */
.bt-mapwrap { position: relative; height: 74vh; min-height: 520px; }
.bt-map, .bt-cmap-in { position: absolute; inset: 0; z-index: 1; background: #FAF1E6; }
.bt .leaflet-tile-pane { filter: saturate(.7) brightness(1.03); }
.bt-mtop { position: absolute; top: 0; left: 0; right: 0; z-index: 500; background: var(--grad); padding: 14px 0; border-radius: 0 0 26px 26px; }
.bt-mtop .bt-srch { margin: 0 16px; }
.bt-mtop .bt-chips { margin-top: 10px; padding: 0 16px; }
.bt-mtop .bt-chip { background: rgba(255, 255, 255, .25); color: #fff; border: 0; }
.bt .bt-mtop .bt-chip.on { background: #fff; color: var(--deep); }
.bt .bt-here { position: absolute; z-index: 500; top: 134px; left: 50%; transform: translateX(-50%); background: #fff; color: var(--deep); font-size: 12.5px; font-weight: 900; padding: 9px 15px; border-radius: 20px; box-shadow: var(--shadow); white-space: nowrap; }
.bt .bt-me { position: absolute; z-index: 500; right: 16px; bottom: 140px; width: 44px; height: 44px; border-radius: 50%; background: #fff; font-size: 19px; box-shadow: var(--shadow); }
.bt-mcards { position: absolute; z-index: 500; left: 0; right: 0; bottom: 16px; display: flex; gap: 10px; padding: 0 16px; overflow-x: auto; scroll-snap-type: x mandatory; scrollbar-width: none; }
.bt-mcards::-webkit-scrollbar { display: none; }
.bt-mc { flex-shrink: 0; width: 250px; display: flex; background: #fff; border-radius: 20px; overflow: hidden; box-shadow: 0 6px 16px rgba(122, 58, 0, .18); scroll-snap-align: start; border: 2px solid transparent; text-align: left; }
.bt-mc.on { border-color: var(--pri); }
.bt-mc .bt-img { width: 84px; flex-shrink: 0; min-height: 84px; }
.bt-mc .t { padding: 10px 12px; min-width: 0; }
.bt-mc b { font-size: 14px; font-weight: 900; display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.bt-mc small { font-size: 11.5px; color: var(--mute); display: block; }
.bt-mc-empty { background: #fff; border-radius: 18px; padding: 14px 16px; font-size: 13px; color: var(--mute); box-shadow: var(--shadow); flex: 1; text-align: center; }
.bt-pin { width: 36px; height: 36px; border-radius: 50% 50% 50% 0; transform: rotate(-45deg); background: var(--pri, #FF8A00); border: 3px solid #fff; box-shadow: 0 3px 8px rgba(0, 0, 0, .22); display: flex; align-items: center; justify-content: center; }
.bt-pin span { transform: rotate(45deg); font-size: 15px; }
.bt-pin.t32 { background: #FFB347; }
.bt-pin.t39 { background: #7A3A00; }
.bt-pin.on { background: #E36F00; transform: rotate(-45deg) scale(1.2); }
.bt-me-dot { width: 18px; height: 18px; border-radius: 50%; background: #7A3A00; border: 3px solid #fff; box-shadow: 0 0 0 9px rgba(255, 138, 0, .22); }
.bt-npin { width: 30px; height: 30px; border-radius: 50%; background: #FF8A00; color: #fff; font-size: 13px; font-weight: 900; display: flex; align-items: center; justify-content: center; border: 3px solid #fff; box-shadow: 0 3px 8px rgba(0, 0, 0, .25); }

/* ---------- 장소 상세 ---------- */
.bt-gal { position: relative; height: 300px; }
.bt-gal .track { display: flex; height: 100%; overflow-x: auto; scroll-snap-type: x mandatory; scrollbar-width: none; }
.bt-gal .track::-webkit-scrollbar { display: none; }
.bt-gal .track .bt-img { flex: 0 0 100%; height: 100%; scroll-snap-align: start; }
.bt-gal .track .bt-img.noimg { font-size: 60px; }
.bt-gal .dots { position: absolute; bottom: 40px; left: 0; right: 0; display: flex; justify-content: center; gap: 5px; pointer-events: none; }
.bt-gal .dots i { width: 7px; height: 7px; border-radius: 4px; background: rgba(255, 255, 255, .6); transition: width .2s; }
.bt-gal .dots i.on { width: 18px; background: #fff; }
.bt .bt-gal .bt-heart { top: 16px; right: 16px; width: 38px; height: 38px; font-size: 17px; }
.bt-sheet { position: relative; margin-top: -28px; background: var(--bg); border-radius: 28px 28px 0 0; padding: 20px 20px 0; }
.bt-sheet h1 { font-size: 23px; font-weight: 900; margin-top: 7px; }
.bt-sheet .addr { font-size: 12.5px; color: var(--mute); margin-top: 3px; line-height: 1.5; }
.bt-sheet .addr a { color: var(--deep); font-weight: 800; }
.bt-qi { display: flex; gap: 7px; margin-top: 13px; }
.bt-qi span { flex: 1; background: #fff; border-radius: 16px; padding: 9px 4px; text-align: center; font-size: 11.5px; font-weight: 800; color: var(--dark); box-shadow: var(--shadow); }
.bt-qi span i { display: block; font-style: normal; font-size: 18px; margin-bottom: 2px; }
.bt-ptitle { font-size: 15px; font-weight: 900; margin: 18px 0 9px; }
.bt-ptiles { display: grid; grid-template-columns: 1fr 1fr; gap: 9px; }
.bt-ptile { background: #fff; border-radius: 18px; padding: 11px 12px; box-shadow: var(--shadow); }
.bt-ptile small { font-size: 11px; color: var(--mute); font-weight: 800; }
.bt-ptile b { font-size: 13px; font-weight: 900; display: block; margin-top: 5px; line-height: 1.4; word-break: keep-all; }
.bt-ptile.hl { background: var(--grad); color: #fff; }
.bt-ptile.hl small { color: #fff; opacity: .9; }
.bt-ptile.part { background: #FFF1D6; }
.bt-ptile.none b { color: #C7AD93; font-weight: 700; }
.bt-pbox { margin-top: 9px; background: #fff; border-radius: 18px; padding: 12px 13px; font-size: 12.5px; line-height: 1.65; color: #5A3F28; white-space: pre-line; box-shadow: var(--shadow); }
.bt-pbox b { display: block; color: var(--dark); font-size: 12.5px; margin-bottom: 3px; }
.bt-wxbox { display: flex; align-items: center; gap: 12px; margin-top: 12px; background: var(--soft); border-radius: 18px; padding: 12px 14px; }
.bt-wxbox i { font-style: normal; font-size: 28px; }
.bt-wxbox b { font-size: 14.5px; font-weight: 900; color: var(--dark); display: block; }
.bt-wxbox small { font-size: 12px; color: var(--mute); }
.bt-overview { font-size: 13px; line-height: 1.75; color: #5A3F28; white-space: pre-line; }
.bt-overview.short { display: -webkit-box; -webkit-line-clamp: 4; -webkit-box-orient: vertical; overflow: hidden; }
.bt .bt-morelink { font-size: 12.5px; font-weight: 800; color: var(--deep); margin-top: 4px; }
.bt-links { display: flex; gap: 8px; margin-top: 12px; }
.bt-links a { flex: 1; text-align: center; font-size: 12.5px; font-weight: 900; color: var(--deep); background: #fff; padding: 11px 0; border-radius: 14px; box-shadow: var(--shadow); }
.bt-dbtn { position: sticky; bottom: 16px; display: flex; gap: 7px; margin: 18px 16px 0; z-index: 10; }
.bt-dbtn button { height: 52px; border-radius: 18px; font-size: 13.5px; font-weight: 900; }
.bt .bt-dbtn .h { width: 52px; background: #fff; color: var(--pri); border: 1.5px solid var(--light); font-size: 18px; flex-shrink: 0; }
.bt .bt-dbtn .c { flex: 1; background: #fff; color: var(--deep); border: 1.5px solid var(--pri); }
.bt .bt-dbtn .v { flex: 1.25; background: var(--pri); color: #fff; box-shadow: 0 8px 18px rgba(255, 138, 0, .4); }
.bt .bt-dbtn .v.done { background: var(--ink); box-shadow: none; }

/* ---------- 코스 ---------- */
.bt-ctop { display: flex; align-items: center; justify-content: space-between; padding: 18px 20px 0; gap: 10px; }
.bt-ctop > b { font-size: 21px; font-weight: 900; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.bt-ctop .acts { display: flex; gap: 6px; flex-shrink: 0; }
.bt .bt-ctop .acts button { font-size: 12px; font-weight: 800; color: var(--deep); background: var(--soft); padding: 6px 11px; border-radius: 12px; }
.bt-ctabs { margin-top: 12px; }
.bt .bt-ctabs .bt-chip.add { color: var(--deep); border-style: dashed; }
.bt-cmap { margin: 14px 20px 0; height: 200px; border-radius: 24px; position: relative; overflow: hidden; box-shadow: var(--shadow); }
.bt-csum { display: flex; gap: 7px; margin: 10px 20px 0; }
.bt-csum div { flex: 1; background: #fff; border-radius: 16px; padding: 9px 0; text-align: center; box-shadow: var(--shadow); }
.bt-csum b { font-size: 15px; font-weight: 900; color: var(--deep); display: block; }
.bt-csum small { font-size: 10.5px; color: var(--mute); font-weight: 700; }
.bt-stops { padding: 12px 20px 0; }
.bt-stop { display: flex; gap: 10px; align-items: center; background: #fff; border-radius: 18px; padding: 9px; box-shadow: var(--shadow); }
.bt-stop .n { width: 26px; height: 26px; border-radius: 50%; background: var(--pri); color: #fff; font-size: 12px; font-weight: 900; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
.bt-stop .bt-img { width: 44px; height: 44px; border-radius: 12px; flex-shrink: 0; }
.bt-stop .bt-img.noimg { font-size: 18px; }
.bt-stop .txt { flex: 1; min-width: 0; text-align: left; }
.bt-stop b { font-size: 13.5px; font-weight: 900; display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.bt-stop small { font-size: 11px; color: var(--mute); }
.bt-stop .ord { display: flex; flex-direction: column; gap: 2px; flex-shrink: 0; }
.bt .bt-stop .ord button { width: 26px; height: 20px; border-radius: 6px; background: var(--bg); color: var(--mute); font-size: 10px; }
.bt .bt-stop .ord button:disabled { opacity: .35; cursor: default; }
.bt .bt-stop .rm { color: var(--faint); font-size: 16px; padding: 4px; flex-shrink: 0; }
.bt-leg { font-size: 11px; font-weight: 800; color: var(--mute); padding: 7px 0 7px 46px; position: relative; }
.bt-leg::before { content: ""; position: absolute; left: 21px; top: 0; bottom: 0; border-left: 2px dashed var(--light); }
.bt-newc { display: flex; gap: 6px; margin: 12px 20px 0; }
.bt-newc input { flex: 1; border: 1.5px solid var(--line); border-radius: 14px; padding: 10px 12px; font-size: 13.5px; outline: 0; min-width: 0; background: #fff; }
.bt .bt-newc button { background: var(--pri); color: #fff; font-size: 13px; font-weight: 900; padding: 0 14px; border-radius: 14px; }

/* 여행 준비물 */
.bt-ckwrap { margin-top: 18px; }
.bt-ckhead { display: flex; gap: 12px; align-items: center; background: var(--grad); color: #fff; border-radius: 24px; padding: 15px 16px; }
.bt-ckhead .ic { width: 50px; height: 50px; border-radius: 16px; background: #fff; display: flex; align-items: center; justify-content: center; font-size: 26px; flex-shrink: 0; }
.bt-ckhead b { font-size: 16px; font-weight: 900; display: block; }
.bt-ckhead small { font-size: 12px; opacity: .92; }
.bt-bar { height: 9px; background: rgba(255, 255, 255, .3); border-radius: 6px; margin-top: 8px; overflow: hidden; }
.bt-bar i { display: block; height: 100%; background: #fff; border-radius: 6px; transition: width .5s ease-out; }
.bt-packs { display: flex; gap: 6px; margin-top: 12px; flex-wrap: wrap; }
.bt .bt-packs button { font-size: 12px; font-weight: 800; padding: 6px 11px; border-radius: 14px; background: #fff; color: var(--mute); border: 1.5px solid var(--line); }
.bt-it { display: flex; align-items: center; gap: 10px; background: #fff; border-radius: 16px; padding: 11px 12px; margin-top: 7px; box-shadow: var(--shadow); font-size: 13.5px; font-weight: 800; }
.bt-it .cb { width: 23px; height: 23px; border-radius: 8px; border: 2px solid var(--line); flex-shrink: 0; display: flex; align-items: center; justify-content: center; color: #fff; font-size: 12px; transition: background .2s; }
.bt-it.done .cb { background: var(--pri); border-color: var(--pri); animation: btPop .35s; }
.bt-it.done .tx { color: #CCB49B; text-decoration: line-through; }
.bt-it .em { margin-left: auto; font-size: 17px; }
.bt .bt-it .x { color: var(--faint); font-size: 14px; padding: 2px 4px; }
.bt-ckadd { display: flex; gap: 6px; margin-top: 8px; }
.bt-ckadd input { flex: 1; border: 1.5px dashed var(--light); border-radius: 16px; padding: 11px 12px; font-size: 13px; outline: 0; min-width: 0; background: #fff; }
.bt .bt-ckadd button { background: var(--pri); color: #fff; font-size: 12.5px; font-weight: 900; padding: 0 14px; border-radius: 14px; }
.bt-ckdone { margin-top: 8px; text-align: center; font-size: 13px; font-weight: 900; color: var(--deep); background: var(--soft); border-radius: 14px; padding: 10px; animation: btPop .4s; }

/* ---------- 기록 ---------- */
.bt-rtop { background: var(--grad); color: #fff; padding: 22px 20px 46px; }
.bt-prof b { font-size: 19px; font-weight: 900; display: block; }
.bt-prof small { font-size: 12.5px; opacity: .95; }
.bt-stat { display: flex; margin: -28px 20px 0; background: #fff; border-radius: 20px; position: relative; box-shadow: 0 6px 16px rgba(122, 58, 0, .12); }
.bt-stat div { flex: 1; text-align: center; padding: 13px 0; }
.bt-stat b { font-size: 21px; font-weight: 900; color: var(--deep); display: block; }
.bt-stat small { font-size: 11px; color: var(--mute); font-weight: 700; }
.bt-cal { margin: 14px 20px 0; background: #fff; border-radius: 22px; padding: 13px 14px; box-shadow: var(--shadow); }
.bt-cal .h { display: flex; align-items: center; gap: 8px; margin-bottom: 9px; }
.bt-cal .h b { font-size: 14px; font-weight: 900; }
.bt .bt-cal .h button { width: 26px; height: 26px; border-radius: 9px; background: var(--bg); color: var(--mute); font-weight: 900; }
.bt-cal .h span { margin-left: auto; font-size: 11.5px; color: var(--mute); font-weight: 700; }
.bt-days { display: grid; grid-template-columns: repeat(7, 1fr); gap: 4px; text-align: center; font-size: 11px; font-weight: 700; color: #C2A78C; }
.bt-days div { height: 28px; display: flex; align-items: center; justify-content: center; border-radius: 9px; }
.bt-days .w { font-weight: 900; color: var(--mute); height: 20px; }
.bt-days .on { background: var(--pri); color: #fff; font-weight: 900; }
.bt-days .today { outline: 1.5px solid var(--light); }
.bt-rtabs { display: flex; gap: 5px; margin: 14px 20px 12px; background: #fff; border-radius: 18px; padding: 5px; }
.bt-rtabs button { flex: 1; text-align: center; font-size: 13.5px; font-weight: 800; padding: 10px 0; border-radius: 14px; color: var(--mute); }
.bt .bt-rtabs button.on { background: var(--pri); color: #fff; }
.bt-memo { margin: 0 20px 10px; background: #fff; border-radius: 20px; padding: 11px; display: flex; gap: 11px; box-shadow: var(--shadow); }
.bt-memo .ph { width: 76px; height: 76px; border-radius: 15px; flex-shrink: 0; position: relative; }
.bt-memo .ph.noimg { font-size: 26px; }
.bt-memo .ph span { position: absolute; right: 5px; bottom: 5px; background: rgba(0, 0, 0, .5); color: #fff; font-size: 9.5px; font-weight: 800; padding: 1px 6px; border-radius: 7px; }
.bt-memo .txt { flex: 1; min-width: 0; }
.bt-memo .top { display: flex; align-items: flex-start; gap: 6px; }
.bt-memo .top > div { flex: 1; min-width: 0; text-align: left; }
.bt-memo b { font-size: 14px; font-weight: 900; display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.bt-memo small { font-size: 11px; color: var(--mute); font-weight: 700; }
.bt .bt-memo .del { color: var(--faint); font-size: 15px; padding: 2px 4px; }
.bt-memo p { font-size: 12px; line-height: 1.5; color: #5A3F28; margin-top: 6px; background: var(--bg); border-radius: 10px; padding: 6px 9px; white-space: pre-line; word-break: break-all; }
.bt-memo .tools { display: flex; gap: 6px; margin-top: 7px; flex-wrap: wrap; }
.bt .bt-memo .tools button, .bt-memo .tools label { font-size: 11.5px; font-weight: 800; color: var(--deep); background: var(--soft); padding: 5px 9px; border-radius: 10px; cursor: pointer; }
.bt-memo .thumbs { display: flex; gap: 5px; margin-top: 7px; }
.bt-memo .thumbs img { width: 40px; height: 40px; border-radius: 9px; object-fit: cover; cursor: pointer; }
.bt-memo textarea { width: 100%; margin-top: 6px; border: 1.5px solid var(--line); border-radius: 12px; padding: 8px 10px; font-size: 12.5px; resize: none; outline: 0; }

/* ---------- 창 (코스 고르기 · 사진 크게 보기) ---------- */
.bt-dim { position: fixed; inset: 0; background: rgba(40, 10, 5, .45); z-index: 3000; display: flex; align-items: flex-end; justify-content: center; }
.bt-psheet { width: 100%; max-width: 480px; background: #fff; border-radius: 26px 26px 0 0; padding: 18px 20px 26px; max-height: 80vh; overflow-y: auto; color: var(--ink); }
.bt-psheet h3 { font-size: 17px; font-weight: 900; margin-bottom: 12px; }
.bt-psheet .opt { display: flex; align-items: center; justify-content: space-between; width: 100%; text-align: left; padding: 13px 14px; border-radius: 16px; background: var(--bg); margin-bottom: 8px; font-size: 14px; font-weight: 800; }
.bt-psheet .opt small { color: var(--mute); font-weight: 700; font-size: 12px; }
.bt-psheet .opt.in { background: var(--soft); color: var(--deep); }
.bt .bt-psheet .close { width: 100%; margin-top: 6px; padding: 12px 0; border-radius: 16px; background: var(--ink); color: #fff; font-weight: 900; }
.bt-viewer { position: fixed; inset: 0; background: rgba(0, 0, 0, .88); z-index: 3000; display: flex; align-items: center; justify-content: center; padding: 20px; }
.bt-viewer img { max-width: 100%; max-height: 80vh; border-radius: 14px; }
.bt .bt-viewer .x { position: absolute; top: 18px; right: 18px; width: 40px; height: 40px; border-radius: 50%; background: #fff; font-size: 18px; font-weight: 900; }
.bt .bt-viewer .delp { position: absolute; bottom: 24px; left: 50%; transform: translateX(-50%); background: #fff; padding: 9px 16px; border-radius: 20px; font-size: 13px; font-weight: 800; }

/* 알림 */
.bt-toast {
  position: fixed; left: 50%; bottom: 40px; transform: translateX(-50%); z-index: 4000;
  background: var(--ink); color: #fff; font-size: 13px; font-weight: 800; padding: 10px 18px; border-radius: 20px;
  pointer-events: none; white-space: nowrap; max-width: calc(100vw - 32px); overflow: hidden; text-overflow: ellipsis;
  animation: btToast .25s ease-out;
}
@keyframes btToast { from { opacity: 0; transform: translateX(-50%) translateY(20px); } to { opacity: 1; transform: translateX(-50%); } }

/* ---------- 처음 화면 · 프로필 ---------- */
.bt-onboard { position: relative; min-height: 72vh; padding-bottom: 24px; background: var(--grad); color: #fff; display: flex; flex-direction: column; align-items: center; overflow: hidden; animation: btFade .3s; }
.bt-onboard .blob { position: absolute; border-radius: 50%; background: rgba(255, 255, 255, .12); }
.bt-onboard .logo-box { margin-top: 56px; width: 132px; height: 132px; border-radius: 40px; background: rgba(255, 255, 255, .22); display: flex; align-items: center; justify-content: center; }
.bt-onboard .logo-box .bt-paw { width: 80px; height: 80px; color: #fff; }
.bt-onboard h1 { font-size: 32px; font-weight: 900; margin-top: 18px; display: flex; align-items: center; gap: 8px; }
.bt-onboard h1 .bt-paw { color: #fff; }
.bt-onboard p { font-size: 14px; opacity: .92; margin-top: 6px; text-align: center; line-height: 1.6; }
.bt-onboard form { position: relative; width: calc(100% - 32px); max-width: 448px; margin: 28px auto 0; background: #fff; color: var(--ink); border-radius: 28px; padding: 20px; animation: btSlide .45s .15s both; }
.bt-onboard form b { font-size: 16px; font-weight: 900; display: block; }
.bt-onboard form input { margin-top: 10px; width: 100%; border: 1.5px solid var(--line); border-radius: 14px; padding: 12px 14px; font-size: 15px; outline: 0; }
.bt-onboard form input:focus { border-color: var(--pri); }
.bt-onboard .sz { display: flex; gap: 6px; margin-top: 10px; }
.bt .bt-onboard .sz button { flex: 1; font-size: 12.5px; font-weight: 800; padding: 9px 0; border-radius: 12px; background: var(--bg); color: var(--mute); }
.bt .bt-onboard .sz button.on { background: var(--ink); color: #fff; }
.bt .bt-onboard .go { margin-top: 14px; width: 100%; background: var(--grad); color: #fff; padding: 14px 0; border-radius: 16px; font-weight: 900; font-size: 15px; }
.bt .bt-onboard .cancel { margin-top: 8px; width: 100%; padding: 10px 0; font-size: 14px; font-weight: 800; color: var(--mute); }
@keyframes btSlide { from { transform: translateY(60px); opacity: 0; } to { transform: none; opacity: 1; } }
@keyframes btFade { from { opacity: 0; } to { opacity: 1; } }

/* =========================================================
   넓은 화면 (앱 영역 820px 이상): 두 칸 배치
   ========================================================= */
@container bt (min-width: 820px) {
  .bt-main { padding: 24px 28px 40px; }
  .bt-main.full { padding: 0; }
  .bt-sec, .bt-chips, .bt-regions, .bt-hs, .bt-srch, .bt-greet, .bt-ln, .bt-empty, .bt-notice, .bt-banner, .bt-more,
  .bt-tabsline, .bt-ctop, .bt-cmap, .bt-csum, .bt-stops, .bt-newc, .bt-cal, .bt-rtabs, .bt-memo, .bt-talk { margin-left: 0; margin-right: 0; padding-left: 0; padding-right: 0; }
  .bt-more, .bt-banner { width: 100%; }
  .bt-ln, .bt-memo, .bt-empty, .bt-banner { padding-left: 12px; padding-right: 12px; }
  .bt-banner { padding: 18px; }

  .bt-head { background: var(--grad); border-radius: 30px; padding: 26px 36px 30px; color: #fff; }
  .bt-head .bt-greet { font-size: 32px; padding-top: 0; }
  .bt-head .bt-greet br { display: none; }
  .bt-head .bt-greet em { color: #FFF4D6; }
  .bt-head .bt-srch { max-width: 560px; }
  .bt-head .bt-talk { max-width: 620px; }
  .bt-head .bt-talk .ic { background: rgba(255, 255, 255, .25); box-shadow: none; }

  .bt-home-grid { display: grid; grid-template-columns: minmax(0, 1fr) 300px; gap: 28px; align-items: start; }
  .bt-regions { flex-wrap: wrap; overflow: visible; gap: 14px 12px; }
  .bt-hs { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 16px; overflow: visible; }
  .bt-hs > div:not(.bt-hc) { grid-column: 1 / -1; }
  .bt-hc { width: auto; transition: transform .15s, box-shadow .15s; }
  .bt-hc:hover, .bt-rg:hover i { transform: translateY(-3px); box-shadow: 0 10px 22px rgba(122, 58, 0, .14); }
  .bt-hc .bt-img { height: 140px; }
  .bt-ln:hover { box-shadow: 0 4px 14px rgba(122, 58, 0, .12); }
  .bt-grid2 { display: grid; grid-template-columns: 1fr 1fr; column-gap: 14px; }
  .bt-grid2 > .bt-empty { grid-column: 1 / -1; }

  .bt-narrow { max-width: 900px; margin: 0 auto; }
  .bt-rhero { height: 250px; border-radius: 30px; overflow: hidden; }

  .bt-mapwrap { height: 76vh; }
  .bt-mtop { left: 16px; right: auto; top: 16px; width: 360px; border-radius: 24px; }
  .bt .bt-here { top: 24px; left: calc(50% + 190px); }
  .bt .bt-me { bottom: 28px; right: 28px; }
  .bt-mcards { left: 16px; right: auto; top: 150px; bottom: 16px; width: 360px; flex-direction: column; overflow-x: hidden; overflow-y: auto; scroll-snap-type: none; padding: 0 4px 0 0; }
  .bt-mc { width: 100%; min-height: 92px; }
  .bt-mc-empty { flex: none; }

  .bt-gal { height: 400px; border-radius: 30px; overflow: hidden; }
  .bt-gal .dots { bottom: 48px; }
  .bt-sheet { margin-top: -36px; border-radius: 30px; padding: 26px 30px 6px; }
  .bt-ptiles { grid-template-columns: repeat(4, 1fr); }
  .bt-dbtn { margin: 18px 30px 0; }
  .bt .bt-dbtn .c, .bt .bt-dbtn .v { max-width: 260px; }

  .bt-course-grid { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr); gap: 26px; align-items: start; margin-top: 4px; }
  .bt-course-mapcol { position: sticky; top: 80px; }
  .bt-cmap { height: 400px; }
  .bt-stops { padding-top: 14px; }

  .bt-rtop { border-radius: 30px; padding: 28px 30px 50px; }
  .bt-stat { margin: -30px 30px 0; }
  .bt-record-grid { display: grid; grid-template-columns: 320px minmax(0, 1fr); gap: 26px; align-items: start; }
  .bt-record-grid .bt-cal { position: sticky; top: 80px; }
  .bt-rtabs { margin-top: 14px; }

  .bt-dim { align-items: center; }
  .bt-psheet { border-radius: 26px; }
}
`;
