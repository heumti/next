// =========================================================
// Pickit 음식 데이터 (원래 public/data.js)
// 1) 맛 태그 14개와, 태그별 '취향 이름'
// 2) 음식 40개 (그림 파일 이름 + 태그)
// =========================================================

// ---------- 1. 맛 태그 + 취향 이름 ----------
// 가장 많이 고른 태그가 그 사람의 '취향 이름'이 돼요.
const TAGS = {
  매콤:   { type: "🔥 불꽃 미식가",   desc: "뜨겁고 자극적인 맛에 끌려요" },
  담백:   { type: "🌿 담백 미식가",   desc: "재료 본연의 깔끔한 맛을 좋아해요" },
  달달:   { type: "🍰 달콤 수집가",   desc: "달콤한 한 입에 기분이 좋아져요" },
  짭짤:   { type: "🧂 감칠맛 탐험가", desc: "짭짤하고 진한 맛이 당겨요" },
  국물:   { type: "🍲 국물 러버",     desc: "따끈한 국물 한 숟갈이 최고예요" },
  면:     { type: "🍜 면 덕후",       desc: "후루룩 면 요리라면 언제나 환영이에요" },
  밥:     { type: "🍚 밥심 파",       desc: "든든한 밥 한 그릇이 힘이 돼요" },
  고기:   { type: "🥩 고기 대장",     desc: "고기가 빠지면 섭섭해요" },
  해산물: { type: "🦐 바다 미식가",   desc: "바다의 맛을 사랑해요" },
  치즈:   { type: "🧀 치즈 마니아",   desc: "쭉 늘어나는 치즈에 약해요" },
  바삭:   { type: "🍗 바삭 헌터",     desc: "바삭한 식감을 찾아다녀요" },
  따뜻한: { type: "♨️ 따끈 감성파",   desc: "따뜻한 음식에서 위로를 받아요" },
  차가운: { type: "🧊 시원파",        desc: "시원하고 상쾌한 맛을 좋아해요" },
  채소:   { type: "🥗 산뜻 채식러",   desc: "신선하고 가벼운 맛을 즐겨요" },
};

// ---------- 2. 음식 40개 ----------
// id = 그림 파일 이름 (/pickit/foods/{id}.png), tags = 위 TAGS 중 2~4개
const FOODS = [
  // 한식
  { id: "kimchijjigae",   name: "김치찌개",   tags: ["매콤", "국물", "고기", "따뜻한"] },
  { id: "doenjang",       name: "된장찌개",   tags: ["짭짤", "국물", "담백", "따뜻한"] },
  { id: "sundubu",        name: "순두부찌개", tags: ["매콤", "국물", "해산물", "따뜻한"] },
  { id: "budaejjigae",    name: "부대찌개",   tags: ["매콤", "국물", "고기", "짭짤"] },
  { id: "tteokbokki",     name: "떡볶이",     tags: ["매콤", "달달", "따뜻한"] },
  { id: "bibimbap",       name: "비빔밥",     tags: ["밥", "채소", "매콤"] },
  { id: "bulgogi",        name: "불고기",     tags: ["고기", "달달", "짭짤"] },
  { id: "samgyeopsal",    name: "삼겹살",     tags: ["고기", "짭짤", "따뜻한"] },
  { id: "naengmyeon",     name: "냉면",       tags: ["면", "차가운", "담백"] },
  { id: "gimbap",         name: "김밥",       tags: ["밥", "채소", "담백"] },
  { id: "ramyeon",        name: "라면",       tags: ["매콤", "면", "국물", "짭짤"] },
  { id: "chicken",        name: "치킨",       tags: ["바삭", "고기", "짭짤"] },
  { id: "pajeon",         name: "해물파전",   tags: ["바삭", "해산물", "짭짤"] },
  { id: "galbitang",      name: "갈비탕",     tags: ["국물", "고기", "담백", "따뜻한"] },
  // 중식
  { id: "malatang",       name: "마라탕",     tags: ["매콤", "국물", "따뜻한"] },
  { id: "malaxiangguo",   name: "마라샹궈",   tags: ["매콤", "짭짤", "따뜻한"] },
  { id: "jjamppong",      name: "짬뽕",       tags: ["매콤", "국물", "면", "해산물"] },
  { id: "jjajangmyeon",   name: "짜장면",     tags: ["면", "짭짤", "달달"] },
  { id: "tangsuyuk",      name: "탕수육",     tags: ["바삭", "고기", "달달"] },
  { id: "bokkeumbap",     name: "볶음밥",     tags: ["밥", "짭짤", "따뜻한"] },
  { id: "mandu",          name: "만두",       tags: ["고기", "담백", "따뜻한"] },
  // 일식
  { id: "sushi",          name: "초밥",       tags: ["밥", "해산물", "담백", "차가운"] },
  { id: "ramen",          name: "라멘",       tags: ["면", "국물", "고기", "짭짤"] },
  { id: "donkatsu",       name: "돈가스",     tags: ["바삭", "고기", "밥"] },
  { id: "udon",           name: "우동",       tags: ["면", "국물", "담백", "따뜻한"] },
  { id: "takoyaki",       name: "타코야키",   tags: ["해산물", "짭짤", "따뜻한"] },
  // 양식 · 기타
  { id: "pizza",          name: "피자",       tags: ["치즈", "고기", "짭짤"] },
  { id: "burger",         name: "햄버거",     tags: ["고기", "치즈", "짭짤"] },
  { id: "tomatopasta",    name: "토마토 파스타", tags: ["면", "고기", "짭짤"] },
  { id: "creampasta",     name: "크림 파스타",   tags: ["면", "치즈", "따뜻한"] },
  { id: "steak",          name: "스테이크",   tags: ["고기", "짭짤"] },
  { id: "salad",          name: "샐러드",     tags: ["채소", "담백", "차가운"] },
  { id: "pho",            name: "쌀국수",     tags: ["면", "국물", "담백", "고기"] },
  { id: "curry",          name: "카레",       tags: ["밥", "고기", "따뜻한"] },
  { id: "taco",           name: "타코",       tags: ["고기", "매콤", "채소"] },
  // 디저트 · 간식
  { id: "strawberrycake", name: "딸기 케이크", tags: ["달달", "차가운"] },
  { id: "icecream",       name: "아이스크림", tags: ["달달", "차가운"] },
  { id: "pancake",        name: "팬케이크",   tags: ["달달", "따뜻한"] },
  { id: "bingsu",         name: "팥빙수",     tags: ["달달", "차가운"] },
  { id: "fries",          name: "감자튀김",   tags: ["바삭", "짭짤"] },
];

export { TAGS, FOODS };
