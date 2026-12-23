import { useState } from 'react'
import { parseSchedule, parseTeam } from '../utils'

// 기획서 카드 번호별 배경색 (1~4번), 번호가 없으면 하늘색
const CARD_BG = { 1: 'bg-violet-100', 2: 'bg-sky-100', 3: 'bg-amber-100', 4: 'bg-green-100' }

// 팀원 동그라미 색 (돌아가며 사용)
const AVATAR_BG = ['bg-violet-300', 'bg-sky-300', 'bg-amber-300', 'bg-green-300', 'bg-pink-300', 'bg-orange-300']

export function Empty({ text }) {
  return <p className="text-slate-500 bg-white rounded-[28px] p-8">{text}</p>
}

export function Stat({ label, value }) {
  return (
    <div className="bg-violet-100 rounded-2xl p-4 text-center">
      <div className="text-xs text-slate-500">{label}</div>
      <div className="text-xl font-black text-violet-700 mt-1">{value}</div>
    </div>
  )
}

// 기획서 내용 카드 (번호마다 다른 파스텔 색)
// - 제목이 '추진 일정' 이면 주차 / 내용으로 깔끔하게 보여줘요. (부서 글자는 숨겨요)
// - onSave 를 넘겨 주면 오른쪽 위에 '✎ 수정' 버튼이 생겨요. 누르면 글상자로 바뀌고 저장할 수 있어요.
//   onSave(고친 글) 은 저장에 실패하면 Error 를 던져야 해요.
export function SectionCard({ no, title, body, onSave }) {
  const isSchedule = title === '추진 일정'
  const items = isSchedule ? parseSchedule(body) : []

  const [editing, setEditing] = useState(false)
  const [text, setText] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  // 수정 시작: 지금 내용을 글상자에 넣어요 (일정은 '1주차: 내용' 줄로)
  const startEdit = () => {
    const start = isSchedule
      ? items.map((it) => (it.week ? `${it.week}주차: ${it.task}` : it.task)).join('\n')
      : (body || '')
    setText(start)
    setError('')
    setEditing(true)
  }

  const cancel = () => {
    if (saving) return
    setEditing(false)
    setError('')
  }

  const save = async () => {
    if (saving) return
    if (!text.trim()) {
      setError('내용이 비어 있어요. 글을 입력해 주세요.')
      return
    }
    setSaving(true)
    setError('')
    try {
      await onSave(text)
      setEditing(false)
    } catch (e) {
      setError(e?.message || '저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.')
    }
    setSaving(false)
  }

  const onKeyDown = (e) => {
    if (e.key === 'Escape') cancel()
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) save()
  }

  return (
    <div className={`lift rounded-[28px] p-6 ${CARD_BG[no] || 'bg-sky-100'} ${editing ? 'ring-2 ring-indigo-500' : ''}`}>
      <div className="flex items-center gap-2.5 mb-3">
        {no && (
          <span className="w-7 h-7 rounded-full bg-[#1f1d2b] text-white text-xs font-bold flex items-center justify-center">{no}</span>
        )}
        <b className="text-[#1f1d2b]">{title}</b>
        {onSave && !editing && (
          <button onClick={startEdit}
            className="ml-auto text-xs font-bold text-indigo-600 bg-white/80 hover:bg-white px-3 py-1 rounded-full transition">
            ✎ 수정
          </button>
        )}
      </div>

      {editing ? (
        <div className="flex flex-col gap-3">
          <textarea value={text} onChange={(e) => setText(e.target.value)} onKeyDown={onKeyDown}
            autoFocus rows={isSchedule ? 9 : 8}
            placeholder={isSchedule ? '한 줄에 한 주씩  1주차: 내용' : ''}
            className="w-full bg-white border-2 border-indigo-500 rounded-2xl p-3 text-sm leading-relaxed text-slate-800 outline-none resize-y" />
          {isSchedule && (
            <p className="text-xs text-slate-500">한 줄에 한 주씩 <b>「1주차: 내용」</b> 형식으로 써 주세요.</p>
          )}
          {error && <p className="text-xs font-bold text-red-600">{error}</p>}
          <div className="flex items-center justify-end gap-2">
            <span className="mr-auto text-[11px] text-slate-500">Esc 취소 · Ctrl+Enter 저장</span>
            <button onClick={cancel} disabled={saving}
              className="bg-white border border-slate-300 text-slate-700 text-xs font-bold px-4 py-2 rounded-xl hover:bg-slate-50 disabled:opacity-60">
              취소
            </button>
            <button onClick={save} disabled={saving}
              className="bg-indigo-600 text-white text-xs font-bold px-5 py-2 rounded-xl hover:bg-indigo-700 transition disabled:opacity-60">
              {saving ? '저장 중...' : '저장'}
            </button>
          </div>
        </div>
      ) : isSchedule && items.length > 0 ? (
        <div className="flex flex-col gap-2">
          {items.map((it, i) => (
            <div key={i} className="flex items-start gap-3 text-sm text-slate-700 leading-relaxed">
              <span className="w-12 shrink-0 font-bold text-[#1f1d2b]">{it.week ? `${it.week}주차` : '-'}</span>
              <span className="flex-1 min-w-0">{it.task}</span>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-sm text-slate-700 whitespace-pre-line leading-relaxed">{body}</p>
      )}
    </div>
  )
}

// 주차별 일정 (세로 줄 위에 카드가 차례로 나타나요)
export function Timeline({ value }) {
  const items = parseSchedule(value)
  if (items.length === 0) return <Empty text="아직 일정이 없어요. AI Tutor에게 일정을 추가해 달라고 해보세요." />
  const groups = []
  items.forEach((it) => {
    const found = groups.find((g) => g.week === it.week)
    if (found) found.tasks.push(it.task)
    else groups.push({ week: it.week, tasks: [it.task] })
  })
  return (
    <ol className="stagger relative border-l-2 border-[#1f1d2b]/15 ml-5 flex flex-col gap-4">
      {groups.map((g) => (
        <li key={g.week ?? 'etc'} className="ml-9 relative">
          <span className="absolute -left-[3.4rem] top-3 w-10 h-10 rounded-full bg-[#1f1d2b] text-white text-xs font-bold flex items-center justify-center shadow">
            {g.week ? `${g.week}주` : '기타'}
          </span>
          <div className="lift bg-white rounded-[24px] p-5 flex flex-col gap-1.5">
            {g.tasks.map((t, i) => (
              <div key={i} className="text-sm text-slate-700">{t}</div>
            ))}
          </div>
        </li>
      ))}
    </ol>
  )
}

// 담당자 카드 (이름 첫 글자가 색깔 동그라미 안에 들어가요)
export function TeamCards({ value }) {
  const members = parseTeam(value)
  if (members.length === 0) {
    return <Empty text='아직 팀원이 없어요. AI Tutor에게 "개발 담당자로 김민수 추가해줘"라고 말해 보세요.' />
  }
  return (
    <div className="stagger grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
      {members.map((m, i) => (
        <div key={i} className="lift bg-white rounded-[28px] p-5 flex items-center gap-4">
          <div className={`w-14 h-14 rounded-full ${AVATAR_BG[i % AVATAR_BG.length]} text-[#1f1d2b] text-xl font-black flex items-center justify-center shrink-0`}>
            {(m.name || '?').slice(0, 1)}
          </div>
          <div className="min-w-0">
            <div className="font-bold truncate">{m.name}</div>
            <div className="text-xs text-slate-600 bg-slate-100 rounded-full px-3 py-1 mt-1 inline-block">{m.role}</div>
          </div>
        </div>
      ))}
    </div>
  )
}