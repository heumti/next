import { useEffect, useRef, useState } from 'react'
import { parseSchedule } from '../utils'
import { MAX_TEXT, MAX_TITLE, MAX_INFO, MAX_DOC_NO, orgOf, isDate } from './DocumentSheet'
import { PagedScreen, PagedPrint, usePageCount, MAX_PAGES } from './paged'

const ACCENT = '#1e3a5f'
const MAX_ROWS = 60        // 일정 줄 수 최대 (서버와 같아야 해요)
const MAX_ROW_TASK = 200   // 일정 한 줄 내용 최대 글자 수

// 문서 모양 한도 (서버는 더 넉넉하게 받아요)
const MAX_SECS = 12        // 항목(01, 02 …) 수
const MAX_INFO_CELLS = 12  // 정보표 칸 수
const MAX_APPR = 6         // 결재란 칸 수
const MAX_APPR_LEN = 10    // 결재란 직책 글자 수
const MAX_LABEL = 20       // 이름 칸 글자 수
const MAX_SEC_TITLE = 30   // 항목 이름 글자 수
const MAX_SEC_TEXT = 500   // 직접 만든 항목의 글 글자 수
const MAX_INFO_VAL = 60    // 정보표 직접 만든 칸 값 글자 수

// 진행 상태 (서버에는 todo / doing / done 으로 저장해요)
export const STATUS = [
  { key: 'todo', label: '예정', bg: '#f1f5f9', fg: '#475569' },
  { key: 'doing', label: '진행 중', bg: '#e0e7ff', fg: '#3730a3' },
  { key: 'done', label: '완료', bg: '#dcfce7', fg: '#166534' },
]
const statusOf = (key) => STATUS.find((s) => s.key === key) || STATUS[0]

// ---------- 날짜 계산 ----------
const pad2 = (n) => String(n).padStart(2, '0')

function parseYmd(s) {
  if (!isDate(s || '')) return null
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
const ymd = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
const md = (d) => `${d.getMonth() + 1}/${d.getDate()}`

// n주차의 시작·끝 날짜 (시작일이 없거나 주차가 없으면 null)
function weekRange(start, week) {
  const s = parseYmd(start)
  if (!s || !week) return null
  const from = addDays(s, (week - 1) * 7)
  return { from, to: addDays(from, 6) }
}

// 마지막 주차의 끝날 (시작일이 없으면 빈 글자)
function autoEnd(start, maxWeek) {
  const s = parseYmd(start)
  if (!s || !maxWeek) return ''
  return ymd(addDays(s, maxWeek * 7 - 1))
}

// ---------- 문서번호 ----------
export function autoSchDocNo(p) {
  const written = p.created_at || ''
  return `PLANA-${(written || String(new Date().getFullYear())).slice(0, 4)}-${String(p.id || 0).padStart(4, '0')}-S`
}

export function schDocNoOf(p) {
  return orgOf(p).sch_doc_no || autoSchDocNo(p)
}

// ---------- 문서 모양 (항목 이름·순서, 번호 모양, 결재란, 정보표) ----------
// 번호 모양: 01 / 1. / Ⅰ / 없음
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
  return pad2(i + 1)
}

const BUILTIN_INFO = ['docno', 'written', 'dept', 'author']
const BUILTIN_SEC = ['sum', 'row']

// 처음(기본) 모양
export function defaultLayout() {
  return {
    num: 'zero',
    appr: [],                                   // 결재란 직책들 (비어 있으면 결재란 없음)
    info: [
      { f: 'docno', k: '문서번호' }, { f: 'written', k: '작성일' },
      { f: 'dept', k: '작성부서' }, { f: 'author', k: '작성자' },
    ],
    secs: [{ id: 'sum', t: '일정 요약' }, { id: 'row', t: '추진 일정' }],
    th: { week: '주차', period: '기간', task: '내용', status: '상태' },
    sl: { total: '총 기간', range: '시작 → 종료', prog: '진행률' },
  }
}

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v)
const strOf = (v, def, n) => (typeof v === 'string' ? v.slice(0, n) : def)

// 서버에 저장된 모양을 읽어요 (비어 있거나 이상하면 기본 모양으로 채워요)
export function layoutOf(p) {
  const d = defaultLayout()
  const raw = orgOf(p).layouts && orgOf(p).layouts.sch
  if (!isObj(raw)) return d
  const out = { ...d }
  if (NUMS.some((n) => n.key === raw.num)) out.num = raw.num
  if (Array.isArray(raw.appr)) {
    out.appr = raw.appr.filter((a) => typeof a === 'string').slice(0, MAX_APPR).map((a) => a.slice(0, MAX_APPR_LEN))
  }
  if (Array.isArray(raw.info)) {
    const seen = new Set()
    out.info = raw.info
      .filter((it) => isObj(it) && typeof it.f === 'string' && !seen.has(it.f) && seen.add(it.f))
      .slice(0, MAX_INFO_CELLS)
      .map((it) => (BUILTIN_INFO.includes(it.f)
        ? { f: it.f, k: strOf(it.k, '', MAX_LABEL) }
        : { f: it.f, k: strOf(it.k, '', MAX_LABEL), v: strOf(it.v, '', MAX_INFO_VAL) }))
  }
  if (Array.isArray(raw.secs)) {
    const seen = new Set()
    out.secs = raw.secs
      .filter((s) => isObj(s) && typeof s.id === 'string' && !seen.has(s.id) && seen.add(s.id))
      .slice(0, MAX_SECS)
      .map((s) => (BUILTIN_SEC.includes(s.id)
        ? { id: s.id, t: strOf(s.t, '', MAX_SEC_TITLE) }
        : { id: s.id, t: strOf(s.t, '', MAX_SEC_TITLE), x: strOf(s.x, '', MAX_SEC_TEXT) }))
  }
  if (isObj(raw.th)) out.th = Object.fromEntries(Object.keys(d.th).map((k) => [k, strOf(raw.th[k], d.th[k], MAX_LABEL)]))
  if (isObj(raw.sl)) out.sl = Object.fromEntries(Object.keys(d.sl).map((k) => [k, strOf(raw.sl[k], d.sl[k], MAX_LABEL)]))
  return out
}

