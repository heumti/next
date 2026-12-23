// =========================================================
// Pickit 여행 데이터 파일
// 1) 여행 태그 12개와, 태그별 '취향 이름'
// 2) 여행지 40곳 (그림 파일 이름 + 나라 + 태그)
// =========================================================

// ---------- 1. 여행 태그 + 취향 이름 ----------
// 가장 많이 고른 태그가 그 사람의 '여행 취향 이름'이 돼요.
const TRAVEL_TAGS = {
  바다:     { type: "🏖️ 바다 러버",       desc: "파도 소리만 들어도 설레요" },
  휴양:     { type: "🌴 힐링 휴양러",     desc: "아무것도 안 하는 여행이 최고예요" },
  도시:     { type: "🏙️ 도시 탐험가",     desc: "북적이는 거리에서 에너지를 얻어요" },
  야경:     { type: "🌃 야경 사냥꾼",     desc: "해가 지면 여행이 시작돼요" },
  자연:     { type: "🏔️ 대자연 모험가",   desc: "웅장한 풍경 앞에서 가슴이 뛰어요" },
  역사:     { type: "🏛️ 시간 여행자",     desc: "오래된 골목과 이야기에 끌려요" },
  맛집:     { type: "🍽️ 먹방 여행러",     desc: "여행은 결국 먹으러 가는 거예요" },
  쇼핑:     { type: "🛍️ 쇼핑 원정대",     desc: "캐리어는 비워서 가요" },
  액티비티: { type: "🏄 액티비티 매니아", desc: "가만히 있으면 심심해요" },
  감성:     { type: "📸 감성 여행러",     desc: "예쁜 풍경과 사진이 남는 여행이 좋아요" },
  따뜻한:   { type: "☀️ 햇살 여행러",     desc: "따뜻한 나라에서 기운을 얻어요" },
  추운:     { type: "❄️ 겨울 여행러",     desc: "눈 덮인 풍경이 로망이에요" },
};

// ---------- 2. 여행지 40곳 ----------
// id = 그림 파일 이름 (/pickit/travel/{id}.png), where = 나라, tags = 위 태그 중 2~3개
const TRAVELS = [
  // 국내
  { id: "jeju",        name: "제주도",        where: "한국",      tags: ["바다", "자연", "휴양"] },
  { id: "busan",       name: "부산",          where: "한국",      tags: ["바다", "도시", "맛집"] },
  { id: "gangneung",   name: "강릉",          where: "한국",      tags: ["바다", "감성", "맛집"] },
  { id: "gyeongju",    name: "경주",          where: "한국",      tags: ["역사", "감성"] },
  { id: "jeonju",      name: "전주 한옥마을", where: "한국",      tags: ["역사", "맛집"] },
  { id: "yeosu",       name: "여수",          where: "한국",      tags: ["바다", "야경", "맛집"] },
  { id: "seoul",       name: "서울",          where: "한국",      tags: ["도시", "쇼핑", "야경"] },
  { id: "seorak",      name: "설악산",        where: "한국",      tags: ["자연", "액티비티"] },
  // 일본
  { id: "tokyo",       name: "도쿄",          where: "일본",      tags: ["도시", "쇼핑", "야경"] },
  { id: "osaka",       name: "오사카",        where: "일본",      tags: ["맛집", "쇼핑", "도시"] },
  { id: "kyoto",       name: "교토",          where: "일본",      tags: ["역사", "감성"] },
  { id: "sapporo",     name: "삿포로",        where: "일본",      tags: ["추운", "맛집", "자연"] },
  { id: "okinawa",     name: "오키나와",      where: "일본",      tags: ["바다", "휴양", "따뜻한"] },
  { id: "fukuoka",     name: "후쿠오카",      where: "일본",      tags: ["맛집", "도시"] },
  // 아시아
  { id: "taipei",      name: "타이베이",      where: "대만",      tags: ["맛집", "야경", "도시"] },
  { id: "hongkong",    name: "홍콩",          where: "홍콩",      tags: ["야경", "쇼핑", "도시"] },
  { id: "bangkok",     name: "방콕",          where: "태국",      tags: ["맛집", "쇼핑", "야경"] },
  { id: "danang",      name: "다낭",          where: "베트남",    tags: ["바다", "휴양", "따뜻한"] },
  { id: "bali",        name: "발리",          where: "인도네시아", tags: ["휴양", "감성", "따뜻한"] },
  { id: "singapore",   name: "싱가포르",      where: "싱가포르",  tags: ["도시", "야경", "쇼핑"] },
  { id: "cebu",        name: "세부",          where: "필리핀",    tags: ["바다", "액티비티", "따뜻한"] },
  { id: "maldives",    name: "몰디브",        where: "몰디브",    tags: ["바다", "휴양", "감성"] },
  { id: "angkor",      name: "앙코르와트",    where: "캄보디아",  tags: ["역사", "자연"] },
  // 유럽
  { id: "paris",       name: "파리",          where: "프랑스",    tags: ["감성", "역사", "도시"] },
  { id: "london",      name: "런던",          where: "영국",      tags: ["도시", "역사", "쇼핑"] },
  { id: "rome",        name: "로마",          where: "이탈리아",  tags: ["역사", "맛집"] },
  { id: "barcelona",   name: "바르셀로나",    where: "스페인",    tags: ["도시", "바다", "맛집"] },
  { id: "santorini",   name: "산토리니",      where: "그리스",    tags: ["바다", "감성", "휴양"] },
  { id: "swiss",       name: "스위스 알프스", where: "스위스",    tags: ["자연", "액티비티", "추운"] },
  { id: "prague",      name: "프라하",        where: "체코",      tags: ["역사", "야경", "감성"] },
  { id: "iceland",     name: "아이슬란드",    where: "아이슬란드", tags: ["자연", "추운"] },
  { id: "finland",     name: "핀란드 오로라", where: "핀란드",    tags: ["추운", "자연", "감성"] },
  { id: "istanbul",    name: "이스탄불",      where: "튀르키예",  tags: ["역사", "맛집", "쇼핑"] },
  // 그 밖
  { id: "newyork",     name: "뉴욕",          where: "미국",      tags: ["도시", "야경", "쇼핑"] },
  { id: "hawaii",      name: "하와이",        where: "미국",      tags: ["바다", "휴양", "따뜻한"] },
  { id: "cancun",      name: "칸쿤",          where: "멕시코",    tags: ["바다", "휴양", "액티비티"] },
  { id: "rockies",     name: "캐나다 로키",   where: "캐나다",    tags: ["자연", "액티비티", "추운"] },
  { id: "grandcanyon", name: "그랜드캐니언",  where: "미국",      tags: ["자연", "액티비티"] },
  { id: "sydney",      name: "시드니",        where: "호주",      tags: ["도시", "바다", "야경"] },
  { id: "dubai",       name: "두바이",        where: "UAE",    tags: ["쇼핑", "도시", "따뜻한"] },
];

export { TRAVEL_TAGS, TRAVELS };
