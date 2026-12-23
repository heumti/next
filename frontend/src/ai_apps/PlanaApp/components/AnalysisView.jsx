import { parseSchedule } from '../utils'

// 분석 글의 네 칸 (글에서 '■ 내부 현황: …' 처럼 쓴 줄을 찾아서 나눠요)
const SECTIONS = [
  { key: '내부 현황', icon: '🏢', bg: 'bg-indigo-100' },
  { key: '외부 환경', icon: '🌐', bg: 'bg-green-100' },
  { key: '벤치마킹', icon: '⭐', bg: 'bg-amber-100' },
  { key: '시사점', icon: '💡', bg: 'bg-pink-100' },
]

// 핵심 숫자 카드 색 (홈 화면과 같은 톤)
const KPI_COLORS = [
  'bg-violet-200 text-violet-900',
  'bg-green-200 text-green-950',
  'bg-amber-200 text-amber-950',
]

const squash = (s) => String(s || '').replace(/\s+/g, '')

// '■ 내부 현황: 내용' 줄을 칸별로 나눠요. 네 칸 중 두 칸도 못 찾으면 null (예전 형식)
function parseAnalysis(text) {
  const found = {}
  let last = null
  for (const raw of String(text || '').split('\n')) {
    const line = raw.trim()
    if (!line) continue
    const m = line.match(/^[■▪◼·\-•\s]*([^:：]{2,10})\s*[:：]\s*(.+)$/)
    const sec = m ? SECTIONS.find((s) => squash(m[1]).includes(squash(s.key))) : null
    if (sec) {
      found[sec.key] = (found[sec.key] ? found[sec.key] + ' ' : '') + m[2].trim()
      last = sec.key
    } else if (last) {
      found[last] += ' ' + line.replace(/^[■▪◼·\-•\s]+/, '')   // 줄이 이어지는 경우
    }
  }
  return Object.keys(found).length >= 2 ? found : null
}

// 개요·기대 효과 글에서 목표 수치를 찾아 카드 재료를 만들어요 (최대 3개)
function extractKpis(p) {
  const weeks = parseSchedule(p.schedule).map((s) => Number(s.week) || 0)
  const maxWeek = weeks.length ? Math.max(...weeks) : 0

  // 일정이 있으면 '주'는 일정에서 가져오고, 글에서는 찾지 않아요
  const unitPattern = maxWeek > 0
    ? '%|개월|건|명|배|억원|만원|시간|일(?![정반보치상])'
    : '%|개월|건|명|배|억원|만원|시간|주(?![차요])|일(?![정반보치상])'

  const sentences = [p.overview, p.expected_effect]
    .join('\n').split(/[\n.。]/).map((s) => s.trim()).filter(Boolean)

  const items = []
  const seen = new Set()
  const scan = (percentOnly) => {
    for (const sentence of sentences) {
      const re = new RegExp(`(\\d+(?:\\.\\d+)?)\\s*(${unitPattern})`, 'g')
      let m
      while ((m = re.exec(sentence)) !== null) {
        const unit = m[2]
        if (percentOnly !== (unit === '%')) continue
        const id = m[1] + unit
        if (seen.has(id)) continue
        seen.add(id)
        let label = sentence.replace(m[0], ' ').replace(/^[-•·\s]+/, '').replace(/\s+/g, ' ').trim()
        if (label.length > 24) label = label.slice(0, 24) + '…'
        items.push({ num: m[1], unit, label, tag: unit === '%' ? '목표 수치' : '수치' })
      }
    }
  }
  scan(true)     // % 를 먼저
  scan(false)    // 그다음 개월·건·명 등

  const result = items.slice(0, maxWeek > 0 ? 2 : 3)
  if (maxWeek > 0) {
    result.push({ num: String(maxWeek), unit: '주', label: `1주차 ~ ${maxWeek}주차`, tag: '추진 기간' })
  }
  return result
}

// 현황 분석 화면: 핵심 숫자 카드 + 네 칸 분석 카드
export default function AnalysisView({ project: p, onChange }) {
  const kpis = extractKpis(p)
  const parts = parseAnalysis(p.market_analysis)

  return (
    <section>
      <div className="flex justify-between items-center gap-3 mb-4 flex-wrap">
        <h2 className="font-black text-2xl min-w-0 truncate">
          {p.idea} <span className="text-sm font-medium text-slate-400">· 현황 분석</span>
        </h2>
        <button onClick={onChange}
          className="bg-white border border-[#e5e1d8] text-slate-700 text-sm font-bold px-5 py-2 rounded-full hover:bg-slate-50">
          기획서 바꾸기 ▾
        </button>
      </div>

      {/* 핵심 숫자 카드 (찾은 숫자만 보여줘요) */}
      {kpis.length > 0 && (
        <div className="stagger grid grid-cols-1 sm:grid-cols-3 gap-4 mb-4">
          {kpis.map((k, i) => (
            <div key={i} className={`lift rounded-[26px] p-6 min-h-[132px] flex flex-col ${KPI_COLORS[i % KPI_COLORS.length]}`}>
              <span className="text-xs font-bold opacity-75">{k.tag}</span>
              <span className="mt-auto font-black leading-none">
                <span className="text-5xl">{k.num}</span>
                <span className="text-2xl ml-0.5">{k.unit}</span>
              </span>
              <span className="text-[12.5px] opacity-85 mt-1.5">{k.label}</span>
            </div>
          ))}
        </div>
      )}

      {/* 분석 글: 네 칸으로 나눠서, 안 나뉘면 한 장으로 */}
      {parts ? (
        <div className="stagger grid md:grid-cols-2 gap-4">
          {SECTIONS.filter((s) => parts[s.key]).map((s) => (
            <div key={s.key} className="lift bg-white rounded-[24px] p-6">
              <div className="flex items-center gap-2.5 mb-2">
                <span className={`w-8 h-8 rounded-xl flex items-center justify-center text-base ${s.bg}`}>{s.icon}</span>
                <b className="text-[15px]">{s.key}</b>
              </div>
              <p className="text-[13px] leading-7 text-slate-700">{parts[s.key]}</p>
            </div>
          ))}
        </div>
      ) : (
        <div className="bg-white rounded-[24px] p-6">
          <b className="text-[15px]">현황 및 시장 분석</b>
          <p className="text-[13px] leading-7 text-slate-700 whitespace-pre-line mt-2">{p.market_analysis}</p>
        </div>
      )}
    </section>
  )
}