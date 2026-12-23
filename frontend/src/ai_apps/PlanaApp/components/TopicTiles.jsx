import { useState, useEffect, useRef } from 'react'

// 큰 주제별 타일 색과 아이콘 (이름이 config.js 의 TOPICS 와 같아야 해요)
export const TOPIC_STYLE = {
  '경영기획': { bg: '#fed7aa', emoji: '📊' },
  '인사·교육': { bg: '#fbcfe8', emoji: '👥' },
  '영업·마케팅': { bg: '#bae6fd', emoji: '📣' },
  '정보기술': { bg: '#d9f99d', emoji: '💻' },
  '총무·재무': { bg: '#fecaca', emoji: '🧾' },
}
const FALLBACK = { bg: '#e9d5ff', emoji: '📁' }
const styleOf = (name) => TOPIC_STYLE[name] || FALLBACK

// 큰 주제별 작성 예시 (아쉬운 예 / 좋은 예)
const EXAMPLES = {
  '경영기획': { bad: '사업 전략', good: '신규 시장 진입을 위한 3개년 사업 전략 수립' },
  '인사·교육': { bad: '교육 계획', good: '신입사원 온보딩 90일 프로그램 개선' },
  '영업·마케팅': { bad: '매출 올리기', good: '해외 거래처 3곳 신규 확보를 위한 영업 계획' },
  '정보기술': { bad: 'IT 개선', good: '수작업 보고서 3종 업무 자동화' },
  '총무·재무': { bad: '비용 줄이기', good: '연간 사무비용 10% 절감 계획' },
}

// 홈 화면의 큰 주제 타일 (누르면 입력 창이 열려요)
export function TopicTile({ topic, onClick }) {
  const s = styleOf(topic.name)
  return (
    <button onClick={onClick}
      className="lift rounded-[28px] p-6 min-h-40 flex flex-col justify-between text-left"
      style={{ background: s.bg }}>
      <span className="text-4xl leading-none">{s.emoji}</span>
      <span className="flex items-center justify-between w-full">
        <span className="font-bold text-lg">{topic.name}</span>
        <span className="w-10 h-10 rounded-full bg-white/70 flex items-center justify-center text-lg">→</span>
      </span>
    </button>
  )
}

// 큰 주제를 누르면 열리는 입력 창
// 주제를 쓰고 Enter(또는 생성 버튼)를 누르면 onPick(주제, 큰 주제 이름) 으로 바로 기획서를 만들어요.
// 오른쪽 위 ? 를 누르면 작성 요령(아쉬운 예 / 좋은 예)이 펼쳐져요.
export default function SubTopicSheet({ topic, onPick, onClose, disabled }) {
  const [text, setText] = useState('')
  const [showTip, setShowTip] = useState(false)
  const inputRef = useRef(null)

  // 창이 열릴 때마다 입력칸을 비우고, 작성 요령은 접고, 커서를 넣어요
  useEffect(() => {
    if (!topic) return
    setText('')
    setShowTip(false)
    const t = setTimeout(() => inputRef.current?.focus(), 60)
    return () => clearTimeout(t)
  }, [topic])

  // Esc 키로 닫기
  useEffect(() => {
    if (!topic) return
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [topic, onClose])

  if (!topic) return null

  const s = styleOf(topic.name)
  const ex = EXAMPLES[topic.name] || { bad: '업무 개선', good: topic.subs[0] }
  const submit = () => {
    const v = text.trim()
    if (!v || disabled) return
    onPick(v, topic.name)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4 print:hidden">
      <style>{`
        @keyframes tt-fade { from { opacity: 0 } to { opacity: 1 } }
        @keyframes tt-up { from { opacity: 0; transform: translateY(24px) } to { opacity: 1; transform: none } }
        @keyframes tt-tip { from { opacity: 0; transform: translateY(-6px) } to { opacity: 1; transform: none } }
      `}</style>

      {/* 어두운 배경: 누르면 닫혀요 */}
      <div onClick={onClose} className="absolute inset-0 bg-black/30"
        style={{ animation: 'tt-fade .2s ease' }} />

      {/* 창 */}
      <div className="relative w-full max-w-md bg-white rounded-[28px] p-5 shadow-2xl"
        style={{ animation: 'tt-up .3s ease' }}>
        <div className="flex items-center gap-3 mb-4">
          <div className="w-14 h-14 rounded-2xl flex items-center justify-center text-3xl"
            style={{ background: s.bg }}>{s.emoji}</div>
          <div className="flex-1 min-w-0">
            <div className="text-xs text-slate-500">큰 주제</div>
            <div className="text-2xl font-black">{topic.name}</div>
          </div>
          <button onClick={onClose} aria-label="닫기"
            className="w-9 h-9 rounded-full hover:bg-slate-100 text-slate-500 text-xl">✕</button>
        </div>

        <div className="flex items-center justify-between mb-2">
          <div className="text-sm font-bold">어떤 업무를 기획할까요?</div>
          <button onClick={() => setShowTip((v) => !v)} aria-label="작성 요령 보기"
            className={`w-6 h-6 rounded-full text-xs font-black transition ${showTip ? 'bg-violet-600 text-white' : 'bg-violet-100 text-violet-700 hover:bg-violet-200'}`}>
            ?
          </button>
        </div>

        <div className="border-2 border-violet-300 rounded-2xl p-3 bg-violet-50/50">
          <div className="flex items-center gap-2">
            <input ref={inputRef} value={text} onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && submit()}
              placeholder={`예: ${ex.good}`}
              className="flex-1 min-w-0 bg-white rounded-xl px-4 py-3 text-sm outline-none border border-violet-200 focus:border-violet-400" />
            <button onClick={submit} disabled={disabled || !text.trim()}
              className="bg-[#1f1d2b] text-white font-bold text-sm px-5 py-3 rounded-xl disabled:opacity-50">
              {disabled ? '생성 중...' : '생성'}
            </button>
          </div>
        </div>

        {/* ? 를 누르면 펼쳐지는 작성 요령 */}
        {showTip && (
          <div className="mt-3 bg-slate-50 rounded-2xl px-4 py-3 text-xs leading-6"
            style={{ animation: 'tt-tip .2s ease' }}>
            <div className="text-red-700">아쉬운 예 · {ex.bad}</div>
            <div className="text-emerald-700 font-bold">좋은 예 · {ex.good}</div>
            <div className="text-slate-500">대상 · 목표 · 숫자를 넣어 쓰세요.</div>
          </div>
        )}
      </div>
    </div>
  )
}