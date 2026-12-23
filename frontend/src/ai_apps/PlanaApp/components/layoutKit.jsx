import { useEffect, useRef, useState } from 'react'

// 문서 모양을 고치는 공통 부품 (기획 노트·현황 분석·담당자가 같이 써요)
//  - 번호 모양, 결재란, 정보표, 항목(번호·이름·순서) 편집, 되돌리기(↩ ↪)

export const ACCENT = '#1e3a5f'

// 한도 (서버는 더 넉넉하게 받아요)
export const LIM = {
  SECS: 12,        // 항목 수
  INFO: 12,        // 정보표 칸 수
  APPR: 6,         // 결재란 칸 수
  APPR_LEN: 10,    // 결재란 직책 글자 수
  LABEL: 20,       // 이름 칸 글자 수
  SEC_TITLE: 30,   // 항목 이름 글자 수
  SEC_TEXT: 500,   // 직접 만든 항목의 글 글자 수
  INFO_VAL: 60,    // 정보표 직접 만든 칸 값 글자 수
}

// 칸 색: 채움 #FAFBFF, 테두리 #A3B3FF, 누르면 #4F46E5
export const fld = (bad) =>
  `rounded-[10px] border-2 px-2.5 py-1 text-[12.5px] outline-none placeholder:text-slate-400 ${
    bad
      ? 'border-red-400 bg-red-50'
      : 'border-[#A3B3FF] bg-[#FAFBFF] focus:border-[#4F46E5] focus:shadow-[0_0_0_3px_rgba(79,70,229,0.15)]'
  }`
export const iconBtn = 'w-7 h-7 shrink-0 rounded-lg border border-slate-300 bg-white text-slate-500 text-xs hover:bg-slate-50 disabled:opacity-30 disabled:cursor-not-allowed'
const tbBtn = 'px-2.5 py-1 rounded-md text-[12px] font-bold text-white hover:bg-white/15 disabled:opacity-40 disabled:cursor-not-allowed'
const menuItem = 'block w-full text-left px-3 py-1.5 rounded-lg hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed'

// ---------- 번호 모양: 01 / 1. / Ⅰ / 없음 ----------
export const NUMS = [
  { key: 'zero', label: '01' },
  { key: 'dot', label: '1.' },
  { key: 'roman', label: 'Ⅰ' },
  { key: 'none', label: '없음' },
]
const ROMAN = ['Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ', 'Ⅵ', 'Ⅶ', 'Ⅷ', 'Ⅸ', 'Ⅹ', 'Ⅺ', 'Ⅻ']

// i번째(0부터) 항목의 번호 글자
export function numLabel(fmt, i) {
  if (fmt === 'none') return ''
  if (fmt === 'dot') return `${i + 1}.`
  if (fmt === 'roman') return ROMAN[i] || `${i + 1}`
  return String(i + 1).padStart(2, '0')
}

// ---------- 모양 읽기·보내기 ----------
let seq = 0
export const newLayId = () => `c${Date.now().toString(36)}${seq++}`

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v)
const strOf = (v, def, n) => (typeof v === 'string' ? v.slice(0, n) : def)
const clone = (v) => JSON.parse(JSON.stringify(v))

