import { useState, useEffect } from 'react'
import { useSelector } from '../store'

// 브라우저에 저장하고 불러오는 도우미 (저장이 막혀 있어도 화면은 정상으로 보여요)
const loadJSON = (key, fallback) => {
  try {
    const v = localStorage.getItem(key)
    return v ? JSON.parse(v) : fallback
  } catch {
    return fallback
  }
}
const saveJSON = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* 저장이 막혀 있으면 이번에는 저장만 건너뛰어요 */
  }
}

const TODO_KEY = 'plana_todos'
const DDAY_KEY = 'plana_dday'
const MAX_TODOS = 30
const MAX_REQUEST = 500          // 입력할 수 있는 최대 글자 수 (서버와 같아요)

// 오늘 할 일 (체크리스트): 이 브라우저에 저장돼요
function TodoCard() {
  const [items, setItems] = useState(() => {
    const v = loadJSON(TODO_KEY, [])
    return Array.isArray(v) ? v : []
  })
  const [text, setText] = useState('')

  useEffect(() => { saveJSON(TODO_KEY, items) }, [items])

  const add = () => {
    const t = text.trim()
    if (!t || items.length >= MAX_TODOS) return
    setItems([{ id: Date.now(), text: t, done: false }, ...items])   // 새 할 일은 맨 위에
    setText('')
  }
  const toggle = (id) => setItems(items.map((i) => (i.id === id ? { ...i, done: !i.done } : i)))
  const remove = (id) => setItems(items.filter((i) => i.id !== id))

  const doneCount = items.filter((i) => i.done).length

  return (
    <div className="lift bg-indigo-100 rounded-[28px] p-6 flex flex-col gap-3 min-h-56">
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold text-indigo-900">오늘 할 일</span>
        <span className="text-xs text-indigo-700">{doneCount}/{items.length} 완료</span>
      </div>

      {/* 입력 */}
      <div className="flex items-center gap-1 bg-white rounded-xl p-1 pl-3">
        <input value={text} onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && add()}
          maxLength={60} placeholder="할 일을 적고 Enter"
          className="flex-1 min-w-0 outline-none bg-transparent text-sm" />
        <button onClick={add} disabled={!text.trim()}
          className="shrink-0 bg-indigo-600 text-white text-xs font-bold px-3 py-1.5 rounded-lg disabled:opacity-50">추가</button>
      </div>

      {/* 목록 (많아지면 안에서 스크롤돼요) */}
      {items.length === 0 ? (
        <p className="text-xs text-indigo-700">아직 할 일이 없어요. 오늘 할 일을 적어 보세요.</p>
      ) : (
        <ul className="max-h-24 overflow-y-auto flex flex-col gap-1.5 pr-1">
          {items.map((i) => (
            <li key={i.id} className="flex items-center gap-2">
              <button onClick={() => toggle(i.id)} aria-label="완료 표시"
                className={`w-5 h-5 shrink-0 rounded-full border-2 border-indigo-600 flex items-center justify-center text-[11px] ${i.done ? 'bg-indigo-600 text-white' : 'bg-white/60'}`}>
                {i.done ? '✓' : ''}
              </button>
              <span className={`flex-1 min-w-0 text-sm truncate ${i.done ? 'line-through text-indigo-900/50' : 'text-indigo-950'}`}>
                {i.text}
              </span>
              <button onClick={() => remove(i.id)} aria-label="삭제"
                className="shrink-0 text-indigo-900/50 hover:text-red-600 text-sm leading-none px-1">×</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

// D-day: 제목과 날짜를 정하면 남은 날짜를 크게 보여줘요. 이 브라우저에 저장돼요
function DdayCard() {
  const [data, setData] = useState(() => {
    const v = loadJSON(DDAY_KEY, null)
    return v && typeof v === 'object' ? { title: v.title || '', date: v.date || '' } : { title: '', date: '' }
  })
  const [editing, setEditing] = useState(() => !data.date)   // 날짜가 없으면 처음부터 설정 화면
  const [draft, setDraft] = useState(data)

  const save = () => {
    if (!draft.date) return
    const next = { title: draft.title.trim() || 'D-day', date: draft.date }
    setData(next)
    saveJSON(DDAY_KEY, next)
    setEditing(false)
  }

  // 오늘부터 목표 날짜까지 남은 날짜 (0 = 오늘, 음수 = 지난 날)
  let diff = null
  let dateText = ''
  if (data.date) {
    const target = new Date(`${data.date}T00:00:00`)
    const now = new Date()
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    diff = Math.round((target - today) / 86400000)
    dateText = `${target.getFullYear()}년 ${target.getMonth() + 1}월 ${target.getDate()}일 (${'일월화수목금토'[target.getDay()]})`
  }
  const label = diff === null ? '' : diff > 0 ? `D-${diff}` : diff === 0 ? 'D-Day' : `D+${-diff}`

  return (
    <div className="lift bg-indigo-900 text-white rounded-[28px] p-6 flex flex-col min-h-56">
      {editing ? (
        <>
          <div className="text-xs opacity-70">D-day 설정</div>
          <div className="flex flex-col gap-2 mt-3">
            <input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })}
              maxLength={20} placeholder="예: 발표일, 마감일"
              className="w-full bg-white/10 rounded-xl px-3 py-2 text-sm outline-none placeholder:text-white/40" />
            <input type="date" value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })}
              className="w-full bg-white/10 rounded-xl px-3 py-2 text-sm outline-none [color-scheme:dark]" />
          </div>
          <div className="mt-auto flex justify-end gap-2 pt-3">
            {data.date && (
              <button onClick={() => setEditing(false)}
                className="px-3 py-2 rounded-xl text-xs text-white/70 hover:bg-white/10">취소</button>
            )}
            <button onClick={save} disabled={!draft.date}
              className="px-4 py-2 rounded-xl text-xs font-bold bg-white text-indigo-900 disabled:opacity-50">저장</button>
          </div>
        </>
      ) : (
        <>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs opacity-70 truncate">{data.title}</span>
            <button onClick={() => { setDraft(data); setEditing(true) }}
              className="shrink-0 text-xs opacity-70 hover:opacity-100">✎ 변경</button>
          </div>
          <div className="my-auto text-5xl font-black">{label}</div>
          <div className="text-xs opacity-70">{dateText}</div>
        </>
      )}
    </div>
  )
}

