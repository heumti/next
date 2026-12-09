import CardBack from './CardBack';

// 카드 그림 22장(tarot/00.jpg ~ 21.jpg)을 빌드할 때 한꺼번에 찾아 둡니다.
// import.meta.glob은 Vite 기능으로, 파일마다 import 문을 22줄 쓰지 않아도 '파일 이름 → 주소' 표를 만들어 줍니다.
const IMAGES = Object.fromEntries(
  Object.entries(import.meta.glob('./tarot/*.jpg', { eager: true, import: 'default' })).map(([path, url]) => [
    path.slice(-6, -4), // './tarot/07.jpg' → '07'
    url,
  ])
);

// 타로 카드 한 장: 뒷면 → 앞면(1909년 라이더-웨이트 그림)으로 뒤집히는 카드.
//
// 뒤집기 원리(CSS 3D): 앞·뒷면 두 장을 같은 자리에 겹치고 뒷면이 안 보이게(backface-visibility: hidden) 한 뒤,
// 둘을 감싼 상자를 Y축으로 180° 돌립니다. 앞면은 미리 180° 돌려 두었으므로 상자가 돌면 앞면이 정면으로 옵니다.
export default function TarotCard({ card, flipped, index }) {
  const shortName = card.name.split(' — ')[0];
  return (
    <div className="[perspective:1000px] w-32 sm:w-36" data-testid={`daily-pause-tarot-card-${index}`}>
      <p className="mb-2 text-center text-xs font-medium text-violet-700">{card.position_label}</p>
      <div
        className={`relative aspect-[7/12] transition-transform duration-700 motion-reduce:transition-none [transform-style:preserve-3d] ${
          flipped ? '[transform:rotateY(180deg)]' : ''
        }`}
        // 세 장이 한꺼번에 뒤집히지 않고 차례로 뒤집히게 장마다 늦춥니다.
        style={{ transitionDelay: `${index * 250}ms` }}
      >
        <div aria-hidden={flipped} className="absolute inset-0 [backface-visibility:hidden]">
          <CardBack />
        </div>

        {/* 앞면. 역방향이면 그림을 180° 돌려 보여 줍니다(전통 방식). */}
        <div
          aria-hidden={!flipped}
          className="absolute inset-0 overflow-hidden rounded-lg border-2 border-amber-200 bg-amber-50 [backface-visibility:hidden] [transform:rotateY(180deg)]"
        >
          <img
            src={IMAGES[card.image]}
            alt={`${shortName}${card.reversed ? ' (거꾸로 놓인 카드)' : ''}`}
            data-testid={`daily-pause-tarot-image-${index}`}
            className={`h-full w-full object-cover ${card.reversed ? 'rotate-180' : ''}`}
            draggable={false}
          />
        </div>
      </div>
      <p className={`mt-2 text-center ${flipped ? 'visible' : 'invisible'}`}>
        <span className="block text-sm font-semibold text-slate-900">
          <span className="mr-1 text-xs text-violet-500">{card.roman}</span>
          {shortName}
        </span>
        <span className={`block text-xs ${card.reversed ? 'text-amber-600' : 'text-slate-500'}`}>
          {card.orientation_label}
        </span>
      </p>
    </div>
  );
}