// 서버에 저장된 모양(raw)을 읽어요. 비어 있거나 이상하면 기본 모양(def)으로 채워요.
//  opt.secIds: 기본으로 있는 항목 id 목록, opt.infoIds: 기본 정보표 칸 id 목록
export function readLayout(raw, def, opt) {
  const secIds = opt.secIds
  const infoIds = opt.infoIds || ['docno', 'written', 'dept', 'author']
  const out = clone(def)
  if (!isObj(raw)) return out
  if (NUMS.some((n) => n.key === raw.num)) out.num = raw.num
  if (Array.isArray(raw.appr)) {
    out.appr = raw.appr.filter((a) => typeof a === 'string').slice(0, LIM.APPR).map((a) => a.slice(0, LIM.APPR_LEN))
  }
  if (Array.isArray(raw.info)) {
    const seen = new Set()
    out.info = raw.info
      .filter((it) => isObj(it) && typeof it.f === 'string' && !seen.has(it.f) && seen.add(it.f))
      .slice(0, LIM.INFO)
      .map((it) => (infoIds.includes(it.f)
        ? { f: it.f, k: strOf(it.k, '', LIM.LABEL) }
        : { f: it.f, k: strOf(it.k, '', LIM.LABEL), v: strOf(it.v, '', LIM.INFO_VAL) }))
  }
  if (Array.isArray(raw.secs)) {
    const seen = new Set()
    out.secs = raw.secs
      .filter((s) => isObj(s) && typeof s.id === 'string' && !seen.has(s.id) && seen.add(s.id))
      .slice(0, LIM.SECS)
      .map((s) => (secIds.includes(s.id)
        ? { id: s.id, t: strOf(s.t, '', LIM.SEC_TITLE) }
        : { id: s.id, t: strOf(s.t, '', LIM.SEC_TITLE), x: strOf(s.x, '', LIM.SEC_TEXT) }))
  }
  // 그 밖의 이름 모음 (표 머리글 등): 기본 모양에 있는 칸 이름만 받아요
  Object.keys(def).forEach((k) => {
    if (['num', 'appr', 'info', 'secs'].includes(k) || !isObj(def[k]) || !isObj(raw[k])) return
    out[k] = Object.fromEntries(Object.keys(def[k]).map((n) => [n, strOf(raw[k][n], def[k][n], LIM.LABEL)]))
  })
  return out
}

// 서버로 보낼 모양. 기본 모양과 같으면 빈 {} 를 보내서 기본으로 돌아가게 해요
export function payloadOf(L, def) {
  if (!L) return {}
  const clean = {
    ...L,
    appr: L.appr.map((a) => a.trim()),
    info: L.info.map((it) => ({ ...it, k: it.k.trim(), ...(it.v != null ? { v: it.v.trim() } : {}) })),
    secs: L.secs.map((s) => ({ ...s, t: s.t.trim(), ...(s.x != null ? { x: s.x.trim() } : {}) })),
  }
  return JSON.stringify(clean) === JSON.stringify(def) ? {} : clean
}

// 저장 전 모양 검사 (문제가 있으면 안내 글, 없으면 빈 글자)
export function checkLayout(L) {
  if (!L) return ''
  if (L.secs.some((s) => !s.t.trim())) return '항목 이름이 비어 있어요. 이름을 적거나 항목을 지워 주세요.'
  if (L.info.some((it) => !it.k.trim())) return '정보표의 이름 칸이 비어 있어요. 이름을 적거나 칸을 지워 주세요.'
  if (L.appr.some((a) => !a.trim())) return '결재란 직책이 비어 있어요. 이름을 적거나 칸을 지워 주세요.'
  for (const k of Object.keys(L)) {
    if (['num', 'appr', 'info', 'secs'].includes(k) || !isObj(L[k])) continue
    if (Object.values(L[k]).some((v) => typeof v === 'string' && !v.trim())) return '표의 이름 칸이 비어 있어요. 이름을 적어 주세요.'
  }
  return ''
}

// ---------- ↩ ↪ (되돌리기·다시 하기) ----------
export function useHistory(draft, setDraft) {
  const hist = useRef({ past: [], future: [], last: draft, t: 0, skip: false })
  const [, tick] = useState(0)
  useEffect(() => {
    const h = hist.current
    if (h.skip) { h.skip = false; h.last = draft; return }
    if (draft === h.last) return
    const now = Date.now()
    if (now - h.t > 700) {                       // 타자를 치는 동안에는 한 덩어리로 묶어요
      h.past.push(h.last)
      if (h.past.length > 50) h.past.shift()
    }
    h.t = now
    h.last = draft
    h.future = []
    tick((n) => n + 1)
  }, [draft])
  const undo = () => {
    const h = hist.current
    if (!h.past.length) return
    h.future.push(draft)
    h.skip = true
    setDraft(h.past.pop())
    tick((n) => n + 1)
  }
  const redo = () => {
    const h = hist.current
    if (!h.future.length) return
    h.past.push(draft)
    h.skip = true
    setDraft(h.future.pop())
    tick((n) => n + 1)
  }
  return { undo, redo, canUndo: hist.current.past.length > 0, canRedo: hist.current.future.length > 0 }
}

