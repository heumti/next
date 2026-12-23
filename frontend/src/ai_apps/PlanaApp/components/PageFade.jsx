// 화면 전환 효과 모음. 아래 이름표(클래스)를 다른 파일에서 가져다 써요.
//  page-fade : 화면이 아래에서 살짝 올라오며 나타남
//  stagger   : 안에 든 칸들이 하나씩 차례로 나타남
//  lift      : 마우스를 올리면 살짝 떠오름
//  slide-in  : 오른쪽에서 밀려 나옴 (AI Tutor)
//  sheet-up  : 아래에서 올라옴 (세부 주제 창)
//  fade-in   : 서서히 나타남 (뒤쪽 어두운 막)
const CSS = `
@keyframes fadeUp { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: none; } }
@keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
@keyframes slideIn { from { transform: translateX(100%); } to { transform: none; } }
@keyframes sheetUp { from { opacity: 0; transform: translateY(40px); } to { opacity: 1; transform: none; } }

.page-fade { animation: fadeUp .35s ease both; }
.fade-in { animation: fadeIn .2s ease both; }
.slide-in { animation: slideIn .3s ease both; }
.sheet-up { animation: sheetUp .3s ease both; }

/* backwards: 나타나는 동안만 효과를 적용하고, 끝나면 손을 놓아요 (그래야 마우스를 올렸을 때 떠올라요) */
.stagger > * { animation: fadeUp .45s ease backwards; }
.stagger > *:nth-child(1) { animation-delay: 0s; }
.stagger > *:nth-child(2) { animation-delay: .05s; }
.stagger > *:nth-child(3) { animation-delay: .1s; }
.stagger > *:nth-child(4) { animation-delay: .15s; }
.stagger > *:nth-child(5) { animation-delay: .2s; }
.stagger > *:nth-child(6) { animation-delay: .25s; }
.stagger > *:nth-child(7) { animation-delay: .3s; }
.stagger > *:nth-child(8) { animation-delay: .35s; }
.stagger > *:nth-child(9) { animation-delay: .4s; }
.stagger > *:nth-child(10) { animation-delay: .45s; }

.lift { transition: transform .2s ease, box-shadow .2s ease; }
.lift:hover { transform: translateY(-4px); box-shadow: 0 14px 30px rgba(31, 29, 43, .14); }

/* 컴퓨터 설정에서 '동작 줄이기'를 켠 사람에게는 움직임을 거의 없애요 */
@media (prefers-reduced-motion: reduce) {
  .page-fade, .fade-in, .slide-in, .sheet-up, .stagger > * { animation-duration: .01ms !important; animation-delay: 0s !important; }
  .lift { transition: none; }
}
`

// id 가 바뀔 때마다(메뉴를 옮길 때마다) 안의 화면이 새로 나타나는 효과를 줘요
export default function PageFade({ id, children }) {
  return (
    <>
      <style>{CSS}</style>
      <div key={id} className="page-fade">
        {children}
      </div>
    </>
  )
}