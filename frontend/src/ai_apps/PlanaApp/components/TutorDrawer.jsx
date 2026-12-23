import { Fragment, useState, useEffect, useRef, useSyncExternalStore } from 'react'
import { useDispatch, useSelector, setProject } from '../store'
import apiClient from '../../../api/client'

const MAX_Q = 500        // 질문 한 번의 글자 수 (서버와 같아요)
const MAX_HISTORY = 10   // AI 에게 기억시킬 앞 대화 줄 수 (서버와 같아요)

const GREETING = '안녕하세요! 이 기획서에 대해 궁금한 걸 물어보세요. 다른 기획서가 궁금하면 제목을 말해 주세요.'

const INTRO_KEY = 'plana_tutor_intro'   // 처음 안내를 이미 봤는지 (이 브라우저에 기억해요)
const INTRO = '안녕하세요! 기획서를 같이 다듬어 드리는 AI예요.\n이런 걱정이 있을 때 아래 버튼을 눌러 보세요.\n다른 기획서가 궁금하면 제목을 말해 주세요.\n(처음 한 번만 보여 드려요)'
const GREET_MSG = { sender: 'ai', text: '', plain: true, greet: true }   // 첫 안내 말풍선 (글은 상황에 맞게 그때그때 정해요)

// 기능 이름 대신 걱정하는 말로 쓴 버튼 (누르면 이 말이 질문으로 전송돼요)
const HELPERS = {
  dir:  { label: '🧭 어느 쪽으로 가는 게 좋을까?', ask: '어느 쪽으로 가는 게 좋을까?' },
  ask:  { label: '🙋 팀장님이 뭘 물어볼까?',      ask: '팀장님이 뭘 물어볼까?' },
  risk: { label: '🚧 어디서 막힐 수 있어?',        ask: '어디서 막힐 수 있어?' },
  step: { label: '🪜 단계별로 나눠 줘',            ask: '단계별로 나눠 줘' },
}
// AI 가 먼저 건네는 말 (기획서 상태에 따라 달라져요)
const NUDGE = {
  dir:  '기획서를 훑어봤어요. 어느 쪽에 힘을 줄지 방향부터 정하면 일정과 기대 효과가 더 탄탄해져요. 후보를 볼까요?',
  step: '추진 일정이 아직 간단해요. 단계별로 나누면 진행하기 쉬워져요. 같이 나눠 볼까요?',
  risk: '담당자나 일정 담당이 비어 있는 곳이 있어요. 막힐 만한 곳을 같이 찾아볼까요?',
  ask:  '기획서가 거의 갖춰졌어요. 결재받기 전에 팀장님이 물어볼 만한 질문을 미리 볼까요?',
}
const NUDGE_NONE = '이 기획서에 대해 궁금한 걸 물어보세요. 아래 버튼을 눌러도 돼요. 다른 기획서가 궁금하면 제목을 말해 주세요.'

// AI 도우미 버튼 -> 서버에 보낼 종류
const KIND_OF = { dir: 'direction', ask: 'questions', risk: 'risks', step: 'steps' }
// 카드로 보여 주는 말풍선 종류 (저장된 대화에서도 같은 카드로 다시 그려요)
const CARD_KINDS = ['direction', 'apply', 'questions', 'answer', 'risks', 'steps']
// 카드 아래에 붙는 "다음 할 일" 안내와, 그때 보여 줄 버튼
const NEXT = {
  direction: '',
  apply: '👉 다음으로 팀장님이 뭘 물어볼지 미리 볼까요?',
  questions: '👉 막힐 만한 곳도 같이 찾아볼까요?',
  answer: '👉 다른 질문도 답해 보거나, 막힐 만한 곳을 찾아볼까요?',
  risks: '👉 단계별로 나눠 볼까요?',
  steps: '👉 결재받기 전에 팀장님 질문도 미리 볼까요?',
}
const FOLLOW = {
  direction: ['ask', 'step'], apply: ['ask', 'risk'], questions: ['risk', 'step'],
  answer: ['risk', 'step'], risks: ['step', 'ask'], steps: ['ask', 'risk'],
}
const CARD_INTRO = {
  direction: () => '세 가지 방향이 가능해요. 추천하는 순서대로예요.',
  apply: (d) => `'${d.choice || ''}' 방향에 맞춰 이렇게 쓸 수 있어요.`,
  questions: () => '이런 질문이 나올 수 있어요. 중요한 순서대로예요.',
  answer: () => '이렇게 답할 수 있어요.',
  risks: () => '막힐 만한 곳이에요. 중요한 순서대로예요.',
  steps: () => '빠른 성과부터 순서대로 나눴어요.',
}
// ----- 자동 분석 (AI 가 기획서를 미리 읽고 알려 주는 알림) -----
const AUTO_KEY = 'plana_tutor_auto'   // 자동 분석을 쓰는지 ('0' 이면 꺼 둔 거예요. 이 브라우저에 기억해요)
const readAuto = () => { try { return localStorage.getItem(AUTO_KEY) !== '0' } catch { return true } }
const SEV = {
  high: { icon: '🔴', label: '꼭 고쳐요' },
  mid:  { icon: '🟡', label: '보완하면 좋아요' },
  low:  { icon: '⚪', label: '참고' },
}
const ASK_KEY = { direction: 'dir', step: 'step', risk: 'risk', questions: 'ask' }   // 알림의 ask -> 도우미 버튼

// 알림 목록은 버튼(배지)과 서랍이 같이 봐야 해서, 화면 밖에 한 벌만 두고 같이 써요
let snap = { pid: null, items: [], ignored: 0, unseen: 0, analyzed: false, loading: false, auto: readAuto() }
const subs = new Set()
const setSnap = (patch) => { snap = { ...snap, ...patch }; subs.forEach((f) => f()) }
const subscribe = (f) => { subs.add(f); return () => subs.delete(f) }
const useAnalysis = () => useSyncExternalStore(subscribe, () => snap)

const fromView = (pid, v) => (v && v.ok
  ? { pid, items: v.items || [], ignored: v.ignored || 0, unseen: v.unseen || 0, analyzed: !!v.analyzed, loading: false }
  : { pid, loading: false })

