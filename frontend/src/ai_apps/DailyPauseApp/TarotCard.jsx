// 타로 카드 한 장: 뒷면 → 앞면으로 뒤집히는 카드.
// 그림 파일 없이 로마 숫자·기호·이름만 그립니다 (전통 타로 그림은 판본별 저작권 판단이 애매해 쓰지 않음).
//
// 뒤집기 원리(CSS 3D): 앞·뒷면 두 장을 같은 자리에 겹치고 뒷면이 안 보이게(backface-visibility: hidden) 한 뒤,
// 둘을 감싼 상자를 Y축으로 180° 돌립니다. 앞면은 미리 180° 돌려 두었으므로 상자가 돌면 앞면이 정면으로 옵니다.
export default function TarotCard({ card, flipped, index }) {
  return (
    <div className="[perspective:1000px] w-32 sm:w-36" data-testid={`daily-pause-tarot-card-${index}`}>
      <p className="mb-2 text-center text-xs font-medium text-violet-700">{card.position_label}</p>
      <div
        className={`relative h-52 sm:h-56 transition-transform duration-700 motion-reduce:transition-none [transform-style:preserve-3d] ${
          flipped ? '[transform:rotateY(180deg)]' : ''
        }`}
        // 세 장이 한꺼번에 뒤집히지 않고 차례로 뒤집히게 장마다 늦춥니다.
        style={{ transitionDelay: `${index * 250}ms` }}
      >
        {/* 뒷면 */}
        <div
          aria-hidden={flipped}
          className="absolute inset-0 rounded-xl border-2 border-violet-300 bg-gradient-to-br from-violet-800 via-indigo-900 to-slate-900 [backface-visibility:hidden] flex items-center justify-center"
        >
          <div className="h-[85%] w-[80%] rounded-lg border border-violet-400/50 flex items-center justify-center text-3xl text-violet-200/80">
            ✦
          </div>
        </div>

        {/* 앞면 (역방향이면 내용을 거꾸로 세워 보여 줌) */}
        <div
          aria-hidden={!flipped}
          className="absolute inset-0 rounded-xl border-2 border-amber-200 bg-gradient-to-b from-amber-50 to-violet-50 [backface-visibility:hidden] [transform:rotateY(180deg)] p-3"
        >
          <div
            className={`flex h-full flex-col items-center justify-between text-center ${
              card.reversed ? 'rotate-180' : ''
            }`}
          >
            <span className="text-xs font-semibold tracking-widest text-violet-500">{card.roman}</span>
            <span className="text-5xl text-violet-700" aria-hidden="true">
              {card.symbol}
            </span>
            <span>
              <span className="block text-sm font-bold text-slate-900 leading-tight">{card.name.split(' — ')[0]}</span>
              <span className="block text-[10px] text-slate-400">{card.name_en}</span>
            </span>
          </div>
        </div>
      </div>
      <p
        className={`mt-2 text-center text-xs ${card.reversed ? 'text-amber-600' : 'text-slate-500'} ${
          flipped ? 'visible' : 'invisible'
        }`}
      >
        {card.orientation_label}
      </p>
    </div>
  );
}