// 서버로 보낼 모양. 기본 모양과 같으면 빈 {} 를 보내서 기본으로 돌아가게 해요
export function layoutPayload(d) {
  const L = d.layout
  if (!L) return {}
  const clean = {
    ...L,
    appr: L.appr.map((a) => a.trim()),
    info: L.info.map((it) => ({ ...it, k: it.k.trim(), ...(it.v != null ? { v: it.v.trim() } : {}) })),
    secs: L.secs.map((s) => ({ ...s, t: s.t.trim(), ...(s.x != null ? { x: s.x.trim() } : {}) })),
  }
  return JSON.stringify(clean) === JSON.stringify(defaultLayout()) ? {} : clean
}

// ---------- 일정 줄 ----------
// 기획서의 일정 글과 저장된 상태를 합쳐서 [{ week, task, status }] 로 만들어요
function schRows(p) {
  const status = orgOf(p).sch_status || []
  return parseSchedule(p.schedule).map((r, i) => ({
    week: r.week,
    task: r.task,
    status: STATUS.some((s) => s.key === status[i]) ? status[i] : 'todo',
  }))
}

const maxWeekOf = (rows) => rows.reduce((m, r) => Math.max(m, Number(r.week) || 0), 0)

// 지금 쓰는 종료일 (직접 고른 날짜가 있으면 그 날짜, 없으면 마지막 주차로 계산)
function endOf(p) {
  const org = orgOf(p)
  return org.sch_end || autoEnd(org.sch_start, maxWeekOf(schRows(p)))
}

// ---------- 수정 ----------
let seq = 0
const newId = () => `n${Date.now()}-${seq++}`
const newLayId = () => `c${Date.now().toString(36)}${seq++}`

// 수정을 시작할 때 쓰는 초안
export function makeScheduleDraft(p) {
  const org = orgOf(p)
  const rows = schRows(p).map((r, i) => ({
    id: `r${i}`, week: r.week == null ? '' : String(r.week), task: r.task, status: r.status,
  }))
  return {
    title: p.idea || '',
    doc_no: schDocNoOf(p), written: p.created_at || '',
    company: org.company, dept: org.dept, author: org.author,
    start: org.sch_start || '', end: endOf(p),
    rows: rows.length ? rows : [{ id: newId(), week: '1', task: '', status: 'todo' }],
    layout: layoutOf(p),
  }
}

// 초안을 서버에 저장할 일정 글("1주차: 내용" 줄들)로 바꿔요
export function buildScheduleText(d) {
  return d.rows
    .map((r) => {
      const w = String(r.week || '').trim()
      const t = String(r.task || '').trim().replace(/\s*[|｜\n]+\s*/g, ' ')
      return w ? `${w}주차: ${t}` : (t || '-')
    })
    .join('\n')
}

// 서버로 보낼 줄별 상태
export const statusList = (d) => d.rows.map((r) => r.status)

// 서버로 보낼 종료일. 마지막 주차로 계산한 날짜와 같으면 비워서 보내요 (일정이 늘면 같이 따라가게)
export function endPayload(d) {
  const maxWeek = d.rows.reduce((m, r) => Math.max(m, Number(r.week) || 0), 0)
  return d.end === autoEnd(d.start, maxWeek) ? '' : d.end
}

// 저장 전 검사 (문제 있는 칸 → 안내 글)
export function validateSchedule(d) {
  const errs = {}
  const title = (d.title || '').trim()
  if (!title) errs.title = '제목을 적어 주세요.'
  else if (title.length > MAX_TITLE) errs.title = `제목은 ${MAX_TITLE}자까지 적을 수 있어요. (지금 ${title.length}자)`
  if ((d.doc_no || '').trim().length > MAX_DOC_NO) errs.doc_no = `문서번호는 ${MAX_DOC_NO}자 이내로 써 주세요.`
  if (d.written && !isDate(d.written)) errs.written = '작성일을 날짜로 골라 주세요.'
  for (const [k, label] of [['company', '회사명'], ['dept', '작성부서'], ['author', '작성자']]) {
    if ((d[k] || '').trim().length > MAX_INFO) errs[k] = `${label}은 ${MAX_INFO}자 이내로 써 주세요.`
  }
  if (d.start && !isDate(d.start)) errs.start = '시작일을 날짜로 골라 주세요.'
  if (d.end && !isDate(d.end)) errs.end = '종료일을 날짜로 골라 주세요.'
  if (!errs.start && !errs.end && d.start && d.end && d.end < d.start) {
    errs.end = '종료일이 시작일보다 빨라요.'
  }
  if (d.rows.length === 0) errs.rows = '일정을 한 줄 이상 적어 주세요.'
  if (d.rows.length > MAX_ROWS) errs.rows = `일정은 ${MAX_ROWS}줄까지 쓸 수 있어요.`
  d.rows.forEach((r, i) => {
    const w = String(r.week || '').trim()
    const t = String(r.task || '').trim()
    if (w && (!/^\d{1,2}$/.test(w) || Number(w) < 1)) errs[`row${i}`] = '주차는 1~99 숫자로 써 주세요.'
    else if (!t) errs[`row${i}`] = '내용이 비어 있어요.'
    else if (t.length > MAX_ROW_TASK) errs[`row${i}`] = `내용은 ${MAX_ROW_TASK}자 이내로 써 주세요. (지금 ${t.length}자)`
  })
  if (!errs.rows && buildScheduleText(d).length > MAX_TEXT) errs.rows = `일정 글이 너무 길어요. ${MAX_TEXT}자 이내로 줄여 주세요.`
  const L = d.layout
  if (L) {
    if (L.secs.some((s) => !s.t.trim())) errs.layout = '항목 이름이 비어 있어요. 이름을 적거나 항목을 지워 주세요.'
    else if (L.info.some((it) => !it.k.trim())) errs.layout = '정보표의 이름 칸이 비어 있어요. 이름을 적거나 칸을 지워 주세요.'
    else if (L.appr.some((a) => !a.trim())) errs.layout = '결재란 직책이 비어 있어요. 이름을 적거나 칸을 지워 주세요.'
    else if (Object.values(L.th).some((v) => !v.trim()) || Object.values(L.sl).some((v) => !v.trim())) {
      errs.layout = '표의 이름 칸이 비어 있어요. 이름을 적어 주세요.'
    }
  }
  return errs
}

