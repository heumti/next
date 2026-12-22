// 물 주는 움직임. 「쉼 화분」 탭과 메인 화면 카드가 함께 쓴다. 카드가 탭 전체를 내려받지 않도록 따로 뺐다.
export const POUR_MS = 1800;

export const reducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// 물조리개: 숙임(0~22%) → 숙인 채 물 주기(~68%) → 들어 올림(~90%). 물줄기는 숙인 동안에만 보인다.
// 식물은 물줄기가 닿는 동안(30~78%) 좌우로 흔들리다 점점 잦아든다(만화식 표현).
// keyframes 이름은 다른 앱과 겹치지 않게 dp- 접두사를 붙였다.
export const GARDEN_CSS = `
@keyframes dp-can-pour { 0% { transform: translate(24px,-42px) rotate(0) } 22%,68% { transform: translate(24px,-42px) rotate(-35deg) } 90%,100% { transform: translate(24px,-42px) rotate(0) } }
@keyframes dp-plant-sway { 0%,30% { transform: rotate(0) } 38% { transform: rotate(4deg) } 46% { transform: rotate(-3.5deg) } 54% { transform: rotate(2.5deg) } 62% { transform: rotate(-1.5deg) } 70% { transform: rotate(0.6deg) } 78%,100% { transform: rotate(0) } }
@keyframes dp-water-on { 0%,20% { opacity: 0 } 28%,62% { opacity: 1 } 70%,100% { opacity: 0 } }
@keyframes dp-water-flow { from { stroke-dashoffset: 12 } to { stroke-dashoffset: 0 } }
@keyframes dp-pop { 0% { transform: scale(0.6); opacity: 0 } 60% { transform: scale(1.08); opacity: 1 } 100% { transform: scale(1) } }
`;