// 홈 화면 (벤토 타일): 기획 요청 입력칸, 할 일, D-day, 최근 프로젝트, AI Tutor
export default function Home({ history, loading, onGenerate, onOpen, onDelete, onOpenTutor }) {
  const chat = useSelector((s) => s.plana.chat)
  const [idea, setIdea] = useState('')

  // 입력한 내용을 그대로 기획서 요청으로 보내요. (만들어지면 기획서 화면으로 넘어가요)
  const q = idea.trim()
  const create = () => {
    if (!q || loading) return
    onGenerate(q)
  }

  const lastChats = chat.slice(-2)

  return (
    <div className="flex flex-col gap-4">
      {/* 윗줄: 기획 요청 입력 / 오늘 할 일 / D-day */}
      <div className="stagger grid grid-cols-2 lg:grid-cols-4 gap-4">
        {/* 인사 + 기획 요청 입력칸 */}
        <div className="lift col-span-2 bg-indigo-600 text-white rounded-[28px] p-6 flex flex-col gap-2 min-h-56">
          <h1 className="text-3xl font-black leading-snug">
            안녕하세요 👋<br />어떤 업무를 기획할까요?
          </h1>
          <p className="text-sm text-indigo-100">상황을 편하게 적으면 기획서로 만들어 드려요.</p>
          <div className="mt-auto bg-white rounded-2xl p-3">
            <textarea value={idea} onChange={(e) => setIdea(e.target.value.slice(0, MAX_REQUEST))}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  create()
                }
              }}
              rows={3} disabled={loading}
              placeholder={'예) 신입사원이 입사 후 한 달 안에 적응하도록 교육 과정을 개선하고 싶어요.\n짧게 "직원 채용"만 써도 돼요.'}
              className="w-full resize-none outline-none bg-transparent text-sm leading-6 text-slate-900 placeholder:text-slate-400" />
            <div className="flex items-center justify-between gap-3 mt-1">
              <span className="text-[11px] text-slate-400">
                {idea.length}/{MAX_REQUEST}자 · Ctrl + Enter 로 만들기
              </span>
              <button onClick={create} disabled={loading || !q}
                className="bg-indigo-950 text-white font-bold text-sm px-5 py-2.5 rounded-xl disabled:opacity-60">
                {loading ? '만드는 중...' : '기획서 만들기'}
              </button>
            </div>
          </div>
        </div>

        {/* 오늘 할 일 */}
        <TodoCard />

        {/* D-day */}
        <DdayCard />
      </div>

      {/* 아랫줄: 최근 프로젝트 + 큰 AI Tutor */}
      <div className="stagger grid grid-cols-2 lg:grid-cols-5 gap-4">
        {/* 최근 프로젝트 */}
        <div className="lift col-span-2 lg:col-span-3 bg-white border-2 border-indigo-200 rounded-[28px] p-6 min-h-64">
          <h2 className="font-bold mb-2">최근 프로젝트</h2>
          {history.length === 0 ? (
            <p className="text-sm text-slate-500 py-6">아직 만든 기획서가 없어요. 위 입력칸에 기획할 업무를 적어 보세요.</p>
          ) : (
            <div className="flex flex-col">
              {history.slice(0, 3).map((h) => (
                <div key={h.id} className="flex items-center gap-2 py-2 border-t border-indigo-100">
                  <button onClick={() => onOpen(h)} className="flex-1 min-w-0 flex items-center gap-3 text-left">
                    <span className="w-9 h-9 rounded-xl bg-indigo-200 text-indigo-900 font-black flex items-center justify-center shrink-0">
                      {(h.idea || '?').slice(0, 1)}
                    </span>
                    <span className="min-w-0 flex-1 text-sm font-bold truncate">{h.idea}</span>
                  </button>
                  <button onClick={() => onDelete(h)}
                    className="shrink-0 text-xs text-red-500 hover:bg-red-50 rounded-lg px-2 py-1.5">삭제</button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* AI Tutor 타일 (크게): 누르면 오른쪽에서 대화창이 열려요 */}
        <button onClick={onOpenTutor}
          className="lift col-span-2 bg-gradient-to-br from-indigo-200 to-indigo-100 rounded-[28px] p-6 min-h-64 flex flex-col gap-3 text-left">
          <span className="font-bold text-xl text-indigo-900 flex items-center gap-2">💬 AI Tutor</span>
          {lastChats.length === 0 ? (
            <span className="text-sm text-indigo-900/80 mt-1">일정이나 담당자를 말로 추가해 보세요.</span>
          ) : (
            lastChats.map((m, i) => (
              <span key={i} className={`text-sm rounded-2xl px-4 py-3 line-clamp-3 ${m.sender === 'user' ? 'bg-indigo-900 text-white self-end' : 'bg-white text-indigo-950'}`}>
                {m.text}
              </span>
            ))
          )}
          <span className="mt-auto text-sm font-bold text-indigo-900">눌러서 대화하기 →</span>
        </button>
      </div>
    </div>
  )
}