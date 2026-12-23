// ---------- 글자를 화면용 데이터로 바꿔 주는 도우미 ----------
export const toLines = (v) => (v || '').split('\n').map((l) => l.trim()).filter(Boolean)

const clean = (s) => s.replace(/^[-*•\s]+/, '').replace(/\*\*/g, '')

// "내용 | 담당 부서" 에서 내용과 부서를 나눠요. 부서가 없으면 dept 는 빈 글자예요.
function splitDept(text) {
  const parts = text.split(/\s*[|｜]\s*/).map((s) => s.trim()).filter(Boolean)
  if (parts.length < 2) return { task: text.trim(), dept: '' }
  return { task: parts.slice(0, -1).join(' '), dept: parts[parts.length - 1] }
}

// 일정 한 줄 → { week: 주차 숫자, task: 내용, dept: 담당 부서 }
export function parseSchedule(v) {
  return toLines(v).map((l) => {
    const c = clean(l)
    const m = c.match(/(\d+)\s*주차\s*[:：]?\s*(.*)/)
    return m
      ? { week: Number(m[1]), ...splitDept(m[2]) }
      : { week: null, ...splitDept(c) }
  })
}

export function parseTeam(v) {
  return toLines(v).map((l) => {
    const c = clean(l)
    const i = c.search(/[:：]/)
    return i < 0 ? { role: '팀원', name: c } : { role: c.slice(0, i).trim(), name: c.slice(i + 1).trim() }
  })
}

// 기획 완성도 점수 (섹션 60점 + 일정 24점 + 팀원 16점 = 최대 100점)
export function calcScore(p) {
  if (!p) return 0
  const filled = [p.overview, p.market_analysis, p.schedule, p.expected_effect].filter((v) => v && v.trim()).length
  const s = filled * 15 + Math.min(toLines(p.schedule).length, 8) * 3 + Math.min(parseTeam(p.team).length, 4) * 4
  return Math.min(100, s)
}

// 서버가 보낸 오류 메시지를 글자로 꺼내기
export const errText = (err) => {
  const d = err.response?.data?.detail
  return typeof d === 'string' ? d : '요청에 실패했어요. 백엔드가 켜져 있는지 확인해 주세요.'
}