export function Err({ text }) {
  return text ? <p className="text-xs text-red-600 mt-1">{text}</p> : null
}

// ---------- 위쪽 도구줄: ↩ ↪ · 번호 모양 · 장 수 ----------
export function LayoutBar({ hist, num, onNum, count, max }) {
  const over = count > max
  return (
    <div className="mb-3 max-w-[860px] mx-auto bg-white rounded-2xl border border-[#e5e1d8] px-3 py-2 flex items-center gap-2 flex-wrap">
      <button type="button" className={iconBtn} onClick={hist.undo} disabled={!hist.canUndo} aria-label="되돌리기" title="되돌리기">↩</button>
      <button type="button" className={iconBtn} onClick={hist.redo} disabled={!hist.canRedo} aria-label="다시 하기" title="다시 하기">↪</button>
      <span className="text-xs text-slate-500 ml-2">번호 모양</span>
      <div className="inline-flex rounded-lg border border-slate-200 overflow-hidden">
        {NUMS.map((n) => (
          <button key={n.key} type="button" onClick={() => onNum(n.key)}
            className={`px-3 py-1 text-xs font-bold ${num === n.key ? 'bg-[#4F46E5] text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}>
            {n.label}
          </button>
        ))}
      </div>
      <span className={`ml-auto text-[13px] font-bold ${over ? 'text-red-700' : 'text-slate-600'}`}>
        현재 <b className={`text-base ${over ? 'text-red-700' : 'text-indigo-600'}`}>{count}장</b>{' '}
        <span className="font-medium text-slate-500">(최대 {max}장)</span>
      </span>
      <span className="basis-full text-[11px] text-slate-400">고친 내용은 오른쪽 위 ‘저장’을 눌러야 반영돼요.</span>
    </div>
  )
}

// 도구막대를 눌러도 칸의 선택이 풀리지 않게 해요
const keepFocus = (e) => e.preventDefault()

// 칸을 눌렀을 때 도구막대를 보여 주는 묶음에 붙이는 속성
function focusProps(on, off) {
  return {
    tabIndex: -1,
    onFocus: on,
    onBlur: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) off() },
  }
}

// ---------- 결재란 (누르면 칸 추가·칸 지우기·결재란 삭제) ----------
//  names: 직책 목록 (비어 있으면 결재란 없음), onChange(새 목록), defaults: 결재란을 새로 만들 때 쓸 직책들
export function ApprovalEdit({ names, onChange, defaults }) {
  const [sel, setSel] = useState(false)
  if (names.length === 0) {
    return (
      <button type="button" onClick={() => { onChange([...defaults].slice(0, LIM.APPR)); setSel(true) }}
        className="border-2 border-dashed border-[#A3B3FF] text-[#4F46E5] text-xs font-bold rounded-lg px-3 py-1.5 hover:bg-indigo-50">
        ＋ 결재란 추가
      </button>
    )
  }
  return (
    <div className="relative" {...focusProps(() => setSel(true), () => setSel(false))}>
      {sel && (
        <div onMouseDown={keepFocus} className="absolute -top-9 right-0 z-10 flex items-center gap-0.5 bg-slate-900 rounded-lg px-1 py-1 shadow-lg whitespace-nowrap">
          <button type="button" className={tbBtn} onClick={() => names.length < LIM.APPR && onChange([...names, ''])} disabled={names.length >= LIM.APPR}>칸 추가</button>
          <button type="button" className={tbBtn} onClick={() => names.length > 1 && onChange(names.slice(0, -1))} disabled={names.length <= 1}>칸 지우기</button>
          <button type="button" className={`${tbBtn} !text-red-300`} onClick={() => { onChange([]); setSel(false) }}>결재란 삭제</button>
        </div>
      )}
      <table className={`border-collapse text-center rounded-lg ${sel ? 'outline outline-2 outline-[#4F46E5]' : ''}`}>
        <tbody>
          <tr>
            <td rowSpan={2} className="border border-slate-400 w-7 text-[11px] leading-tight font-bold bg-slate-100">결<br />재</td>
            {names.map((a, i) => (
              <td key={i} className="border border-slate-400 p-1 bg-slate-100">
                <input value={a} onChange={(e) => onChange(names.map((x, j) => (j === i ? e.target.value : x)))}
                  maxLength={LIM.APPR_LEN} aria-label={`결재 ${i + 1}번째 직책`} placeholder="직책"
                  className={`${fld(!a.trim())} !px-1 !py-0.5 !text-[11px] !font-bold w-[62px] text-center`} />
              </td>
            ))}
          </tr>
          <tr>{names.map((a, i) => <td key={i} className="border border-slate-400 h-[46px]" />)}</tr>
        </tbody>
      </table>
    </div>
  )
}

// ---------- 정보표 (누르면 칸 추가, 각 칸 오른쪽 × 로 지우기) ----------
//  items: [{ f, k, v? }] (v 가 있으면 직접 만든 칸), renderValue(item): 기본 칸의 값 입력, onChange(새 목록)
export function InfoEdit({ items, onChange, renderValue }) {
  const [sel, setSel] = useState(false)
  const rows = []
  for (let i = 0; i < items.length; i += 2) rows.push(items.slice(i, i + 2))
  const setItem = (f, patch) => onChange(items.map((it) => (it.f === f ? { ...it, ...patch } : it)))
  const add = () => items.length < LIM.INFO && onChange([...items, { f: newLayId(), k: '', v: '' }])

  if (items.length === 0) {
    return (
      <button type="button" onClick={add}
        className="w-full border-2 border-dashed border-[#A3B3FF] text-[#4F46E5] text-xs font-bold rounded-lg py-2 hover:bg-indigo-50">
        ＋ 정보표 칸 추가
      </button>
    )
  }
  return (
    <div className="relative" {...focusProps(() => setSel(true), () => setSel(false))}>
      {sel && (
        <div onMouseDown={keepFocus} className="absolute -top-9 right-0 z-10 flex items-center gap-0.5 bg-slate-900 rounded-lg px-1 py-1 shadow-lg whitespace-nowrap">
          <button type="button" className={tbBtn} onClick={add} disabled={items.length >= LIM.INFO}>＋ 칸 추가</button>
          <span className="text-[11px] text-slate-300 px-1">칸 오른쪽 × 로 지울 수 있어요</span>
        </div>
      )}
      <table className="w-full text-[12.5px] border-collapse">
        <tbody>
          {rows.map((pair, ri) => (
            <tr key={ri}>
              {pair.map((it) => (
                <PairEdit key={it.f} it={it} span={pair.length === 1 ? 3 : 1} showDel={sel}
                  onK={(v) => setItem(it.f, { k: v })} onDel={() => onChange(items.filter((x) => x.f !== it.f))}>
                  {it.v !== undefined
                    ? (
                      <input value={it.v} onChange={(e) => setItem(it.f, { v: e.target.value })}
                        maxLength={LIM.INFO_VAL} placeholder="내용을 입력하세요" aria-label={`${it.k} 내용`}
                        className={`${fld(false)} w-full`} />
                    )
                    : renderValue(it)}
                </PairEdit>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

// 정보표의 이름 칸 + 값 칸 (이름 칸도 눌러서 고쳐요)
function PairEdit({ it, span, onK, onDel, showDel, children }) {
  return (
    <>
      <th className="w-28 bg-slate-50 border border-slate-200 px-2 py-1.5 align-top">
        <input value={it.k} onChange={(e) => onK(e.target.value)} maxLength={LIM.LABEL} placeholder="이름"
          aria-label="정보표 이름" className={`${fld(!it.k.trim())} w-full font-bold`} />
      </th>
      <td className="border border-slate-200 px-2 py-1.5 align-top" colSpan={span}>
        <div className="flex items-start gap-1">
          <div className="flex-1 min-w-0">{children}</div>
          {showDel && (
            <button type="button" onClick={onDel} aria-label="이 칸 지우기" title="이 칸 지우기"
              className="w-6 h-6 shrink-0 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50">×</button>
          )}
        </div>
      </td>
    </>
  )
}

// ---------- 항목들 (번호 · 이름 · ⠿ 끌기 · ⋮ 메뉴) ----------
//  lay: 모양, setLay(fn): 모양 고치기, builtinIds: 기본 항목 id, hidden: 지금 보이지 않는 항목 id (번호도 세지 않아요)
//  renderBody(s): 기본 항목의 내용. 직접 만든 항목은 글 상자를 알아서 보여 줘요
export function SectionList({ lay, setLay, builtinIds, hidden = [], renderBody, numStyle }) {
  const [menu, setMenu] = useState('')
  const [dragId, setDragId] = useState('')

  useEffect(() => {
    if (!menu) return undefined
    const close = (e) => { if (!e.target.closest || !e.target.closest('[data-menu]')) setMenu('') }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [menu])

  const secs = lay.secs
  const visible = secs.filter((s) => !hidden.includes(s.id))
  const setSec = (id, patch) => setLay((L) => ({ ...L, secs: L.secs.map((s) => (s.id === id ? { ...s, ...patch } : s)) }))
  // visible 의 at 번째 앞에 새 항목 (at 이 끝이면 맨 뒤)
  const addSec = (at) => setLay((L) => {
    if (L.secs.length >= LIM.SECS) return L
    const vis = L.secs.filter((s) => !hidden.includes(s.id))
    const target = vis[at]
    const idx = target ? L.secs.findIndex((s) => s.id === target.id) : L.secs.length
    const next = L.secs.slice()
    next.splice(idx, 0, { id: newLayId(), t: '새 항목', x: '' })
    return { ...L, secs: next }
  })
  const delSec = (id) => setLay((L) => ({ ...L, secs: L.secs.filter((s) => s.id !== id) }))
  const dupSec = (id) => setLay((L) => {
    const i = L.secs.findIndex((s) => s.id === id)
    if (i < 0 || L.secs.length >= LIM.SECS) return L
    const next = L.secs.slice()
    next.splice(i + 1, 0, { ...L.secs[i], id: newLayId(), t: `${L.secs[i].t} (복사)`.slice(0, LIM.SEC_TITLE) })
    return { ...L, secs: next }
  })
  const swap = (a, b) => setLay((L) => {
    const i = L.secs.findIndex((s) => s.id === a)
    const j = L.secs.findIndex((s) => s.id === b)
    if (i < 0 || j < 0) return L
    const next = L.secs.slice();
    [next[i], next[j]] = [next[j], next[i]]
    return { ...L, secs: next }
  })
  const moveSec = (id, dir) => {
    const vi = visible.findIndex((s) => s.id === id)
    const other = visible[vi + dir]
    if (other) swap(id, other.id)
  }
  const dropSec = (toId) => {
    const fromId = dragId
    setDragId('')
    if (!fromId || fromId === toId) return
    setLay((L) => {
      const from = L.secs.findIndex((s) => s.id === fromId)
      const to = L.secs.findIndex((s) => s.id === toId)
      if (from < 0 || to < 0) return L
      const next = L.secs.slice()
      const [it] = next.splice(from, 1)
      next.splice(to, 0, it)
      return { ...L, secs: next }
    })
  }

  return (
    <>
      {visible.map((s, i) => {
        const no = numLabel(lay.num, i)
        const builtin = builtinIds.includes(s.id)
        return (
          <div key={s.id} className={`group relative mb-7 ${dragId === s.id ? 'opacity-40' : ''}`}
            onDragOver={(e) => { if (dragId) e.preventDefault() }}
            onDrop={(e) => { e.preventDefault(); dropSec(s.id) }}>
            <button type="button" draggable aria-label="끌어서 순서 바꾸기" title="끌어서 순서 바꾸기"
              onDragStart={(e) => { e.dataTransfer.setData('text/plain', s.id); e.dataTransfer.effectAllowed = 'move'; setDragId(s.id) }}
              onDragEnd={() => setDragId('')}
              className="absolute -left-9 top-0.5 w-7 h-7 text-slate-300 hover:text-[#4F46E5] cursor-grab opacity-0 group-hover:opacity-100 focus:opacity-100 text-base">
              ⠿
            </button>
            <div className="flex items-center gap-2 border-b-2 pb-1.5 mb-2.5" style={{ borderColor: ACCENT }}>
              {no && <span className={numStyle || 'font-black text-sm min-w-[24px]'} style={{ color: ACCENT }}>{no}</span>}
              <input id={`sec-title-${s.id}`} value={s.t} onChange={(e) => setSec(s.id, { t: e.target.value })}
                maxLength={LIM.SEC_TITLE} placeholder="항목 이름" aria-label={`${i + 1}번째 항목 이름`}
                className={`${fld(!s.t.trim())} flex-1 min-w-0 text-[15px] font-bold`} />
              <div className="relative" data-menu>
                <button type="button" onClick={() => setMenu(menu === s.id ? '' : s.id)} aria-label="항목 메뉴"
                  className={`w-7 h-7 rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 group-hover:opacity-100 focus:opacity-100 ${menu === s.id ? 'opacity-100' : 'opacity-0'}`}>
                  ⋮
                </button>
                {menu === s.id && (
                  <div className="absolute right-0 top-full mt-1 z-20 w-44 bg-white border border-slate-200 rounded-xl shadow-xl p-1 text-xs">
                    <button type="button" className={menuItem} onClick={() => { setMenu(''); const el = document.getElementById(`sec-title-${s.id}`); if (el) { el.focus(); el.select() } }}>항목 이름 바꾸기</button>
                    <button type="button" className={menuItem} onClick={() => { addSec(i); setMenu('') }} disabled={secs.length >= LIM.SECS}>위에 항목 추가</button>
                    <button type="button" className={menuItem} onClick={() => { addSec(i + 1); setMenu('') }} disabled={secs.length >= LIM.SECS}>아래에 항목 추가</button>
                    <button type="button" className={menuItem} onClick={() => { moveSec(s.id, -1); setMenu('') }} disabled={i === 0}>위로 옮기기</button>
                    <button type="button" className={menuItem} onClick={() => { moveSec(s.id, 1); setMenu('') }} disabled={i === visible.length - 1}>아래로 옮기기</button>
                    {!builtin && (
                      <button type="button" className={menuItem} onClick={() => { dupSec(s.id); setMenu('') }} disabled={secs.length >= LIM.SECS}>복제</button>
                    )}
                    <button type="button" className={`${menuItem} !text-red-600 font-bold`} onClick={() => { delSec(s.id); setMenu('') }}>삭제</button>
                  </div>
                )}
              </div>
            </div>
            {builtin
              ? renderBody(s)
              : (
                <textarea value={s.x || ''} onChange={(e) => setSec(s.id, { x: e.target.value })}
                  rows={4} maxLength={LIM.SEC_TEXT} placeholder="내용을 입력하세요"
                  aria-label={`${s.t} 내용`} className={`${fld(false)} w-full leading-relaxed`} />
              )}
          </div>
        )
      })}
      {visible.length === 0 && (
        <p className="text-center text-sm text-slate-400 mb-4">항목이 모두 지워졌어요. 아래 버튼으로 새 항목을 만들 수 있어요.</p>
      )}
      <button type="button" onClick={() => addSec(visible.length)} disabled={secs.length >= LIM.SECS}
        className="w-full border-2 border-dashed border-[#A3B3FF] text-[#4F46E5] text-[13px] font-bold rounded-xl py-2 hover:bg-indigo-50 disabled:opacity-40">
        ＋ 항목 추가
      </button>
    </>
  )
}