// 기획서를 읽어서 알림을 받아 와요 (내용이 그대로면 서버가 다시 읽지 않아요)
async function analyze(pid, force = false) {
  if (!pid) return
  setSnap(snap.pid === pid ? { loading: true } : { pid, items: [], ignored: 0, unseen: 0, analyzed: false, loading: true })
  try {
    const r = await apiClient.post('/api/plana/tutor/analysis/run', { project_id: pid, force })
    if (snap.pid === pid) setSnap(fromView(pid, r.data))
  } catch {
    if (snap.pid === pid) setSnap({ loading: false })
  }
}
// 자동 분석이 꺼져 있을 때: AI 를 부르지 않고 저장된 알림만 가져와요
async function loadStored(pid) {
  if (!pid) return
  if (snap.pid !== pid) setSnap({ pid, items: [], ignored: 0, unseen: 0, analyzed: false, loading: false })
  try {
    const r = await apiClient.get(`/api/plana/tutor/analysis/${pid}`)
    if (snap.pid === pid) setSnap(fromView(pid, r.data))
  } catch { /* 못 불러와도 괜찮아요 */ }
}
async function actOn(pid, what, body = {}) {          // seen / dismiss / restore
  try {
    const r = await apiClient.post(`/api/plana/tutor/analysis/${what}`, { project_id: pid, ...body })
    if (snap.pid === pid) setSnap(fromView(pid, r.data))
  } catch { /* 안 돼도 대화는 계속돼요 */ }
}
const setAuto = (on) => {
  try { localStorage.setItem(AUTO_KEY, on ? '1' : '0') } catch { /* 저장이 안 돼도 괜찮아요 */ }
  setSnap({ auto: on })
}
// 기획서 내용이 바뀌었는지 알아보는 지문
const planKey = (p) => (p ? JSON.stringify([p.id, p.overview, p.market_analysis, p.schedule, p.expected_effect, p.team, p.org]) : '')

const chipBtn = 'text-[11px] font-bold bg-indigo-600 text-white rounded-full px-3 py-1 hover:bg-indigo-700 disabled:opacity-50'
const cardBox = 'bg-white border border-indigo-200 rounded-xl px-3 py-2.5 mt-2'

// 제목만 보이고, 누르면 내용이 펼쳐지는 목록 (한 번에 하나만 펼쳐져요)
const LEVEL = {
  high: { label: '높음', cls: 'bg-red-100 text-red-700' },
  mid:  { label: '보통', cls: 'bg-amber-100 text-amber-800' },
  low:  { label: '낮음', cls: 'bg-slate-100 text-slate-600' },
}
function AccList({ items }) {
  const [open, setOpen] = useState(null)   // 펼쳐진 항목의 id (id 가 없으면 순서 번호)
  return (
    <>
      {items.map((it, i) => {
        const k = it.id ?? i
        const on = open === k
        const lv = it.badge || LEVEL[it.level]   // 중요도가 없는 예전 카드는 표시 없이 그려요
        return (
          <div key={i} className={`bg-white rounded-xl mt-2 overflow-hidden border ${on ? 'border-indigo-500 shadow-[0_0_0_3px_rgba(79,70,229,0.12)]' : 'border-indigo-200'}`}>
            <button type="button" aria-expanded={on} onClick={() => setOpen(on ? null : k)}
              className="w-full flex items-center gap-2 px-3 py-2.5 text-left hover:bg-indigo-50/60">
              {it.icon
                ? <span className="shrink-0 w-5 text-center text-[14px] leading-none" aria-hidden="true">{it.icon}</span>
                : <span className="shrink-0 w-5 h-5 rounded-full bg-indigo-600 text-white text-[11px] font-extrabold flex items-center justify-center">{i + 1}</span>}
              <b className="flex-1 min-w-0 text-[12.5px] text-indigo-950">{it.title}</b>
              {lv && <span className={`shrink-0 text-[10.5px] font-extrabold px-1.5 py-px rounded-full ${lv.cls}`}>{lv.label}</span>}
              <span className="shrink-0 text-[11px] text-slate-400" aria-hidden="true">{on ? '▴' : '▾'}</span>
            </button>
            {on && <div className="px-3 pb-3 pl-10">{it.body}</div>}
          </div>
        )
      })}
      {open === null && items.length > 1 && <div className="mt-1.5 text-center text-[11px] text-slate-400">제목을 누르면 내용이 보여요</div>}
    </>
  )
}

// 자유 질문 답변 속 "[높음] 제목 :: 내용" 줄들을 읽어요. 2개 미만이거나 모양이 섞였으면 null (그대로 글로 보여 줘요)
const POINT_LINE = /^\s*(?:[-•·*]|\d+[.)])?\s*\[\s*(높음|보통|낮음)\s*\]\s*(.+?)\s*::\s*(.+)$/
const LV_KEY = { 높음: 'high', 보통: 'mid', 낮음: 'low' }
const LV_RANK = { high: 0, mid: 1, low: 2 }
function parsePoints(text) {
  const intro = [], points = [], outro = []
  for (const line of String(text || '').split('\n')) {
    const m = line.match(POINT_LINE)
    if (m) {
      if (outro.length) return null
      points.push({ level: LV_KEY[m[1]], title: m[2], body: m[3] })
    } else if (line.trim()) {
      (points.length ? outro : intro).push(line.trim())
    }
  }
  if (points.length < 2) return null
  points.sort((a, b) => LV_RANK[a.level] - LV_RANK[b.level])   // 서버가 이미 정렬했지만 한 번 더 확인해요 (순서는 그대로 지켜요)
  return { intro: intro.join(' '), points, outro: outro.join(' ') }
}

// 서버가 준 도우미 답 -> 말풍선 (text 는 AI 가 앞 대화로 기억할 짧은 요약이에요)
function bubbleOf(d, extra) {
  if (d.kind === 'direction') return { kind: 'direction', data: { options: d.options }, text: `세 가지 방향이 가능해요: ${d.options.map((o) => o.title).join(', ')}.` }
  if (d.kind === 'direction_apply') return { kind: 'apply', data: { choice: extra.choice, suggestions: d.suggestions }, text: `'${extra.choice}' 방향에 맞춘 개요·기대 효과 문장을 제안했어요.` }
  if (d.kind === 'questions') return { kind: 'questions', data: { questions: d.questions }, text: `예상 질문: ${d.questions.map((q) => q.q).join(' / ')}` }
  if (d.kind === 'answer') return { kind: 'answer', data: { question: extra.question, title: d.title, text: d.text }, text: `${d.title}: ${d.text}` }
  if (d.kind === 'risks') return { kind: 'risks', data: { risks: d.risks }, text: `막힐 곳: ${d.risks.map((r) => r.title).join(' / ')}` }
  return { kind: 'steps', data: { steps: d.steps, schedule: d.schedule }, text: `단계: ${d.steps.map((x) => x.title).join(' / ')}` }
}