// ---------- 문서(A4 장) ----------
// 결재란 (보기·PDF·인쇄용)
function ApprovalBox({ names }) {
  const cell = { border: '1px solid #9ca3af' }
  return (
    <table style={{ borderCollapse: 'collapse', textAlign: 'center', flexShrink: 0 }}>
      <tbody>
        <tr>
          <td rowSpan={2} style={{ ...cell, width: 28, fontSize: 11, lineHeight: 1.2, fontWeight: 700, background: '#f3f4f6' }}>
            결<br />재
          </td>
          {names.map((n, i) => (
            <td key={i} style={{ ...cell, width: 62, padding: '4px 0', fontSize: 11, fontWeight: 700, background: '#f3f4f6' }}>{n}</td>
          ))}
        </tr>
        <tr>
          {names.map((n, i) => <td key={i} style={{ ...cell, height: 46 }} />)}
        </tr>
      </tbody>
    </table>
  )
}

// 문서를 A4 장으로 나눌 수 있게 블록들로 만들어요 (화면·PDF·인쇄·수정 중 장 수 세기가 같이 써요)
export function scheduleBlocks(p) {
  const org = orgOf(p)
  const lay = layoutOf(p)
  const rows = schRows(p)
  const maxWeek = maxWeekOf(rows)
  const start = org.sch_start
  const hasDates = !!start
  const endText = endOf(p)
  const doneCount = rows.filter((r) => r.status === 'done').length
  const pct = rows.length ? Math.round((doneCount / rows.length) * 100) : 0
  const todayKey = ymd(new Date())
  const docNo = schDocNoOf(p)
  const written = p.created_at || ''

  const bd = '1px solid #cbd5e1'
  const cell = { border: bd, padding: '6px 10px', fontSize: 13, lineHeight: 1.7 }
  const th = { ...cell, background: '#f1f5f9', fontWeight: 700, width: 90, textAlign: 'left', verticalAlign: 'top' }

  const blocks = []

  // 정보표 한 칸의 값
  const infoVal = (it) => {
    if (it.f === 'docno') return docNo
    if (it.f === 'written') return written || '-'
    if (it.f === 'dept') return org.dept || '-'
    if (it.f === 'author') return org.author || '-'
    return it.v || '-'
  }
  const infoRows = []
  for (let i = 0; i < lay.info.length; i += 2) infoRows.push(lay.info.slice(i, i + 2))

  // 맨 위: 결재란 + 회사명 + 제목 + 문서 정보
  blocks.push({
    key: 'head',
    group: 'head',
    sig: [p.idea, org.company, docNo, written, org.dept, org.author, JSON.stringify([lay.info, lay.appr])].join('|'),
    node: (
      <div style={{ borderTop: `3px solid ${ACCENT}`, paddingTop: 16 }}>
        {lay.appr.length > 0 && (
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 12 }}>
            <ApprovalBox names={lay.appr} />
          </div>
        )}
        <div style={{ textAlign: 'center', marginBottom: 20 }}>
          {org.company && <div style={{ fontSize: 14, fontWeight: 700, color: '#64748b', marginBottom: 4 }}>{org.company}</div>}
          <div style={{ fontSize: 25, fontWeight: 900, lineHeight: 1.3 }}>{p.idea}</div>
        </div>
        {infoRows.length > 0 && (
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <tbody>
              {infoRows.map((pair, ri) => (
                <tr key={ri}>
                  {pair.map((it) => (
                    <FragmentPair key={it.f} th={th} cell={cell} k={it.k} v={infoVal(it)} span={pair.length === 1 ? 3 : 1} />
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    ),
  })

  // 번호 + 제목 줄 (첫 블록에만 나와요)
  const head = (no, title) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, borderBottom: `2px solid ${ACCENT}`, paddingBottom: 4, marginBottom: 10 }}>
      {no && <span style={{ fontWeight: 900, fontSize: 14, color: ACCENT }}>{no}</span>}
      <b style={{ fontSize: 15 }}>{title}</b>
    </div>
  )

  const addSection = (no, title, items, prefix) => {
    items.forEach((it, i) => {
      const first = i === 0
      blocks.push({
        key: `${prefix}-${i}`, group: prefix, sig: first ? `${it.sig}|${no}|${title}` : it.sig,
        keep: first ? Math.min(2, items.length - 1) : 0,   // 제목 아래에 줄이 3개는 같이 있어야 해요
        node: (
          <div style={{ paddingTop: first ? 24 : 0 }}>
            {first && head(no, title)}
            {it.node}
          </div>
        ),
      })
    })
  }

  // 일정 요약
  const sumItems = () => [{
    sig: [maxWeek, rows.length, start, endText, doneCount, JSON.stringify(lay.sl)].join('|'),
    node: (
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <tbody>
          <tr>
            <th style={th}>{lay.sl.total}</th>
            <td style={cell}>{maxWeek > 0 ? `${maxWeek}주 · ${rows.length}단계` : `${rows.length}단계`}</td>
            <th style={th}>{lay.sl.range}</th>
            <td style={cell}>{start || endText ? `${start || '미정'} → ${endText || '미정'}` : '미정'}</td>
          </tr>
          <tr>
            <th style={th}>{lay.sl.prog}</th>
            <td style={cell} colSpan={3}>
              {doneCount} / {rows.length} 완료 ({pct}%)
              <div style={{ height: 9, background: '#e2e8f0', borderRadius: 9, overflow: 'hidden', marginTop: 6 }}>
                <div style={{ height: 9, width: `${pct}%`, background: ACCENT }} />
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    ),
  }]

  // 추진 일정 (한 줄씩 블록)
  const cellStyle = (w, first, extra) => ({
    ...(w ? { width: w, flexShrink: 0 } : { flex: 1, minWidth: 0 }),
    padding: '7px 10px', fontSize: 13, lineHeight: 1.6,
    borderLeft: first ? 'none' : bd,
    ...extra,
  })
  const headRow = (
    <div style={{ display: 'flex', borderTop: bd, borderLeft: bd, borderRight: bd, borderBottom: bd, background: '#f1f5f9', fontWeight: 700, textAlign: 'center' }}>
      <div style={cellStyle(64, true)}>{lay.th.week}</div>
      {hasDates && <div style={cellStyle(128, false)}>{lay.th.period}</div>}
      <div style={cellStyle(0, false)}>{lay.th.task}</div>
      <div style={cellStyle(86, false)}>{lay.th.status}</div>
    </div>
  )

  const rowItems = () => {
    const items = rows.map((r, i) => {
      const range = hasDates ? weekRange(start, r.week) : null
      const now = !!range && todayKey >= ymd(range.from) && todayKey <= ymd(range.to)
      const st = statusOf(r.status)
      return {
        sig: [r.week, r.task, r.status, range ? ymd(range.from) : '', now ? 1 : 0, i === 0 ? JSON.stringify(lay.th) : ''].join('|'),
        node: (
          <div>
            {i === 0 && headRow}
            <div style={{ display: 'flex', borderLeft: bd, borderRight: bd, borderBottom: bd, background: now ? '#eef2ff' : '#ffffff' }}>
              <div style={cellStyle(64, true, { textAlign: 'center', fontWeight: 800, color: ACCENT })}>{r.week ? `${r.week}주차` : '-'}</div>
              {hasDates && (
                <div style={cellStyle(128, false, { textAlign: 'center', fontSize: 12, color: '#64748b' })}>
                  {range ? `${md(range.from)} ~ ${md(range.to)}` : '-'}
                </div>
              )}
              <div style={cellStyle(0, false)}>
                {now && (
                  <span style={{ display: 'inline-block', background: ACCENT, color: '#ffffff', fontSize: 10.5, fontWeight: 700, padding: '1px 7px', borderRadius: 99, marginRight: 6 }}>이번 주</span>
                )}
                {r.task}
              </div>
              <div style={cellStyle(86, false, { textAlign: 'center' })}>
                <span style={{ display: 'inline-block', fontSize: 11.5, fontWeight: 800, padding: '2px 9px', borderRadius: 99, background: st.bg, color: st.fg }}>{st.label}</span>
              </div>
            </div>
          </div>
        ),
      }
    })
    return items.length ? items : [{ sig: 'empty', node: <div style={{ height: 8 }} /> }]
  }

  // 직접 만든 항목 (글 한 덩어리)
  const textItems = (s) => [{
    sig: s.x || '',
    node: (
      <div style={{ whiteSpace: 'pre-wrap', fontSize: 13, lineHeight: 1.8, minHeight: 20 }}>{s.x || ''}</div>
    ),
  }]

  lay.secs.forEach((s, i) => {
    const no = numLabel(lay.num, i)
    if (s.id === 'sum') addSection(no, s.t, sumItems(), 'sum')
    else if (s.id === 'row') addSection(no, s.t, rowItems(), 'row')
    else addSection(no, s.t, textItems(s), `x${s.id}`)
  })

  return blocks
}

// 정보표의 이름 칸 + 값 칸 (보기용)
function FragmentPair({ th, cell, k, v, span }) {
  return (
    <>
      <th style={th}>{k}</th>
      <td style={cell} colSpan={span}>{v}</td>
    </>
  )
}

// 수정 중인 초안을 기획서 모양으로 바꿔요 (장 수를 미리 세기 위해서예요)
function draftSchedProject(p, d) {
  return {
    ...p,
    idea: d.title,
    created_at: d.written || p.created_at,
    schedule: buildScheduleText(d),
    org: {
      ...orgOf(p),
      company: d.company, dept: d.dept, author: d.author,
      sch_doc_no: (d.doc_no || '').trim(),
      sch_start: d.start, sch_end: d.end,
      sch_status: d.rows.map((r) => r.status),
      layouts: { ...(orgOf(p).layouts || {}), sch: d.layout },
    },
  }
}

function Err({ text }) {
  return text ? <p className="text-xs text-red-600 mt-1">{text}</p> : null
}

// 추진 일정 한 장. 보기 상태에서는 A4 한 장씩 넘겨 보고, 수정 상태에서는 문서 그대로 눌러서 고쳐요
//  onPageCount: 수정 중 지금 몇 장인지 알려 줄 함수 (5장을 넘으면 저장을 막을 때 써요)
export default function ScheduleSheet(props) {
  const { project: p, editing, draft } = props
  if (!editing || !draft) {
    return <PagedScreen blocks={scheduleBlocks(p)} resetKey={p.id} />
  }
  return <ScheduleEditor {...props} />
}

// 칸 색: 채움 #FAFBFF, 테두리 #A3B3FF, 누르면 #4F46E5
const fld = (bad) =>
  `rounded-[10px] border-2 px-2.5 py-1 text-[12.5px] outline-none placeholder:text-slate-400 ${
    bad
      ? 'border-red-400 bg-red-50'
      : 'border-[#A3B3FF] bg-[#FAFBFF] focus:border-[#4F46E5] focus:shadow-[0_0_0_3px_rgba(79,70,229,0.15)]'
  }`
const iconBtn = 'w-7 h-7 shrink-0 rounded-lg border border-slate-300 bg-white text-slate-500 text-xs hover:bg-slate-50 disabled:opacity-30 disabled:cursor-not-allowed'
const tbBtn = 'px-2.5 py-1 rounded-md text-[12px] font-bold text-white hover:bg-white/15 disabled:opacity-40 disabled:cursor-not-allowed'
const menuItem = 'block w-full text-left px-3 py-1.5 rounded-lg hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed'

function ScheduleEditor({ project: p, draft, setDraft, errors = {}, onPageCount }) {
  const [count, measureEl] = usePageCount(scheduleBlocks(draftSchedProject(p, draft)))
  useEffect(() => { if (onPageCount) onPageCount(count) }, [count])   // eslint-disable-line react-hooks/exhaustive-deps

  const lay = draft.layout
  const [sel, setSel] = useState('')        // 도구막대가 떠 있는 곳: 'appr' | 'info'
  const [menu, setMenu] = useState('')      // ⋮ 메뉴가 열린 항목 id
  const [dragId, setDragId] = useState('')  // 끌고 있는 항목 id

  const set = (k, v) => setDraft((d) => ({ ...d, [k]: v }))
  const setLay = (fn) => setDraft((d) => ({ ...d, layout: fn(d.layout) }))
  const setRow = (i, patch) => setDraft((d) => ({ ...d, rows: d.rows.map((r, j) => (j === i ? { ...r, ...patch } : r)) }))

  // ----- ↩ ↪ (되돌리기·다시 하기) -----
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

  // ⋮ 메뉴는 바깥을 누르면 닫혀요
  useEffect(() => {
    if (!menu) return undefined
    const close = (e) => { if (!e.target.closest || !e.target.closest('[data-menu]')) setMenu('') }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [menu])

  // ✨ AI에게 물어보기: AI Tutor 에게 단계 나누기를 부탁해요 (서랍은 Planner 가 열어 줘요)
  const askAi = () => window.dispatchEvent(new CustomEvent('plana:ask-ai', { detail: { key: 'step', question: '' } }))

  // ----- 일정 줄 -----
  // 줄 순서 바꾸기: 내용과 상태만 자리를 바꾸고, 주차 번호는 그 자리에 그대로 둬요
  const move = (i, dir) => setDraft((d) => {
    const j = i + dir
    if (j < 0 || j >= d.rows.length) return d
    const rows = d.rows.map((r) => ({ ...r }))
    const a = rows[i]
    const b = rows[j]
    rows[i] = { ...a, task: b.task, status: b.status }
    rows[j] = { ...b, task: a.task, status: a.status }
    return { ...d, rows }
  })
  const del = (i) => setDraft((d) => (d.rows.length <= 1 ? d : { ...d, rows: d.rows.filter((_, j) => j !== i) }))
  const addRow = (at) => setDraft((d) => {
    if (d.rows.length >= MAX_ROWS) return d
    const next = d.rows.reduce((m, r) => Math.max(m, Number(r.week) || 0), 0) + 1
    const row = { id: newId(), week: String(next), task: '', status: 'todo' }
    const rows = d.rows.slice()
    rows.splice(at == null ? rows.length : at, 0, row)
    return { ...d, rows }
  })

  // ----- 항목(01, 02 …) -----
  const setSec = (id, patch) => setLay((L) => ({ ...L, secs: L.secs.map((s) => (s.id === id ? { ...s, ...patch } : s)) }))
  const addSec = (at) => setLay((L) => {
    if (L.secs.length >= MAX_SECS) return L
    const secs = L.secs.slice()
    secs.splice(at, 0, { id: newLayId(), t: '새 항목', x: '' })
    return { ...L, secs }
  })
  const delSec = (id) => setLay((L) => ({ ...L, secs: L.secs.filter((s) => s.id !== id) }))
  const dupSec = (id) => setLay((L) => {
    const i = L.secs.findIndex((s) => s.id === id)
    if (i < 0 || L.secs.length >= MAX_SECS) return L
    const s = L.secs[i]
    const secs = L.secs.slice()
    secs.splice(i + 1, 0, { ...s, id: newLayId(), t: `${s.t} (복사)`.slice(0, MAX_SEC_TITLE) })
    return { ...L, secs }
  })
  const moveSec = (id, dir) => setLay((L) => {
    const i = L.secs.findIndex((s) => s.id === id)
    const j = i + dir
    if (i < 0 || j < 0 || j >= L.secs.length) return L
    const secs = L.secs.slice();
    [secs[i], secs[j]] = [secs[j], secs[i]]
    return { ...L, secs }
  })
  const dropSec = (toId) => {
    const fromId = dragId
    setDragId('')
    if (!fromId || fromId === toId) return
    setLay((L) => {
      const from = L.secs.findIndex((s) => s.id === fromId)
      const to = L.secs.findIndex((s) => s.id === toId)
      if (from < 0 || to < 0) return L
      const secs = L.secs.slice()
      const [it] = secs.splice(from, 1)
      secs.splice(to, 0, it)
      return { ...L, secs }
    })
  }

  // ----- 결재란 -----
  const addAppr = () => setLay((L) => (L.appr.length >= MAX_APPR ? L : { ...L, appr: [...L.appr, ''] }))
  const delApprLast = () => setLay((L) => (L.appr.length <= 1 ? L : { ...L, appr: L.appr.slice(0, -1) }))
  const setAppr = (i, v) => setLay((L) => ({ ...L, appr: L.appr.map((a, j) => (j === i ? v : a)) }))
  const showAppr = () => {
    setLay((L) => ({ ...L, appr: [...(orgOf(p).approvers || ['담당', '팀장'])].slice(0, MAX_APPR) }))
    setSel('appr')
  }
  const removeAppr = () => { setLay((L) => ({ ...L, appr: [] })); setSel('') }

  // ----- 정보표 -----
  const setInfo = (f, patch) => setLay((L) => ({ ...L, info: L.info.map((it) => (it.f === f ? { ...it, ...patch } : it)) }))
  const addInfo = () => setLay((L) => (L.info.length >= MAX_INFO_CELLS ? L : { ...L, info: [...L.info, { f: newLayId(), k: '', v: '' }] }))
  const delInfo = (f) => setLay((L) => ({ ...L, info: L.info.filter((it) => it.f !== f) }))

  const over = count > MAX_PAGES
  const h = hist.current

  const infoField = (it) => {
    if (it.f === 'docno') {
      return (
        <>
          <input value={draft.doc_no} onChange={(e) => set('doc_no', e.target.value)}
            maxLength={MAX_DOC_NO} placeholder="비우면 자동 번호" aria-label="문서번호"
            className={`${fld(errors.doc_no)} w-full`} />
          <Err text={errors.doc_no} />
        </>
      )
    }
    if (it.f === 'written') {
      return (
        <>
          <input type="date" value={draft.written} onChange={(e) => set('written', e.target.value)}
            aria-label="작성일" className={`${fld(errors.written)} w-full`} />
          <Err text={errors.written} />
        </>
      )
    }
    if (it.f === 'dept' || it.f === 'author') {
      return (
        <>
          <input value={draft[it.f]} onChange={(e) => set(it.f, e.target.value)}
            maxLength={MAX_INFO + 10} placeholder="직접 입력" aria-label={it.k}
            className={`${fld(errors[it.f])} w-full`} />
          <Err text={errors[it.f]} />
        </>
      )
    }
    return (
      <input value={it.v || ''} onChange={(e) => setInfo(it.f, { v: e.target.value })}
        maxLength={MAX_INFO_VAL} placeholder="내용을 입력하세요" aria-label={`${it.k} 내용`}
        className={`${fld(false)} w-full`} />
    )
  }

  // 일정 요약 (수정)
  const sumEdit = () => {
    const maxWeek = draft.rows.reduce((m, r) => Math.max(m, Number(r.week) || 0), 0)
    const doneCount = draft.rows.filter((r) => r.status === 'done').length
    const pct = draft.rows.length ? Math.round((doneCount / draft.rows.length) * 100) : 0
    const thIn = (k) => (
      <input value={lay.sl[k]} onChange={(e) => setLay((L) => ({ ...L, sl: { ...L.sl, [k]: e.target.value } }))}
        maxLength={MAX_LABEL} aria-label={`${lay.sl[k]} 이름`} className={`${fld(!lay.sl[k].trim())} w-full font-bold`} />
    )
    const thc = 'w-28 bg-slate-50 border border-slate-200 px-2 py-1.5 align-top'
    const tdc = 'border border-slate-200 px-3 py-1.5 text-slate-700 text-[12.5px]'
    return (
      <table className="w-full border-collapse">
        <tbody>
          <tr>
            <th className={thc}>{thIn('total')}</th>
            <td className={tdc}>{maxWeek > 0 ? `${maxWeek}주 · ${draft.rows.length}단계` : `${draft.rows.length}단계`}</td>
            <th className={thc}>{thIn('range')}</th>
            <td className={tdc}>
              <div className="flex items-center gap-1.5 flex-wrap">
                <input type="date" value={draft.start} onChange={(e) => set('start', e.target.value)}
                  aria-label="시작일" className={fld(errors.start)} />
                <span className="text-slate-400">→</span>
                <input type="date" value={draft.end} onChange={(e) => set('end', e.target.value)}
                  aria-label="종료일" className={fld(errors.end)} />
              </div>
              <Err text={errors.start} />
              <Err text={errors.end} />
              <p className="text-[11px] text-slate-400 mt-1">시작일을 비우면 날짜 없이 주차만 보여요. 종료일을 지우면 마지막 주차로 자동 계산해요.</p>
            </td>
          </tr>
          <tr>
            <th className={thc}>{thIn('prog')}</th>
            <td className={tdc} colSpan={3}>
              {doneCount} / {draft.rows.length} 완료 ({pct}%)
              <div className="h-[9px] bg-slate-200 rounded-full overflow-hidden mt-1.5">
                <div className="h-[9px]" style={{ width: `${pct}%`, background: ACCENT }} />
              </div>
              <p className="text-[11px] text-slate-400 mt-1">아래 일정의 상태에 따라 자동으로 계산돼요.</p>
            </td>
          </tr>
        </tbody>
      </table>
    )
  }

  // 추진 일정 표 (수정)
  const rowEdit = () => {
    const hasDates = !!draft.start
    const thIn = (k, cls) => (
      <input value={lay.th[k]} onChange={(e) => setLay((L) => ({ ...L, th: { ...L.th, [k]: e.target.value } }))}
        maxLength={MAX_LABEL} aria-label={`${lay.th[k]} 이름`}
        className={`${fld(!lay.th[k].trim())} text-center font-bold ${cls}`} />
    )
    return (
      <div>
        <div className="flex items-center gap-2 mb-1.5">
          {thIn('week', '!w-16')}
          {hasDates && thIn('period', '!w-[128px]')}
          {thIn('task', 'flex-1 min-w-0')}
          {thIn('status', '!w-[96px]')}
          <div className="w-[116px] shrink-0" />
        </div>
        <div className="flex flex-col gap-2">
          {draft.rows.map((r, i) => {
            const range = hasDates ? weekRange(draft.start, Number(r.week)) : null
            return (
              <div key={r.id}>
                <div className="flex items-center gap-2">
                  <input value={r.week} onChange={(e) => setRow(i, { week: e.target.value })}
                    inputMode="numeric" maxLength={2} aria-label={`${i + 1}번째 주차`} placeholder="주"
                    className={`${fld(errors[`row${i}`] && /주차/.test(errors[`row${i}`]))} !w-16 text-center font-bold`} />
                  {hasDates && (
                    <div className="w-[128px] shrink-0 text-center text-[12px] text-slate-500">
                      {range ? `${md(range.from)} ~ ${md(range.to)}` : '-'}
                    </div>
                  )}
                  <input value={r.task} onChange={(e) => setRow(i, { task: e.target.value })}
                    aria-label={`${i + 1}번째 일정 내용`} placeholder="이 주에 할 일을 적어 주세요"
                    className={`${fld(errors[`row${i}`] && !/주차/.test(errors[`row${i}`]))} flex-1 min-w-0`} />
                  <select value={r.status} onChange={(e) => setRow(i, { status: e.target.value })}
                    aria-label={`${i + 1}번째 진행 상태`} className={`${fld(false)} shrink-0 w-[96px]`}>
                    {STATUS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                  </select>
                  <div className="flex gap-1 shrink-0 w-[116px]">
                    <button type="button" className={iconBtn} onClick={() => addRow(i + 1)} disabled={draft.rows.length >= MAX_ROWS} aria-label="아래에 줄 추가" title="아래에 줄 추가">＋</button>
                    <button type="button" className={iconBtn} onClick={() => move(i, -1)} disabled={i === 0} aria-label="위로">▲</button>
                    <button type="button" className={iconBtn} onClick={() => move(i, 1)} disabled={i === draft.rows.length - 1} aria-label="아래로">▼</button>
                    <button type="button" className={`${iconBtn} hover:!text-red-600`} onClick={() => del(i)} disabled={draft.rows.length <= 1} aria-label="줄 지우기">×</button>
                  </div>
                </div>
                <Err text={errors[`row${i}`]} />
              </div>
            )
          })}
        </div>
        <button type="button" onClick={() => addRow()} disabled={draft.rows.length >= MAX_ROWS}
          className="mt-3 w-full border-2 border-dashed border-[#4F46E5] text-[#4F46E5] text-[13px] font-bold rounded-xl py-2 hover:bg-indigo-50 disabled:opacity-40">
          ＋ 주차 추가
        </button>
        <Err text={errors.rows} />
        {draft.rows.filter((r) => String(r.task || '').trim()).length < 4 && (
          <button type="button" onClick={askAi}
            className="mt-2 text-[11px] font-bold text-indigo-600 hover:text-indigo-800 hover:underline">
            ✨ AI에게 물어보기 <span className="font-normal text-slate-400">· 일정이 아직 짧아요</span>
          </button>
        )}
        <p className="text-[11px] text-slate-400 mt-2">표의 기간(날짜)은 시작일과 주차로 자동 계산돼요.</p>
      </div>
    )
  }

  const infoRows = []
  for (let i = 0; i < lay.info.length; i += 2) infoRows.push(lay.info.slice(i, i + 2))

  const wrapFocus = (name) => ({
    onFocus: () => setSel(name),
    onBlur: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setSel((s) => (s === name ? '' : s)) },
  })
  const keepFocus = (e) => e.preventDefault()   // 도구막대를 눌러도 칸의 선택이 풀리지 않게 해요

  return (
    <div>
      {measureEl}

      {/* 위쪽 도구: ↩ ↪ · 번호 모양 · 장 수 */}
      <div className="mb-3 max-w-[860px] mx-auto bg-white rounded-2xl border border-[#e5e1d8] px-3 py-2 flex items-center gap-2 flex-wrap">
        <button type="button" className={iconBtn} onClick={undo} disabled={!h.past.length} aria-label="되돌리기" title="되돌리기">↩</button>
        <button type="button" className={iconBtn} onClick={redo} disabled={!h.future.length} aria-label="다시 하기" title="다시 하기">↪</button>
        <span className="text-xs text-slate-500 ml-2">번호 모양</span>
        <div className="inline-flex rounded-lg border border-slate-200 overflow-hidden">
          {NUMS.map((n) => (
            <button key={n.key} type="button" onClick={() => setLay((L) => ({ ...L, num: n.key }))}
              className={`px-3 py-1 text-xs font-bold ${lay.num === n.key ? 'bg-[#4F46E5] text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}>
              {n.label}
            </button>
          ))}
        </div>
        <span className={`ml-auto text-[13px] font-bold ${over ? 'text-red-700' : 'text-slate-600'}`}>
          현재 <b className={`text-base ${over ? 'text-red-700' : 'text-indigo-600'}`}>{count}장</b>{' '}
          <span className="font-medium text-slate-500">(최대 {MAX_PAGES}장)</span>
        </span>
        <span className="basis-full text-[11px] text-slate-400">고친 내용은 오른쪽 위 ‘저장’을 눌러야 반영돼요.</span>
      </div>
      {(over || errors.total) && (
        <div className="max-w-[860px] mx-auto mb-2"><Err text={errors.total || `${MAX_PAGES}장을 넘었어요. 글을 줄여야 저장할 수 있어요.`} /></div>
      )}
      {errors.layout && <div className="max-w-[860px] mx-auto mb-2"><Err text={errors.layout} /></div>}

      <div className="relative bg-white rounded-[20px] border border-[#e5e1d8] shadow-sm pl-10 pr-6 sm:pl-14 sm:pr-12 py-10 max-w-[860px] mx-auto">
        {/* 머리글: 결재란 + 회사명 + 제목 */}
        <div className="pt-4 mb-6" style={{ borderTop: `3px solid ${ACCENT}` }}>
          <div className="flex justify-end mb-3">
            {lay.appr.length > 0 ? (
              <div className="relative" tabIndex={-1} {...wrapFocus('appr')}>
                {sel === 'appr' && (
                  <div onMouseDown={keepFocus} className="absolute -top-9 right-0 z-10 flex items-center gap-0.5 bg-slate-900 rounded-lg px-1 py-1 shadow-lg">
                    <button type="button" className={tbBtn} onClick={addAppr} disabled={lay.appr.length >= MAX_APPR}>칸 추가</button>
                    <button type="button" className={tbBtn} onClick={delApprLast} disabled={lay.appr.length <= 1}>칸 지우기</button>
                    <button type="button" className={`${tbBtn} !text-red-300`} onClick={removeAppr}>결재란 삭제</button>
                  </div>
                )}
                <table className={`border-collapse text-center rounded-lg ${sel === 'appr' ? 'outline outline-2 outline-[#4F46E5]' : ''}`}>
                  <tbody>
                    <tr>
                      <td rowSpan={2} className="border border-slate-400 w-7 text-[11px] leading-tight font-bold bg-slate-100">결<br />재</td>
                      {lay.appr.map((a, i) => (
                        <td key={i} className="border border-slate-400 p-1 bg-slate-100">
                          <input value={a} onChange={(e) => setAppr(i, e.target.value)} maxLength={MAX_APPR_LEN}
                            aria-label={`결재 ${i + 1}번째 직책`} placeholder="직책"
                            className={`${fld(!a.trim())} !px-1 !py-0.5 !text-[11px] !font-bold w-[62px] text-center`} />
                        </td>
                      ))}
                    </tr>
                    <tr>{lay.appr.map((a, i) => <td key={i} className="border border-slate-400 h-[46px]" />)}</tr>
                  </tbody>
                </table>
              </div>
            ) : (
              <button type="button" onClick={showAppr}
                className="border-2 border-dashed border-[#A3B3FF] text-[#4F46E5] text-xs font-bold rounded-lg px-3 py-1.5 hover:bg-indigo-50">
                ＋ 결재란 추가
              </button>
            )}
          </div>

          <input value={draft.company} onChange={(e) => set('company', e.target.value)}
            maxLength={MAX_INFO + 10} placeholder="회사명 (비워 둬도 돼요)" aria-label="회사명"
            className={`${fld(errors.company)} w-full text-center`} />
          <Err text={errors.company} />
          <input value={draft.title} onChange={(e) => set('title', e.target.value)}
            maxLength={MAX_TITLE} placeholder="제목을 입력하세요" aria-label="제목"
            className={`${fld(errors.title)} w-full mt-2 text-center text-[22px] font-black py-1.5`} />
          <Err text={errors.title} />
        </div>

        {/* 정보표 */}
        <div className="relative mb-7" tabIndex={-1} {...wrapFocus('info')}>
          {sel === 'info' && (
            <div onMouseDown={keepFocus} className="absolute -top-9 right-0 z-10 flex items-center gap-0.5 bg-slate-900 rounded-lg px-1 py-1 shadow-lg">
              <button type="button" className={tbBtn} onClick={addInfo} disabled={lay.info.length >= MAX_INFO_CELLS}>＋ 칸 추가</button>
              <span className="text-[11px] text-slate-300 px-1">칸 오른쪽 × 로 지울 수 있어요</span>
            </div>
          )}
          {infoRows.length > 0 ? (
            <table className="w-full text-[12.5px] border-collapse">
              <tbody>
                {infoRows.map((pair, ri) => (
                  <tr key={ri}>
                    {pair.map((it) => (
                      <PairEdit key={it.f} it={it} span={pair.length === 1 ? 3 : 1}
                        onK={(v) => setInfo(it.f, { k: v })} onDel={() => delInfo(it.f)} showDel={sel === 'info'}>
                        {infoField(it)}
                      </PairEdit>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <button type="button" onClick={addInfo}
              className="w-full border-2 border-dashed border-[#A3B3FF] text-[#4F46E5] text-xs font-bold rounded-lg py-2 hover:bg-indigo-50">
              ＋ 정보표 칸 추가
            </button>
          )}
        </div>

        {/* 항목들 (01, 02 …) */}
        {lay.secs.map((s, i) => {
          const no = numLabel(lay.num, i)
          const builtin = BUILTIN_SEC.includes(s.id)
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
                {no && <span className="font-black text-sm min-w-[24px]" style={{ color: ACCENT }}>{no}</span>}
                <input id={`sec-title-${s.id}`} value={s.t} onChange={(e) => setSec(s.id, { t: e.target.value })}
                  maxLength={MAX_SEC_TITLE} placeholder="항목 이름" aria-label={`${i + 1}번째 항목 이름`}
                  className={`${fld(!s.t.trim())} flex-1 min-w-0 text-[15px] font-bold`} />
                <div className="relative" data-menu>
                  <button type="button" onClick={() => setMenu(menu === s.id ? '' : s.id)} aria-label="항목 메뉴"
                    className={`w-7 h-7 rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 group-hover:opacity-100 focus:opacity-100 ${menu === s.id ? 'opacity-100' : 'opacity-0'}`}>
                    ⋮
                  </button>
                  {menu === s.id && (
                    <div className="absolute right-0 top-full mt-1 z-20 w-44 bg-white border border-slate-200 rounded-xl shadow-xl p-1 text-xs">
                      <button type="button" className={menuItem} onClick={() => { setMenu(''); const el = document.getElementById(`sec-title-${s.id}`); if (el) { el.focus(); el.select() } }}>항목 이름 바꾸기</button>
                      <button type="button" className={menuItem} onClick={() => { addSec(i); setMenu('') }} disabled={lay.secs.length >= MAX_SECS}>위에 항목 추가</button>
                      <button type="button" className={menuItem} onClick={() => { addSec(i + 1); setMenu('') }} disabled={lay.secs.length >= MAX_SECS}>아래에 항목 추가</button>
                      <button type="button" className={menuItem} onClick={() => { moveSec(s.id, -1); setMenu('') }} disabled={i === 0}>위로 옮기기</button>
                      <button type="button" className={menuItem} onClick={() => { moveSec(s.id, 1); setMenu('') }} disabled={i === lay.secs.length - 1}>아래로 옮기기</button>
                      {!builtin && (
                        <button type="button" className={menuItem} onClick={() => { dupSec(s.id); setMenu('') }} disabled={lay.secs.length >= MAX_SECS}>복제</button>
                      )}
                      <button type="button" className={`${menuItem} !text-red-600 font-bold`} onClick={() => { delSec(s.id); setMenu('') }}>삭제</button>
                    </div>
                  )}
                </div>
              </div>
              {s.id === 'sum' && sumEdit()}
              {s.id === 'row' && rowEdit()}
              {!builtin && (
                <textarea value={s.x || ''} onChange={(e) => setSec(s.id, { x: e.target.value })}
                  rows={4} maxLength={MAX_SEC_TEXT} placeholder="내용을 입력하세요"
                  aria-label={`${s.t} 내용`} className={`${fld(false)} w-full leading-relaxed`} />
              )}
            </div>
          )
        })}

        {lay.secs.length === 0 && (
          <p className="text-center text-sm text-slate-400 mb-4">항목이 모두 지워졌어요. 아래 버튼으로 새 항목을 만들 수 있어요.</p>
        )}
        <button type="button" onClick={() => addSec(lay.secs.length)} disabled={lay.secs.length >= MAX_SECS}
          className="w-full border-2 border-dashed border-[#A3B3FF] text-[#4F46E5] text-[13px] font-bold rounded-xl py-2 hover:bg-indigo-50 disabled:opacity-40">
          ＋ 항목 추가
        </button>
      </div>
    </div>
  )
}

// 정보표의 이름 칸 + 값 칸 (수정용). 이름 칸도 눌러서 고쳐요
function PairEdit({ it, span, onK, onDel, showDel, children }) {
  return (
    <>
      <th className="w-28 bg-slate-50 border border-slate-200 px-2 py-1.5 align-top">
        <input value={it.k} onChange={(e) => onK(e.target.value)} maxLength={MAX_LABEL} placeholder="이름"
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

// PDF 저장·인쇄에 쓰는 추진 일정 문서 (평소에는 화면 밖에 있어요)
export function SchedulePrint({ project: p }) {
  if (!p) return null
  return <PagedPrint blocks={scheduleBlocks(p)} />
}