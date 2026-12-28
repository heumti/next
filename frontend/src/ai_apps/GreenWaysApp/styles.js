// =========================================================
// GreenWays 꾸미기 (민트 · 진한 초록)
// 다른 서비스 화면에 영향을 주지 않도록 모든 이름 앞에 gw- 를 붙이고,
// .gw 안에서만 적용돼요. 화면 너비는 포털 안의 앱 영역 너비(@container)로 판단해요.
// =========================================================

export const GW_CSS = `
.gw {
  --gw-pri: #21B989;
  --gw-deep: #138A65;
  --gw-dark: #0B4D3A;
  --gw-forest: #06281F;
  --gw-soft: #DDF7EE;
  --gw-light: #45E0B0;
  --gw-ink: #15241E;
  --gw-mute: #7C8C85;
  --gw-line: #E4EDE8;
  --gw-bg: #F2F8F5;
  container-type: inline-size;
  container-name: gw;
  position: relative;
  color: var(--gw-ink);
  background: var(--gw-bg);
  border-radius: 24px;
  line-height: 1.5;
  font-size: 15px;
  letter-spacing: -0.02em;
  -webkit-tap-highlight-color: transparent;
  min-height: 70vh;
  overflow: hidden;
}
:where(.gw) *, :where(.gw) *::before, :where(.gw) *::after { box-sizing: border-box; }
:where(.gw) :where(p, h1, h2, h3, h4, ul) { margin: 0; padding: 0; }
:where(.gw) button { font: inherit; color: inherit; background: none; border: 0; cursor: pointer; padding: 0; }
:where(.gw) input { font: inherit; }
.gw svg { display: block; flex-shrink: 0; }

/* ---------- 위쪽 메뉴 ---------- */
.gw-tabs {
  position: sticky; top: 0; z-index: 20;
  display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
  padding: 12px 16px;
  background: rgba(255, 255, 255, .92); backdrop-filter: blur(12px);
  border-bottom: 1px solid var(--gw-line);
}
.gw-logo { display: flex; align-items: center; gap: 8px; font-size: 19px; font-weight: 900; color: var(--gw-dark); }
.gw-leaf { width: 32px; height: 32px; border-radius: 11px; display: inline-flex; align-items: center; justify-content: center; background: linear-gradient(135deg, var(--gw-light), var(--gw-pri)); font-size: 16px; }
.gw-tab-row { display: flex; gap: 2px; padding: 4px; background: #EEF5F1; border-radius: 14px; overflow-x: auto; scrollbar-width: none; }
.gw-tab-row::-webkit-scrollbar { display: none; }
.gw-tab-row button { display: flex; align-items: center; gap: 6px; padding: 8px 12px; border-radius: 11px; font-size: 13.5px; font-weight: 700; color: #6F8178; white-space: nowrap; }
.gw-tab-row button.on { background: #fff; color: var(--gw-deep); font-weight: 900; box-shadow: 0 2px 8px rgba(11, 77, 58, .1); }
.gw-main { padding: 16px 16px 40px; }

/* ---------- 홈 ---------- */
.gw-search { display: flex; align-items: center; gap: 10px; height: 50px; padding: 0 16px; background: #fff; border: 1px solid var(--gw-line); border-radius: 16px; color: var(--gw-mute); }
.gw-search input { flex: 1; min-width: 0; border: 0; outline: 0; background: none; font-size: 15px; color: var(--gw-ink); }
.gw-search-x { color: var(--gw-mute); }
.gw-info { display: flex; align-items: flex-start; gap: 8px; margin-top: 10px; padding: 11px 14px; background: #FFF8E6; border: 1px solid #F3DDA5; border-radius: 14px; color: #6B4E00; }
.gw-info p { margin: 0; font-size: 13.5px; line-height: 1.6; }
.gw-info b { color: #4A3600; }
.gw-info-ic { flex: none; line-height: 1.6; }
.gw-seg { display: flex; gap: 8px; margin-top: 12px; }
.gw-seg button { flex: 1; display: flex; align-items: center; justify-content: center; gap: 7px; height: 48px; border-radius: 14px; background: #fff; border: 1px solid var(--gw-line); font-size: 15px; font-weight: 800; color: var(--gw-mute); }
.gw-seg button.on { background: var(--gw-soft); border-color: #BDEBD9; color: var(--gw-deep); }
.gw-themes { display: flex; gap: 8px; margin-top: 12px; overflow-x: auto; scrollbar-width: none; padding-bottom: 2px; }
.gw-themes::-webkit-scrollbar { display: none; }
.gw-themes button { display: flex; align-items: center; gap: 6px; padding: 8px 14px; border-radius: 999px; background: #fff; border: 1px solid var(--gw-line); font-size: 13.5px; font-weight: 700; white-space: nowrap; }
.gw-themes button.on { background: var(--gw-forest); border-color: var(--gw-forest); color: #fff; }

/* 내 주변 길 */
.gw-near { margin-top: 16px; padding: 16px 0 16px 16px; border-radius: 22px; color: #fff; overflow: hidden; background: radial-gradient(120% 90% at 90% 0%, #0F5A43 0%, var(--gw-forest) 65%); }
.gw-near-head { display: flex; align-items: center; justify-content: space-between; padding-right: 16px; }
.gw-near-head b { font-size: 16px; font-weight: 900; }
.gw-near-again { font-size: 12px; font-weight: 800; color: var(--gw-light) !important; background: rgba(255, 255, 255, .08) !important; border: 1px solid rgba(255, 255, 255, .14) !important; padding: 5px 11px !important; border-radius: 999px; }
.gw-near-desc { font-size: 13px; color: #9CC9B8; margin-top: 6px !important; padding-right: 16px !important; line-height: 1.5; }
.gw-near-find { margin-top: 12px; display: inline-flex; align-items: center; gap: 6px; font-size: 14px; font-weight: 900; color: var(--gw-forest) !important; background: var(--gw-light) !important; padding: 11px 18px !important; border-radius: 999px; }
.gw-near-find:disabled { opacity: .7; cursor: default; }
.gw-near-safe { font-size: 11.5px; color: #7FA696; margin-top: 10px !important; }
.gw-near-scroll { display: flex; gap: 10px; margin-top: 12px; padding-right: 16px; overflow-x: auto; scroll-snap-type: x mandatory; scrollbar-width: none; }
.gw-near-scroll::-webkit-scrollbar { display: none; }
.gw-near-card { width: 160px; flex-shrink: 0; scroll-snap-align: start; background: #fff !important; border-radius: 16px; overflow: hidden; color: var(--gw-ink) !important; text-align: left; }
.gw-near-pic { position: relative; height: 92px; }
.gw-near-pic.nophoto::after { display: none; }
.gw-near-bd { padding: 8px 10px 10px; }
.gw-near-bd h4 { font-size: 13.5px; font-weight: 900; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.gw-near-bd p { font-size: 11px; color: var(--gw-mute); margin-top: 2px !important; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.gw-dist { position: absolute; left: 8px; top: 8px; z-index: 1; font-size: 11.5px; font-weight: 900; color: #fff; background: var(--gw-pri); padding: 3px 9px; border-radius: 999px; box-shadow: 0 2px 6px rgba(6, 40, 31, .25); }

/* 목록 */
.gw-sec { display: flex; align-items: center; gap: 8px; margin: 22px 0 12px; }
.gw-sec h2 { font-size: 19px; font-weight: 900; color: var(--gw-dark); letter-spacing: -0.03em; }
.gw-count { margin-left: auto; font-size: 13px; color: var(--gw-mute); font-weight: 700; }
.gw-sort { display: flex; gap: 4px; margin-left: auto; }
.gw-sort + .gw-count { margin-left: 6px; }
.gw-sort button { font-size: 12px; font-weight: 800; color: var(--gw-mute); background: #E7F0EB; padding: 5px 11px; border-radius: 999px; }
.gw-sort button.on { background: var(--gw-forest); color: #fff; }
.gw-note { font-size: 13px; color: #8A6A1E; background: #FFF6DF; border-radius: 12px; padding: 9px 12px; margin-bottom: 12px !important; }
.gw-list { display: grid; grid-template-columns: 1fr; gap: 12px; }
.gw-card { display: flex; flex-direction: column; text-align: left; background: #fff; border: 1px solid var(--gw-line); border-radius: 22px; overflow: hidden; transition: transform .15s, box-shadow .15s; }
.gw-card:hover { transform: translateY(-2px); box-shadow: 0 10px 24px rgba(11, 77, 58, .1); }
.gw-card-img { position: relative; height: 170px; }
.gw-card-body { padding: 13px 15px 15px; }
.gw-card h3 { margin-top: 6px !important; font-size: 16.5px; font-weight: 900; }
.gw-card p { margin-top: 3px !important; font-size: 13px; color: var(--gw-mute); display: -webkit-box; -webkit-line-clamp: 1; -webkit-box-orient: vertical; overflow: hidden; }
.gw-meta { display: flex; gap: 12px; margin-top: 9px; font-size: 12.5px; color: #4F625A; }
.gw-meta span { display: flex; align-items: center; gap: 4px; }
.gw-tag { display: inline-block; font-size: 11.5px; font-weight: 800; padding: 3px 8px; border-radius: 7px; }
.gw-tag.walk { background: var(--gw-soft); color: var(--gw-deep); }
.gw-tag.bike { background: #E1EEE8; color: var(--gw-dark); }
.gw-done-badge { position: absolute; right: 10px; top: 10px; z-index: 1; display: flex; align-items: center; gap: 4px; font-size: 12px; font-weight: 900; color: #fff; background: var(--gw-forest); padding: 4px 9px; border-radius: 999px; }
.gw-more { display: block; width: 100%; margin-top: 14px; height: 48px; border-radius: 14px; background: #fff !important; border: 1px solid var(--gw-line) !important; font-weight: 800; color: var(--gw-deep) !important; }
.gw-empty { text-align: center; color: var(--gw-mute); font-size: 14px; padding: 40px 0; line-height: 1.7; }
.gw-skel .gw-card-img { background: #E7F0EB; }
.gw-skel i { display: block; height: 12px; border-radius: 6px; background: #EEF3F0; margin-top: 8px; }
.gw-skel i:first-child { width: 40%; } .gw-skel i:last-child { width: 70%; }

/* 사진 칸 */
.gw-photo { background-size: cover; background-position: center; background-color: var(--gw-soft); }
.gw-photo.nophoto::after { content: "대표 그림"; position: absolute; right: 8px; bottom: 8px; font-size: 10.5px; font-weight: 800; color: #fff; background: rgba(6, 40, 31, .55); padding: 2px 7px; border-radius: 6px; }

/* ---------- 길 상세 ---------- */
.gw-back { display: inline-flex; align-items: center; gap: 4px; font-size: 14px; font-weight: 800; color: var(--gw-deep) !important; margin-bottom: 12px; }
.gw-dgrid { display: grid; grid-template-columns: 1fr; gap: 16px; }
.gw-dphoto { position: relative; height: 240px; border-radius: 22px; }
.gw-credit-chip { position: absolute; left: 10px; bottom: 10px; display: flex; align-items: center; gap: 5px; font-size: 11px; color: #fff; background: rgba(0, 0, 0, .45); padding: 4px 9px; border-radius: 8px; max-width: calc(100% - 20px); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.gw-dmap { position: relative; margin-top: 12px; height: 280px; border-radius: 22px; overflow: hidden; background: #E7F0EB; }
.gw-dmap-box, .gw-bigmap-box { position: absolute; inset: 0; }
.gw-dmap img { width: 100%; height: 100%; object-fit: contain; background: #fff; }
.gw-dmap-msg { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; text-align: center; padding: 16px; font-size: 13.5px; color: var(--gw-mute); z-index: 2; pointer-events: none; }
.gw-approx { display: flex; gap: 6px; align-items: flex-start; margin-top: 8px !important; font-size: 12.5px; color: var(--gw-mute); }
.gw-dtitle { margin-top: 8px !important; font-size: 25px; font-weight: 900; color: var(--gw-forest); letter-spacing: -0.04em; }
.gw-ddesc { margin-top: 6px !important; font-size: 14px; color: #4F625A; }
.gw-dstats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-top: 14px; }
.gw-dstats div { background: #fff; border: 1px solid var(--gw-line); border-radius: 14px; padding: 10px 6px; text-align: center; }
.gw-dstats small { display: block; font-size: 11.5px; color: var(--gw-mute); }
.gw-dstats b { font-size: 15.5px; font-weight: 900; }
.gw-dstats b.small { font-size: 12.5px; word-break: keep-all; }
.gw-dstats .lv1 { color: var(--gw-pri); } .gw-dstats .lv2 { color: #C88A12; } .gw-dstats .lv3 { color: #D9534F; }
.gw-dactions { display: flex; gap: 8px; margin-top: 14px; }
.gw-done-btn, .gw-gpx { flex: 1; display: flex; align-items: center; justify-content: center; gap: 7px; height: 50px; border-radius: 15px; font-size: 15px; font-weight: 900; text-decoration: none; }
.gw-done-btn { background: var(--gw-pri) !important; color: #fff !important; }
.gw-done-btn.on { background: var(--gw-forest) !important; color: var(--gw-light) !important; }
.gw-gpx { background: var(--gw-soft); color: var(--gw-deep); }
.gw-gpx.bike { background: #E1EEE8; color: var(--gw-dark); }
.gw-dsec { margin-top: 20px; }
.gw-dsec h3 { display: flex; align-items: center; gap: 6px; font-size: 16px; font-weight: 900; color: var(--gw-dark); margin-bottom: 8px !important; }
.gw-dtext { font-size: 14px; color: #3E4F47; white-space: pre-line; line-height: 1.7; }
.gw-dlist { list-style: none; display: flex; flex-direction: column; gap: 6px; }
.gw-dlist li { font-size: 13.5px; color: #3E4F47; background: #fff; border: 1px solid var(--gw-line); border-radius: 12px; padding: 8px 12px; }
.gw-ele { background: #fff; border: 1px solid var(--gw-line); border-radius: 16px; padding: 10px 12px; }
.gw-ele-top { display: flex; justify-content: space-between; font-size: 12px; color: var(--gw-mute); }
.gw-ele svg { width: 100%; height: 90px; margin-top: 4px; }
.gw-credit { margin-top: 22px !important; font-size: 11.5px; color: var(--gw-mute); text-align: center; }

/* 날씨 */
.gw-wx { margin-top: 16px; padding: 15px 16px 14px; border-radius: 22px; color: #fff; background: radial-gradient(120% 90% at 90% 0%, #0F5A43 0%, var(--gw-forest) 65%); }
.gw-wx-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.gw-wx-top b { font-size: 15.5px; font-weight: 900; }
.gw-wx-top span { font-size: 11px; color: #9CC9B8; }
.gw-wx-days { display: flex; gap: 10px; margin-top: 12px; }
.gw-wx-day { flex: 1; padding: 10px 12px; border-radius: 16px; background: rgba(255, 255, 255, .07); border: 1px solid rgba(255, 255, 255, .1); }
.gw-wx-day small { font-size: 11.5px; font-weight: 800; color: #9CC9B8; }
.gw-wx-ic { font-size: 30px; line-height: 1; margin: 7px 0 5px; }
.gw-wx-tmp { font-size: 21px; font-weight: 900; }
.gw-wx-tmp span { font-size: 13px; font-weight: 700; color: #9CC9B8; }
.gw-wx-rn { font-size: 11.5px; font-weight: 700; color: #B8F5DF; margin-top: 4px !important; }
.gw-wx-tip { margin-top: 10px !important; padding: 8px 11px; border-radius: 12px; background: rgba(69, 224, 176, .14); color: #B8F5DF; font-size: 12.5px; font-weight: 700; }
.gw-wx-wait { margin-top: 14px !important; font-size: 13px; color: var(--gw-mute); }

/* 지도 위 시작 · 도착 표시 */
.gw-pin { position: absolute; transform: translate(-50%, -100%); }
.gw-pin span { display: block; padding: 4px 9px; border-radius: 999px; font-size: 12px; font-weight: 900; white-space: nowrap; box-shadow: 0 3px 8px rgba(6, 40, 31, .25); font-family: inherit; }
.gw-pin.start span { background: #fff; color: var(--gw-deep); }
.gw-pin.end span { background: var(--gw-forest); color: #fff; }
.gw-pop { display: flex; flex-direction: column; gap: 3px; min-width: 150px; font-family: inherit; }
.gw-pop b { font-size: 14px; color: var(--gw-forest); }
.gw-pop span { font-size: 12px; color: var(--gw-mute); }
.gw-pop button { margin-top: 6px; align-self: flex-start; font-size: 12.5px; font-weight: 800; color: #fff !important; background: var(--gw-pri) !important; padding: 5px 11px !important; border-radius: 999px; }
.gw .leaflet-tile-pane { filter: saturate(.65) brightness(1.04); }

/* ---------- 지도 탭 ---------- */
.gw-chips { display: flex; gap: 6px; }
.gw-chips button { font-size: 13.5px; font-weight: 800; padding: 8px 15px; border-radius: 999px; background: #fff; border: 1px solid var(--gw-line); color: #4F625A; }
.gw-chips button.on { background: var(--gw-forest); border-color: var(--gw-forest); color: #fff; }
.gw-bigmap { position: relative; margin-top: 12px; height: 62vh; min-height: 420px; border-radius: 22px; overflow: hidden; background: #E7F0EB; }
.gw-map-note { margin-top: 8px !important; font-size: 12px; color: var(--gw-mute); }

/* ---------- 종주 ---------- */
.gw-jj-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; }
.gw-jj-head h1, .gw-rec-head h1 { font-size: 24px; font-weight: 900; color: var(--gw-forest); letter-spacing: -0.04em; }
.gw-jj-kind { display: flex; background: var(--gw-forest); border-radius: 16px; padding: 4px; margin-bottom: 12px; }
.gw-jj-kind button { flex: 1; padding: 11px 0; border-radius: 12px; font-size: 15px; font-weight: 900; color: #8FB3A5; }
.gw-jj-kind button.on { background: var(--gw-pri); color: #fff; }
.gw-jj-card { display: flex; align-items: center; gap: 8px; border-radius: 24px; padding: 18px 12px 18px 20px; color: #fff; background: radial-gradient(120% 90% at 90% 10%, #0F5A43 0%, var(--gw-forest) 60%); }
.gw-jj-card-l { flex: 1; min-width: 0; }
.gw-jj-ttl { font-size: 12.5px; font-weight: 800; color: var(--gw-light); }
.gw-jj-pct { font-size: 48px; font-weight: 900; color: var(--gw-light); letter-spacing: -0.05em; line-height: 1.05; margin-top: 4px !important; }
.gw-jj-pct small { font-size: 21px; }
.gw-jj-of { font-size: 12.5px; color: #9CC9B8; margin-top: 2px !important; }
.gw-jj-kv { display: flex; gap: 16px; margin-top: 14px; }
.gw-jj-kv b { display: block; font-size: 18px; font-weight: 900; }
.gw-jj-kv b.mint { color: var(--gw-light); } .gw-jj-kv b.dim { color: #7FA696; }
.gw-jj-kv span { font-size: 11px; color: #9CC9B8; }
.gw-jj-card-r { position: relative; width: 130px; flex-shrink: 0; border-radius: 16px; }
.gw-jj-map { display: block; width: 100%; height: auto; }
.gw-jj-zoom { position: absolute; right: 2px; bottom: 0; font-size: 11px; font-weight: 800; color: #B8F5DF; background: rgba(255, 255, 255, .12); border: 1px solid rgba(255, 255, 255, .18); padding: 4px 8px; border-radius: 999px; }
.gw-jj-tabs { display: flex; background: #fff; border-radius: 14px; padding: 4px; margin: 14px 0 12px; }
.gw-jj-tabs button { flex: 1; padding: 9px 0; border-radius: 10px; font-size: 13px; font-weight: 800; color: var(--gw-mute); }
.gw-jj-tabs button.on { background: #0E7A57; color: #fff; }
.gw-jj-list { display: grid; grid-template-columns: 1fr; gap: 10px; }
.gw-jj-tk { position: relative; display: flex; background: #fff; border-radius: 18px; overflow: hidden; }
.gw-jj-tk::before, .gw-jj-tk::after { content: ""; position: absolute; right: 96px; width: 14px; height: 14px; border-radius: 50%; background: var(--gw-bg); }
.gw-jj-tk::before { top: -7px; } .gw-jj-tk::after { bottom: -7px; }
.gw-jj-stub { width: 10px; flex-shrink: 0; background: #C9D8D1; }
.gw-jj-tk.go .gw-jj-stub { background: var(--gw-pri); }
.gw-jj-tk.done .gw-jj-stub { background: var(--gw-forest); }
.gw-jj-bd { flex: 1; min-width: 0; display: flex; align-items: center; gap: 12px; padding: 12px; border-right: 2px dashed #E1EAE5; }
.gw-jj-ph { position: relative; width: 60px; height: 60px; flex-shrink: 0; border-radius: 14px; background-size: cover; background-position: center; background-color: var(--gw-soft); }
.gw-jj-ph b { position: absolute; right: -4px; bottom: -4px; width: 20px; height: 20px; border-radius: 50%; background: var(--gw-forest); color: var(--gw-light); border: 2px solid #fff; font-size: 10px; display: flex; align-items: center; justify-content: center; }
.gw-jj-txt { min-width: 0; }
.gw-jj-txt h3 { font-size: 15px; font-weight: 900; color: var(--gw-forest); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.gw-jj-txt p { font-size: 12px; color: var(--gw-mute); margin-top: 3px !important; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.gw-jj-txt .gw-jj-km { font-size: 11.5px; font-weight: 800; color: #0E7A57; }
.gw-jj-ac { width: 103px; flex-shrink: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; }
.gw-jj-btn { font-size: 12px; font-weight: 800; border-radius: 999px; padding: 8px 10px !important; white-space: nowrap; }
.gw-jj-btn.add { color: #0E7A57 !important; background: #fff !important; border: 1.6px solid var(--gw-pri) !important; }
.gw-jj-btn.fin { color: #fff !important; background: #0E7A57 !important; box-shadow: 0 4px 10px rgba(14, 122, 87, .3); }
.gw-jj-btn.ok { color: #fff; background: var(--gw-forest); }
.gw-jj-undo { font-size: 11px; color: var(--gw-mute) !important; text-decoration: underline; }
.gw-jj-full { position: fixed; inset: 0; z-index: 1000; display: flex; flex-direction: column; background: var(--gw-forest); }
.gw-jj-full-top { display: flex; align-items: center; justify-content: space-between; padding: 14px 16px; color: #fff; }
.gw-jj-full-top b { font-size: 17px; font-weight: 900; }
.gw-jj-full-top button { width: 40px; height: 40px; border-radius: 12px; background: rgba(255, 255, 255, .12) !important; color: #fff !important; font-size: 18px; }
.gw-jj-full-map { position: relative; flex: 1; }
.gw-jj-full-lg { display: flex; flex-wrap: wrap; align-items: center; gap: 14px; padding: 12px 16px 18px; background: #fff; color: #3E4F47; font-size: 12.5px; font-weight: 700; }
.gw-jj-full-lg span { display: flex; align-items: center; gap: 6px; }
.gw-jj-full-lg i { width: 18px; height: 5px; border-radius: 3px; display: inline-block; }
.gw-jj-full-lg i.done { background: #0E7A57; } .gw-jj-full-lg i.go { background: var(--gw-pri); }
.gw-jj-full-lg i.no { background: repeating-linear-gradient(90deg, #7FA696 0 3px, transparent 3px 7px); }
.gw-jj-full-lg em { font-style: normal; color: var(--gw-mute); font-weight: 600; margin-left: auto; }

/* ---------- 나의 기록 ---------- */
.gw-rec-head p { margin-top: 4px !important; font-size: 13.5px; color: var(--gw-mute); }
.gw-rec-head b { color: var(--gw-deep); }
.gw-rec-stats { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; margin-top: 14px; }
.gw-rec-stats div { background: #fff; border: 1px solid var(--gw-line); border-radius: 16px; padding: 12px 14px; }
.gw-rec-stats small { display: block; font-size: 12px; color: var(--gw-mute); }
.gw-rec-stats b { font-size: 22px; font-weight: 900; color: var(--gw-forest); }
.gw-rec-stats b small { display: inline; font-size: 13px; margin-left: 2px; }
.gw-rec-stats b.mint { color: var(--gw-pri); } .gw-rec-stats b.deep { color: #0E7A57; }
.gw-rec-list { display: flex; flex-direction: column; gap: 8px; margin-top: 16px; }
.gw-rec-item { display: flex; align-items: center; background: #fff; border: 1px solid var(--gw-line); border-radius: 16px; }
.gw-rec-open { flex: 1; min-width: 0; display: flex; align-items: center; gap: 12px; padding: 12px; text-align: left; }
.gw-rec-ic { width: 40px; height: 40px; border-radius: 12px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
.gw-rec-ic.walk { background: var(--gw-soft); color: var(--gw-deep); }
.gw-rec-ic.bike { background: #E1EEE8; color: var(--gw-dark); }
.gw-rec-txt { min-width: 0; display: flex; flex-direction: column; }
.gw-rec-txt b { font-size: 15px; font-weight: 900; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.gw-rec-txt small { font-size: 12px; color: var(--gw-mute); }
.gw-rec-del { width: 44px; height: 44px; display: flex; align-items: center; justify-content: center; color: var(--gw-mute) !important; }

/* ---------- 안내 글 ---------- */
.gw-toast { position: fixed; left: 50%; bottom: 28px; z-index: 1100; transform: translate(-50%, 20px); opacity: 0; pointer-events: none; transition: .25s; background: var(--gw-dark); color: #fff; font-size: 14px; font-weight: 700; padding: 11px 18px; border-radius: 14px; box-shadow: 0 10px 30px rgba(6, 40, 31, .25); max-width: calc(100% - 32px); }
.gw-toast.show { opacity: 1; transform: translate(-50%, 0); }

/* ---------- 넓은 화면 (앱 영역 너비 기준) ---------- */
@container gw (min-width: 640px) {
  .gw-list { grid-template-columns: 1fr 1fr; gap: 14px; }
  .gw-main { padding: 22px 24px 48px; }
  .gw-rec-stats { grid-template-columns: repeat(5, 1fr); }
  .gw-near-card { width: 190px; }
  .gw-near-pic { height: 112px; }
}
@container gw (min-width: 960px) {
  .gw-list { grid-template-columns: repeat(3, 1fr); }
  .gw-dgrid { grid-template-columns: 1.05fr 1fr; gap: 24px; align-items: start; }
  .gw-dleft { position: sticky; top: 80px; }
  .gw-dphoto { height: 300px; }
  .gw-dmap { height: 340px; }
  .gw-jj-list { grid-template-columns: 1fr 1fr; }
  .gw-jj-card { padding: 22px 28px; }
  .gw-jj-card-r { width: 190px; }
  .gw-jj-pct { font-size: 60px; }
}
@container gw (min-width: 1300px) {
  .gw-list { grid-template-columns: repeat(4, 1fr); }
}
@media (prefers-reduced-motion: reduce) {
  .gw-card, .gw-toast { transition: none; }
}
`;