const lineCount = (t) => (t || '').split('\n').filter((l) => l.trim()).length

// 지금 기획서 상태를 보고, 보여 줄 버튼(최대 3개)과 AI 가 먼저 할 말을 정해요
function adviceFor(p, intro) {
  const all = ['dir', 'ask', 'risk', 'step']
  if (intro || !p) return { keys: all, top: null }
  const org = p.org || {}
  const sch = lineCount(p.schedule)
  const members = Array.isArray(org.team_members) ? org.team_members.length : lineCount(p.team)
  const assign = org.team_assign || []
  let unassigned = 0
  for (let i = 0; i < sch; i++) if (!assign[i]) unassigned++
  const picks = []
  if ((p.overview || '').trim().length < 100 || !/\d/.test(p.expected_effect || '')) picks.push('dir')
  if (sch < 4) picks.push('step')
  if (members === 0 || unassigned > 0) picks.push('risk')
  if (sch >= 3 && members > 0) picks.push('ask')
  const top = picks[0] || null
  for (const k of all) if (!picks.includes(k)) picks.push(k)
  return { keys: picks.slice(0, 3), top }
}

// 추천 질문 묶음 (누르면 바로 질문이 전송돼요)
const GROUPS = [
  { key: 'sum', label: '📋 요약', items: ['이 기획서를 3줄로 요약해줘', '이번 주 현황 알려줘', '담당자별로 맡은 일을 정리해줘'] },
  { key: 'chk', label: '🔍 점검', items: ['부족한 점을 알려줘', '일정에서 위험한 부분이 있어?', '담당자가 없는 일정이 있어?'] },
  { key: 'rec', label: '💡 추천', items: ['지금 가장 먼저 할 일이 뭐야?', '소통 계획에 뭘 넣으면 좋을까?'] },
]

// 말풍선 <-> 저장용 모양 바꾸기 (서버에는 안내 말풍선을 빼고 저장해요)
const toSaved = (m) => ({
  sender: m.sender, text: m.text || '', tag: m.tag || '', plain: !!m.plain,
  kind: m.kind || (m.candidates ? 'candidates' : ''),
  data: m.data ?? m.candidates ?? null,
})
const fromSaved = (m) => (m.kind === 'candidates'
  ? { sender: m.sender, text: m.text, tag: m.tag || '', candidates: m.data }
  : { sender: m.sender, text: m.text, tag: m.tag || '', kind: m.kind || '', data: m.data ?? null })

// '2026-12-10 11:07' -> '오늘 11:07' / '12월 9일'
const when = (s) => {
  if (!s) return ''
  const [d, t] = s.split(' ')
  const n = new Date()
  const today = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`
  if (d === today) return `오늘 ${t || ''}`.trim()
  const [, mo, da] = d.split('-')
  return `${+mo}월 ${+da}일`
}

// 오른쪽 아래에 떠 있는 "AI Tutor" 버튼
export function TutorButton({ onClick }) {
  const { currentProject: p } = useSelector((s) => s.plana)
  const a = useAnalysis()
  const key = planKey(p)

  // 기획서를 열었거나 내용이 바뀌면, 잠깐 쉬었다가 조용히 미리 읽어 봐요
  useEffect(() => {
    if (!p || !a.auto) return
    const t = setTimeout(() => analyze(p.id), 1500)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, a.auto])

  const n = a.auto && p && a.pid === p.id ? a.unseen : 0
  return (
    <button onClick={onClick}
      className="lift fixed bottom-6 right-6 z-30 flex items-center gap-2 bg-[#1f1d2b] text-white rounded-full px-5 py-3 text-sm font-bold shadow-xl print:hidden">
      <span className="w-2 h-2 rounded-full bg-emerald-400" />
      AI Tutor
      {n > 0 && (
        <span aria-label={`새 알림 ${n}개`}
          className="absolute -top-1.5 -right-1 min-w-[20px] h-5 px-1 rounded-full bg-rose-500 text-white text-[11px] font-extrabold flex items-center justify-center">{n}</span>
      )}
    </button>
  )
}

// 오른쪽에서 밀려 나오는 AI Tutor 대화창. open 이 true 일 때만 보여요
export default function TutorDrawer({ open, onClose, onChanged, onInsert }) {
  const dispatch = useDispatch()
  const { currentProject: p } = useSelector((s) => s.plana)
  const [msgs, setMsgs] = useState([GREET_MSG])   // 대화 (plain: 기억시키지 않는 안내)
  const [question, setQuestion] = useState('')
  const [thinking, setThinking] = useState(false)   // AI Tutor 가 답변을 쓰는 중인지
  const [target, setTarget] = useState(null)        // 제목으로 찾은 다른 기획서 { id, idea } (없으면 지금 열린 기획서)
  const [flash, setFlash] = useState(false)         // 기획서가 방금 바뀌었다는 표시
  const [group, setGroup] = useState(null)          // 고른 추천 질문 묶음 (없으면 상황에 맞는 버튼을 보여 줘요)
  const [intro, setIntro] = useState(() => {          // 처음 열어 보는 사람인지
    try { return !localStorage.getItem(INTRO_KEY) } catch { return false }
  })
  const [view, setView] = useState('chat')          // chat(대화) / list(이전 대화 목록)
  const [chats, setChats] = useState(null)          // 이전 대화 목록 (null: 아직 안 불러옴)
  const [listErr, setListErr] = useState('')
  const [delAsk, setDelAsk] = useState(null)        // 삭제를 한 번 누른 대화 번호 (한 번 더 눌러야 지워요)
  const bottomRef = useRef(null)
  const a = useAnalysis()
  const [showAll, setShowAll] = useState(false)     // 알림을 모두 펼쳤는지 (처음엔 3개만)
  const [setOpen, setSetOpen] = useState(false)     // 알림 설정이 펼쳐져 있는지
  const [askReq, setAskReq] = useState(null)        // 편집 화면의 ✨ 버튼이 보낸 부탁 (서랍이 열리면 처리해요)
  const fnRef = useRef({})                          // 아래에서 만드는 send / runHelper 를 위쪽 효과에서 쓰려고 담아 둬요

  // ----- 대화 저장 (서버의 "대화 노트") -----
  const chatIdRef = useRef(null)      // 지금 대화의 저장 번호 (없으면 아직 저장 전)
  const savedLen = useRef(0)          // 마지막으로 저장한 말풍선 수
  const sessionRef = useRef(0)        // 새 대화·불러오기를 할 때마다 올라가요 (옛 저장 결과가 섞이지 않게)
  const savingRef = useRef(false)
  const pendingRef = useRef(null)

  const persist = async (list, projectId) => {
    if (savingRef.current) { pendingRef.current = [list, projectId]; return }
    savingRef.current = true
    const session = sessionRef.current
    try {
      const r = await apiClient.put('/api/plana/tutor/chats', {
        id: chatIdRef.current, project_id: projectId ?? null, messages: list.map(toSaved),
      })
      if (session === sessionRef.current && r.data?.id) chatIdRef.current = r.data.id
    } catch { /* 저장이 안 돼도 대화는 계속돼요 */ }
    savingRef.current = false
    if (pendingRef.current) {
      const [l, pid] = pendingRef.current
      pendingRef.current = null
      persist(l, pid)
    }
  }

  // 답변이 끝나면 대화를 저장해요 (내가 한 말이 있고, 말풍선이 늘었을 때만)
  useEffect(() => {
    if (thinking) return
    if (!msgs.some((m) => m.sender === 'user')) return
    if (savedLen.current === msgs.length) return
    savedLen.current = msgs.length
    persist(msgs, p?.id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [msgs, thinking])

  // 화면에서 다른 기획서를 열면 AI Tutor 도 그 기획서를 봐요
  useEffect(() => { setTarget(null) }, [p?.id])

  // 대화창을 다시 열면 대화 화면부터 보여요
  useEffect(() => { if (open) setView('chat') }, [open])

  // 서랍을 열면 기획서를 읽은 결과를 가져와요 (자동 분석이 꺼져 있으면 저장된 것만)
  useEffect(() => {
    if (!open || !p) return
    if (a.auto) analyze(p.id)
    else loadStored(p.id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, p?.id, a.auto])

  // 알림을 화면에 보여 줬으면 '봤어요' 로 표시해서 배지를 지워요
  const shown = !!(open && p && a.pid === p.id && a.unseen > 0 && view === 'chat')
  useEffect(() => {
    if (shown) actOn(p.id, 'seen')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown])

  // 편집 화면의 "✨ AI에게 물어보기" 신호를 받아 둬요 (서랍은 Planner 가 열어 줘요)
  useEffect(() => {
    const on = (e) => {
      const d = (e && e.detail) || {}
      if (['dir', 'step', 'ask', 'risk', 'free'].includes(d.key)) setAskReq({ key: d.key, question: d.question || '', at: Date.now() })
    }
    window.addEventListener('plana:ask-ai', on)
    return () => window.removeEventListener('plana:ask-ai', on)
  }, [])

  // 서랍이 열려 있고 AI 가 쉬는 중이면, 부탁받은 도우미를 바로 불러 줘요 (8초 넘게 묵은 부탁은 버려요)
  useEffect(() => {
    if (!open || !askReq || !p || thinking) return
    setAskReq(null)
    if (Date.now() - askReq.at > 8000) return
    if (askReq.key === 'free') fnRef.current.send(askReq.question)
    else fnRef.current.runHelper(askReq.key)
  }, [open, askReq, p?.id, thinking])   // eslint-disable-line react-hooks/exhaustive-deps

  // 처음 안내는 한 번만 보여 줘요 (열어 본 뒤에는 기억해 둬요)
  useEffect(() => {
    if (!(open && intro)) return
    try { localStorage.setItem(INTRO_KEY, '1') } catch { /* 저장이 안 돼도 괜찮아요 */ }
  }, [open, intro])

  // 새 말풍선이 생기면 맨 아래로 스크롤
  useEffect(() => {
    if (open && view === 'chat') bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [msgs.length, thinking, open, view])

  // Esc 키로 닫기
  useEffect(() => {
    if (!open) return
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  const current = target || (p ? { id: p.id, idea: p.idea } : null)   // 지금 질문이 향하는 기획서

  const newChat = () => {
    if (thinking) return
    sessionRef.current += 1
    chatIdRef.current = null
    savedLen.current = 0
    pendingRef.current = null
    setMsgs([GREET_MSG])
    setIntro(false)
    setTarget(null)
    setFlash(false)
    setView('chat')
  }

  // 🕘 버튼: 이전 대화 목록을 열고 닫아요
  const toggleList = async () => {
    if (view === 'list') { setView('chat'); return }
    setView('list')
    setDelAsk(null)
    setListErr('')
    try {
      const r = await apiClient.get('/api/plana/tutor/chats')
      setChats(r.data.chats || [])
    } catch {
      setChats([])
      setListErr('대화 목록을 불러오지 못했어요. 백엔드를 확인해 주세요.')
    }
  }

  // 목록에서 대화를 눌렀을 때: 그 대화를 불러와서 이어서 말할 수 있어요
  const openChat = async (c) => {
    if (thinking) return
    try {
      const r = await apiClient.get(`/api/plana/tutor/chats/${c.id}`)
      const list = (r.data.messages || []).map(fromSaved)
      sessionRef.current += 1
      chatIdRef.current = c.id
      pendingRef.current = null
      const next = [{ sender: 'ai', text: GREETING, plain: true }, ...list]   // 불러온 대화 맨 위에는 옛 안내 문장을 그대로 둬요
      savedLen.current = next.length         // 불러온 직후에는 다시 저장하지 않아요
      setMsgs(next)
      setTarget(null)
      setFlash(false)
      setView('chat')
    } catch {
      setListErr('이 대화를 불러오지 못했어요.')
    }
  }

  // 목록에서 ✕: 한 번 누르면 "삭제?", 한 번 더 누르면 지워요
  const removeChat = async (c) => {
    if (delAsk !== c.id) { setDelAsk(c.id); return }
    try {
      await apiClient.delete(`/api/plana/tutor/chats/${c.id}`)
      setChats((list) => (list || []).filter((x) => x.id !== c.id))
      if (chatIdRef.current === c.id) {         // 지금 열려 있는 대화를 지웠으면 새 대화처럼 시작해요
        sessionRef.current += 1
        chatIdRef.current = null
        savedLen.current = 0
        setMsgs([GREET_MSG])
      }
    } catch {
      setListErr('대화를 지우지 못했어요.')
    }
    setDelAsk(null)
  }

  // text: 질문, pickId: 후보 버튼으로 고른 기획서 번호
  const send = async (text, pickId) => {
    const q = (text || '').trim()
    if (!q || thinking) return
    setView('chat')
    if (q.length > MAX_Q) {
      setMsgs((m) => [...m, { sender: 'ai', text: `질문은 ${MAX_Q}자까지 쓸 수 있어요. (지금 ${q.length}자) 조금 줄여 주세요.`, plain: true }])
      return
    }
    // 앞 대화 (최근 10줄, 안내 말풍선은 빼요)
    const history = msgs.filter((m) => !m.plain).slice(-MAX_HISTORY).map((m) => ({ sender: m.sender, text: m.text }))
    setQuestion('')
    setMsgs((m) => [...m, { sender: 'user', text: q }])
    setThinking(true)
    const before = current?.id
    try {
      const res = await apiClient.post('/api/plana/tutor/chat', {
        message: q,
        current_idea: current?.idea || '',
        project_id: pickId ?? current?.id ?? null,
        open_id: p?.id ?? null,
        history,
      })
      const d = res.data
      setMsgs((m) => [...m, { sender: 'ai', text: d.reply, tag: d.project?.idea || '', candidates: d.candidates || null, next: Array.isArray(d.next) ? d.next.slice(0, 2) : [] }])
      if (d.project) {
        // 질문에 제목이 있어서 다른 기획서로 바뀌었어요 (화면에서 열린 기획서는 그대로예요)
        setTarget(d.project.id === p?.id ? null : { id: d.project.id, idea: d.project.idea })
        if (d.project.id !== before) {
          setFlash(true)
          setTimeout(() => setFlash(false), 3000)
        }
      }
      if (d.updated && p && d.project?.id === p.id) {
        // AI 가 일정이나 담당자를 고쳤으니 화면의 기획서를 최신으로 다시 불러옴
        const fresh = await apiClient.get(`/api/plana/projects/${p.id}`)
        dispatch(setProject(fresh.data))
        onChanged()
      }
    } catch {
      setMsgs((m) => [...m, { sender: 'ai', text: '답변을 가져오지 못했어요. 백엔드를 확인해 주세요.', plain: true }])
    }
    setThinking(false)
  }

  // ----- AI 도우미 (방향 후보 / 팀장님 질문 / 막힐 곳 / 단계 나누기) -----
  // userText: 내가 말한 것처럼 보여 줄 글, body: 서버에 보낼 내용, extra: 말풍선에 같이 저장할 값
  const runAssist = async (userText, body, extra = {}) => {
    if (thinking || !p) return
    setView('chat')
    setMsgs((m) => [...m, { sender: 'user', text: userText }])
    setThinking(true)
    try {
      const r = await apiClient.post('/api/plana/tutor/assist', { project_id: p.id, ...body })
      const d = r.data
      if (d.ok) setMsgs((m) => [...m, { sender: 'ai', tag: p.idea, ...bubbleOf(d, extra) }])
      else setMsgs((m) => [...m, { sender: 'ai', text: d.error || 'AI 도우미가 답하지 못했어요.', plain: true }])
    } catch {
      setMsgs((m) => [...m, { sender: 'ai', text: '답변을 가져오지 못했어요. 백엔드를 확인해 주세요.', plain: true }])
    }
    setThinking(false)
  }

  // 상황별 버튼: 기획서가 열려 있으면 도우미로, 없으면 평소 질문으로 보내요
  const runHelper = (k) => (p ? runAssist(HELPERS[k].ask, { kind: KIND_OF[k] }) : send(HELPERS[k].ask))
  fnRef.current = { send, runHelper }
  // 방향 카드의 [이 방향으로]
  const runApply = (o) => runAssist(o.title, { kind: 'direction_apply', choice: o.title, detail: `${o.pros} ${o.cons}` }, { choice: o.title })
  // 질문 카드의 [답변 만들기]
  const runAnswer = (q) => runAssist(q.q, { kind: 'answer', question: q.q }, { question: q.q })

  // [수정 화면에 넣기]: 문서를 바로 고치지 않고, 수정 화면에 글만 넣어 줘요 (저장은 내가 해요)
  const insert = async (payload) => {
    let note
    if (onInsert) {
      let ok = false
      try { ok = await onInsert(payload) } catch { ok = false }
      note = ok ? '수정 화면에 넣었어요. 직접 고친 뒤 저장해야 문서에 반영돼요.' : '수정 화면에 넣지 못했어요. 아래 글을 복사해서 붙여 넣어 주세요.'
      if (ok) { setMsgs((m) => [...m, { sender: 'ai', text: note, plain: true }]); return }
    }
    let copied = false
    try { await navigator.clipboard.writeText(payload.text || ''); copied = true } catch { /* 복사가 막혀도 괜찮아요 */ }
    setMsgs((m) => [...m, { sender: 'ai', plain: true, text: (note ? note + ' ' : '문서에 바로 넣는 기능은 아직 연결 전이에요. ') + (copied ? '글을 복사해 뒀으니 수정 화면에 붙여 넣어 주세요.' : '글을 직접 선택해서 복사해 주세요.') }])
  }

  // 후보 버튼을 눌렀을 때: 그 기획서를 골라서 제목을 질문으로 보내요 (앞 대화를 보고 AI 가 원래 질문에 답해요)
  const pick = (c) => {
    setTarget({ id: c.id, idea: c.idea })
    send(c.idea, c.id)
  }

  // Enter 는 전송, Shift + Enter 는 줄바꿈 (한글 입력 중에는 전송하지 않아요)
  const onKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      send(question)
    }
  }

  const items = group ? (GROUPS.find((g) => g.key === group) || GROUPS[0]).items : null
  const advice = adviceFor(p, intro)
  // 첫 안내 말풍선: 처음이면 소개, 아니면 기획서 상태에 맞는 한마디
  const greetText = intro ? INTRO : !p ? GREETING : advice.top ? NUDGE[advice.top] : NUDGE_NONE
  const greetTag = !intro && p && advice.top ? p.idea : ''

  // 마지막 도우미 카드가 있으면, 그 다음에 하면 좋은 버튼을 보여 줘요
  const lastRealIdx = msgs.reduce((acc, m, i) => (m.plain ? acc : i), -1)
  const lastReal = lastRealIdx >= 0 ? msgs[lastRealIdx] : null
  const follow = lastReal && lastReal.sender === 'ai' && FOLLOW[lastReal.kind]
  const helperKeys = follow || advice.keys

  // 도우미 카드 안쪽 (방향 후보 / 이 방향으로 쓴 글 / 예상 질문 / 답변 / 막힐 곳 / 단계)
  const cardOf = (m, last) => {
    const d = m.data || {}
    let body = null
    if (m.kind === 'direction') {
      body = (
        <AccList items={(d.options || []).map((o) => ({
          title: o.title,
          body: (
            <>
              <span className="block text-[12px] text-emerald-700">＋ {o.pros}</span>
              <span className="block text-[12px] text-amber-700">－ {o.cons}</span>
              <button onClick={() => runApply(o)} disabled={thinking} className={`${chipBtn} mt-1.5`}>이 방향으로</button>
            </>
          ),
        }))} />
      )
    } else if (m.kind === 'apply') {
      body = (
        <>
          <AccList items={(d.suggestions || []).map((x) => ({
            title: x.label,
            body: (
              <>
                <span className="block text-[12.5px] text-indigo-950 whitespace-pre-line">{x.text}</span>
                <button onClick={() => insert({ target: x.target, mode: 'append', text: x.text, label: x.label })} className={`${chipBtn} mt-1.5`}>✏️ 수정 화면에 넣기</button>
              </>
            ),
          }))} />
          <div className="mt-1.5 text-[11px] text-slate-500">AI 가 정리한 글이에요. 사실과 숫자는 꼭 확인해 주세요.</div>
        </>
      )
    } else if (m.kind === 'questions') {
      body = (
        <AccList items={(d.questions || []).map((q) => ({
          title: q.q,
          level: q.level,
          body: (
            <>
              <span className="block text-[11px] text-slate-500 mb-1">{q.who}님이 물어볼 만해요</span>
              <button onClick={() => runAnswer(q)} disabled={thinking} className={chipBtn}>답변 만들기</button>
            </>
          ),
        }))} />
      )
    } else if (m.kind === 'answer') {
      body = (
        <AccList items={[{
          title: d.title,
          icon: '💬',
          body: (
            <>
              <span className="block text-[12.5px] text-indigo-950 whitespace-pre-line">{d.text}</span>
              <button onClick={() => insert({ target: 'new', title: d.title, text: d.text, label: d.title })} className={`${chipBtn} mt-1.5`}>✏️ 수정 화면에 넣기</button>
            </>
          ),
        }]} />
      )
    } else if (m.kind === 'risks') {
      body = (
        <AccList items={(d.risks || []).map((r) => ({
          title: `🚧 ${r.title}`,
          level: r.level,
          body: (
            <>
              <span className="block text-[12px] text-slate-600">{r.detail}</span>
              <span className="block text-[12px] text-emerald-700 mt-0.5">→ {r.fix}</span>
            </>
          ),
        }))} />
      )
    } else if (m.kind === 'steps') {
      body = (
        <>
          <AccList items={[
            ...(d.steps || []).map((x) => ({
              title: x.title,
              body: <span className="block text-[12px] text-slate-600">{x.detail}</span>,
            })),
            ...((d.schedule || []).length > 0 ? [{
              title: '추진 일정 초안',
              icon: '📅',
              body: (
                <>
                  <span className="block text-[12px] text-indigo-950 whitespace-pre-line">{d.schedule.join('\n')}</span>
                  <button onClick={() => insert({ target: 'schedule', mode: 'append', text: d.schedule.join('\n'), label: '추진 일정 초안' })} className={`${chipBtn} mt-1.5`}>✏️ 일정 초안으로 넣기</button>
                </>
              ),
            }] : []),
          ]} />
        </>
      )
    }
    return (
      <>
        {CARD_INTRO[m.kind](d)}
        {body}
        {last && NEXT[m.kind] && <div className="mt-2.5 text-[12px] font-bold text-indigo-700">{NEXT[m.kind]}</div>}
      </>
    )
  }

  // 자유 질문 답변: "[높음] 제목 :: 내용" 줄이 2개 이상이면 제목만 보여 주고, 아니면 글 그대로 보여 줘요
  const pointsView = (m) => {
    const pts = m.sender === 'ai' && !m.kind ? parsePoints(m.text) : null
    if (!pts) return m.text
    return (
      <>
        {pts.intro}
        <AccList items={pts.points.map((x) => ({
          title: x.title,
          level: x.level,
          body: <span className="block text-[12px] text-slate-600">{x.body}</span>,
        }))} />
        {pts.outro && <div className="mt-2">{pts.outro}</div>}
      </>
    )
  }

  // 알림의 [채우기]: 알림 종류에 맞는 도우미를 바로 이어서 불러 줘요 (글은 내가 확인하고 넣어요)
  const fillAlert = (it) => {
    if (thinking || !p) return
    if (it.ask && ASK_KEY[it.ask]) { runHelper(ASK_KEY[it.ask]); return }
    if (it.where === 'team') {
      setMsgs((m) => [...m, { sender: 'ai', plain: true, text: `'${it.title}' → 위쪽 메뉴의 '팀원 관리'에서 담당자 명단과 일정별 담당을 확인해 주세요. 고치고 나면 알림이 사라져요.` }])
    } else if (it.where === 'market_analysis') {
      send('현황 분석에 어떤 내용을 더 쓰면 좋을까?')
    } else {
      send(`'${it.title}' 문제를 어떻게 고치면 좋을까?`)
    }
  }

  // 첫 안내 바로 아래에 나오는 "미리 읽어 본 결과" 말풍선
  const mineNow = p && a.pid === p.id
  const list = mineNow ? a.items : []
  const visible = showAll ? list : list.slice(0, 3)
  const alertsBubble = !p ? null : (
    <div className="rounded-[18px] px-4 py-3 text-[13px] leading-relaxed max-w-[92%] bg-indigo-50 border border-indigo-200 text-indigo-950">
      {!a.auto && list.length === 0 ? (
        <>자동 분석이 꺼져 있어요. 필요할 때 직접 분석해 볼 수 있어요.</>
      ) : a.loading && list.length === 0 ? (
        <>기획서를 미리 읽는 중이에요...</>
      ) : list.length > 0 ? (
        <>👀 기획서를 미리 읽어 봤어요. 확인하면 좋은 곳이 {list.length}곳 있어요.</>
      ) : mineNow && a.analyzed ? (
        <>👀 미리 읽어 봤는데 지금은 걱정되는 곳이 없어요. 👍</>
      ) : (
        <>기획서를 미리 읽지 못했어요. 백엔드가 켜져 있는지 확인해 주세요.</>
      )}
      <AccList items={visible.map((it) => {
        const sv = SEV[it.sev] || SEV.mid
        return {
          id: it.id,
          icon: sv.icon,
          title: it.title,
          badge: { label: sv.label, cls: (LEVEL[it.sev] || LEVEL.mid).cls },
          body: (
            <>
              <span className="block text-[12px] text-slate-600">{it.detail}</span>
              <span className="block text-[11px] text-slate-500 mt-0.5">근거: {it.evidence}{it.ai ? ' · AI 의견' : ''}</span>
              <div className="flex gap-1.5 mt-1.5">
                <button onClick={() => fillAlert(it)} disabled={thinking} className={chipBtn}>{it.ask ? '채우기' : '방법 보기'}</button>
                <button onClick={() => actOn(p.id, 'dismiss', { item_id: it.id })}
                  className="text-[11px] font-bold text-slate-500 border border-slate-300 rounded-full px-3 py-1 hover:bg-slate-50">무시</button>
              </div>
            </>
          ),
        }
      })} />
      {list.length > 3 && (
        <button onClick={() => setShowAll((v) => !v)} className="mt-2 text-[12px] font-bold text-indigo-700 hover:underline">
          {showAll ? '접기 ▴' : `더 보기 (${list.length - 3}) ▾`}
        </button>
      )}
      <div className="mt-2">
        <button onClick={() => setSetOpen((v) => !v)} className="text-[11px] text-slate-500 hover:underline">⚙ 알림 설정 {setOpen ? '▴' : '▾'}</button>
      </div>
      {setOpen && (
        <div className="mt-1.5 flex flex-col gap-1.5">
          <button onClick={() => setAuto(!a.auto)}
            className="text-left text-[12px] bg-white border border-indigo-200 rounded-xl px-3 py-1.5 hover:border-indigo-500">
            자동 분석: <b>{a.auto ? '켜짐' : '꺼짐'}</b> <span className="text-slate-500">(누르면 {a.auto ? '끄기' : '켜기'})</span>
          </button>
          <button onClick={() => analyze(p.id, true)} disabled={a.loading}
            className="text-left text-[12px] bg-white border border-indigo-200 rounded-xl px-3 py-1.5 hover:border-indigo-500 disabled:opacity-50">
            🔄 지금 다시 분석하기
          </button>
          {mineNow && a.ignored > 0 && (
            <button onClick={() => actOn(p.id, 'restore')}
              className="text-left text-[12px] bg-white border border-indigo-200 rounded-xl px-3 py-1.5 hover:border-indigo-500">
              🙈 무시한 알림 {a.ignored}개 다시 보기
            </button>
          )}
          <span className="text-[10.5px] text-slate-500">AI 는 기획서를 읽기만 해요. 문서는 내가 직접 고치고 저장해야 바뀌어요.</span>
        </div>
      )}
    </div>
  )

  // 이전 대화 목록: 이 기획서의 대화 / 다른 기획서의 대화
  const here = (chats || []).filter((c) => c.project_id && c.project_id === p?.id)
  const others = (chats || []).filter((c) => !(c.project_id && c.project_id === p?.id))
  const row = (c, showIdea) => (
    <div key={c.id}
      className={`flex items-start gap-2 bg-indigo-50 border rounded-xl px-4 py-3 ${chatIdRef.current === c.id ? 'border-indigo-500' : 'border-indigo-200'}`}>
      <button onClick={() => openChat(c)} disabled={thinking} className="flex-1 min-w-0 text-left disabled:opacity-50">
        <span className="block text-[13px] text-indigo-950 truncate">{c.title}</span>
        <span className="block text-[11px] text-slate-500 truncate">
          {showIdea ? `${c.idea || '지워진 기획서'} · ` : ''}{when(c.updated_at)} · 대화 {c.count}개
        </span>
      </button>
      <button onClick={() => removeChat(c)} aria-label="대화 지우기"
        className={`shrink-0 text-[11px] rounded-full px-2 py-0.5 ${delAsk === c.id ? 'bg-rose-500 text-white font-bold' : 'text-slate-400 hover:text-slate-600'}`}>
        {delAsk === c.id ? '삭제?' : '✕'}
      </button>
    </div>
  )

  return (
    <div className="fixed inset-0 z-40 print:hidden">
      {/* 뒤쪽 어두운 막: 누르면 닫혀요 */}
      <div className="fade-in absolute inset-0 bg-slate-900/30" onClick={onClose} />

      {/* 오른쪽에서 밀려 나오는 대화창 */}
      <aside className="slide-in absolute right-0 top-0 h-full w-full sm:w-96 bg-white rounded-l-3xl shadow-2xl flex flex-col p-5 gap-2.5">
        <div className="flex items-center justify-between">
          <h2 className="font-black text-lg flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-400" />AI Tutor
          </h2>
          <div className="flex items-center gap-1.5">
            <button onClick={toggleList} aria-label="이전 대화" title="이전 대화"
              className={`w-7 h-7 rounded-full border border-slate-300 text-[13px] hover:bg-slate-50 ${view === 'list' ? 'bg-indigo-50 border-indigo-400' : ''}`}>🕘</button>
            <button onClick={newChat} disabled={thinking}
              className="text-[11px] font-bold text-slate-600 border border-slate-300 rounded-full px-3 py-1 hover:bg-slate-50 disabled:opacity-40">＋ 새 대화</button>
            <button onClick={onClose} aria-label="닫기"
              className="w-9 h-9 rounded-full hover:bg-slate-100 text-slate-500 text-lg">✕</button>
          </div>
        </div>

        {/* 지금 질문이 향하는 기획서 */}
        <div className={`rounded-[10px] px-3 py-1.5 text-[11.5px] font-bold flex items-center justify-between gap-2 transition-colors ${flash ? 'bg-indigo-200 text-indigo-950' : 'bg-indigo-50 text-indigo-900'}`}>
          <span className="truncate">📄 {current ? current.idea : '선택된 기획서가 없어요'}</span>
          {flash && <span className="shrink-0 text-[10.5px] font-semibold text-indigo-600">방금 바뀜 ✓</span>}
        </div>

        {view === 'list' ? (
          /* 이전 대화 목록 */
          <div className="flex-1 flex flex-col gap-1.5 overflow-y-auto pr-1">
            {chats === null && <p className="text-xs text-slate-400 px-1">불러오는 중...</p>}
            {listErr && <p className="text-xs text-rose-500 px-1">{listErr}</p>}
            {chats && chats.length === 0 && !listErr && (
              <p className="text-xs text-slate-400 px-1 py-4">아직 저장된 대화가 없어요. 질문을 하면 여기에 쌓여요.</p>
            )}
            {here.length > 0 && <p className="text-[11px] font-bold text-slate-500 mt-1 px-1">이 기획서의 대화</p>}
            {here.map((c) => row(c, false))}
            {others.length > 0 && <p className="text-[11px] font-bold text-slate-500 mt-2 px-1">다른 기획서의 대화</p>}
            {others.map((c) => row(c, true))}
          </div>
        ) : (
          <>
            <div className="flex-1 flex flex-col gap-2 overflow-y-auto pr-1">
              {msgs.map((raw, i) => {
                const m = raw.greet ? { ...raw, text: greetText, tag: greetTag } : raw
                return (
                <Fragment key={i}>
                <div className={`rounded-[18px] px-4 py-3 text-[13px] leading-relaxed max-w-[92%] whitespace-pre-line ${m.sender === 'user' ? 'bg-indigo-600 text-white self-end' : 'bg-indigo-50 border border-indigo-200 text-indigo-950'}`}>
                  {m.tag && (
                    <span className="inline-block text-[10.5px] font-extrabold bg-white text-indigo-600 rounded-full px-2 py-0.5 mb-1.5">📄 {m.tag}</span>
                  )}
                  {m.tag && <br />}
                  {CARD_KINDS.includes(m.kind) ? cardOf(m, i === lastRealIdx) : pointsView(m)}
                  {i === lastRealIdx && m.sender === 'ai' && !thinking && m.next?.length > 0 && (
                    <div className="mt-2.5">
                      <div className="text-[11px] font-bold text-slate-500">💬 이어서 물어볼까요?</div>
                      <div className="flex flex-wrap gap-1.5 mt-1">
                        {m.next.map((q) => (
                          <button key={q} type="button" onClick={() => send(q)}
                            className="text-left text-[12px] font-bold bg-white text-indigo-700 border border-indigo-400 rounded-full px-3 py-1 hover:bg-indigo-50">
                            {q}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  {m.candidates && (
                    <div className="flex flex-col gap-1.5 mt-2.5">
                      {m.candidates.map((c) => (
                        <button key={c.id} onClick={() => pick(c)} disabled={thinking}
                          className="text-left bg-white border-2 border-indigo-200 hover:border-indigo-500 rounded-xl px-3 py-2 disabled:opacity-50">
                          <span className="block text-[12.5px] font-bold text-indigo-900">{c.idea}</span>
                          <span className="block text-[11px] text-slate-500">{c.created_at}{c.created_at ? ' · ' : ''}담당자 {c.members}명</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                {i === 0 && alertsBubble}
                </Fragment>
                )
              })}
              {thinking && (
                <div className="rounded-2xl px-4 py-3 text-sm bg-slate-100 text-slate-500 self-start">답변을 쓰는 중...</div>
              )}
              <div ref={bottomRef} />
            </div>

            {/* 추천 질문: 묶음을 고르면 아래 버튼이 바뀌어요 */}
            <div className="flex gap-1.5">
              {GROUPS.map((g) => (
                <button key={g.key} onClick={() => setGroup(group === g.key ? null : g.key)}
                  className={`text-xs font-bold rounded-full px-3 py-1.5 ${group === g.key ? 'bg-indigo-600 text-white' : 'bg-indigo-50 text-indigo-700 hover:bg-indigo-100'}`}>
                  {g.label}
                </button>
              ))}
            </div>
            <div className="flex flex-col gap-1">
              {items
                ? items.map((q) => (
                  <button key={q} onClick={() => send(q)} disabled={thinking}
                    className="text-left text-xs bg-indigo-50 text-indigo-700 border border-indigo-200 rounded-xl px-3 py-2 hover:bg-indigo-100 disabled:opacity-50">
                    {q}
                  </button>
                ))
                : helperKeys.map((k) => (
                  <button key={k} onClick={() => runHelper(k)} disabled={thinking}
                    className="text-left text-xs bg-indigo-50 text-indigo-700 border border-indigo-200 rounded-xl px-3 py-2 hover:bg-indigo-100 disabled:opacity-50">
                    {HELPERS[k].label}
                  </button>
                ))}
            </div>
          </>
        )}

        <div>
          <div className="flex gap-2 items-end">
            <textarea value={question} onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={onKeyDown} rows={2} maxLength={MAX_Q}
              placeholder="질문을 입력하세요 (Shift + Enter 는 줄바꿈)"
              className="flex-1 min-w-0 resize-none border border-slate-200 rounded-xl px-3 py-2 text-sm outline-none focus:border-indigo-500" />
            <button onClick={() => send(question)} disabled={thinking || !question.trim()}
              className="bg-indigo-600 text-white px-4 py-2.5 rounded-xl text-sm font-bold hover:bg-indigo-700 disabled:opacity-50">전송</button>
          </div>
          {question.length > MAX_Q - 100 && (
            <p className="text-[11px] text-slate-400 text-right mt-1">{question.length} / {MAX_Q}자</p>
          )}
        </div>
      </aside>
    </div>
  )
}