import apiClient from '../../api/client'
import { errText } from './utils'
import { FIELDS, makeDraft } from './components/DocumentSheet'
import { makeAnalysisDraft } from './components/AnalysisSheet'
import { makeScheduleDraft } from './components/ScheduleSheet'

// 서버와 같은 한도 (routers/projects.py 의 MAX_POLISH_* 와 맞춰요)
const MAX_ITEMS = 60
const MAX_TOTAL = 12000

// 다듬는 방법 (서버의 spelling / spacing / style 과 같은 이름)
export const METHODS = [
  { id: 'spelling', label: '맞춤법' },
  { id: 'spacing', label: '띄어쓰기' },
  { id: 'style', label: '문장 다듬기' },
]

// 다듬을 수 있는 문서 세 가지
export const DOC_TYPES = [
  { id: 'plan', label: '기획 노트', sub: '본문 4칸', menu: '기획서 생성' },
  { id: 'analysis', label: '현황 분석', sub: '요약·분석', menu: '시장 분석' },
  { id: 'schedule', label: '추진 일정', sub: '줄별 내용', menu: '일정 관리' },
]

const PARTS = ['내부 현황', '외부 환경', '벤치마킹', '시사점']
const SUMMARY_KEYS = [['goal', '핵심 목표'], ['effect', '기대 효과'], ['period', '추진 기간']]

// 기획서 한 개로 그 문서의 초안을 만들어요 (화면에서 수정을 시작할 때와 같은 모양)
export function buildDraft(kind, p) {
  if (kind === 'analysis') return makeAnalysisDraft(p)
  if (kind === 'schedule') return makeScheduleDraft(p)
  return makeDraft(p)
}

// 초안에서 "다듬을 칸 목록"을 만들어요.
// 한 항목(entry) 안에 글(items)이 하나 이상 있어요. 빈 글은 빼요.
export function buildEntries(kind, draft) {
  const out = []
  const add = (id, title, items) => {
    const list = items.filter((it) => (it.text || '').trim())
    if (list.length) out.push({ id, title, items: list })
  }

  if (kind === 'plan') {
    for (const f of FIELDS) {
      add(f.key, `${f.no}. ${f.title}`, [{ key: f.key, label: f.title, text: draft[f.key] || '' }])
    }
  } else if (kind === 'analysis') {
    const s = draft.summary || {}
    add('summary', '핵심 요약 (목표·효과·기간)',
      SUMMARY_KEYS.map(([k, label]) => ({ key: `summary.${k}`, label, text: s[k] || '' })))
    if (draft.structured) {
      for (const name of PARTS) {
        if (draft.parts && name in draft.parts) {
          add(`part.${name}`, name, [{ key: `part.${name}`, label: name, text: draft.parts[name] || '' }])
        }
      }
    } else {
      add('whole', '현황 분석 본문', [{ key: 'whole', label: '현황 분석 본문', text: draft.whole || '' }])
    }
    // 번호는 화면에 보이는 순서대로 붙여요
    out.forEach((e, i) => { e.title = `${i + 1}. ${e.title}` })
  } else {
    const rows = draft.rows || []
    add('rows', `추진 일정 내용 (${rows.length}줄)`,
      rows.map((r, i) => ({ key: `row.${i}`, label: `${r.week || i + 1}`, text: r.task || '' })))
  }
  return out
}

// 고른 항목들의 글만 모아서 서버로 보낼 목록을 만들어요
export function pickItems(entries, selectedIds) {
  const set = new Set(selectedIds)
  return entries.filter((e) => set.has(e.id)).flatMap((e) => e.items)
}

// 서버 한도(60칸, 12,000자)를 넘지 않게 나눠서 순서대로 보내고, 결과를 합쳐요
export async function runPolish(methods, items) {
  const batches = []
  let cur = [], size = 0
  for (const it of items) {
    if (cur.length && (cur.length >= MAX_ITEMS || size + it.text.length > MAX_TOTAL)) {
      batches.push(cur); cur = []; size = 0
    }
    cur.push(it); size += it.text.length
  }
  if (cur.length) batches.push(cur)

  const merged = {}
  for (const b of batches) {
    try {
      const res = await apiClient.post('/api/plana/projects/polish', {
        methods, items: b.map((it) => ({ key: it.key, text: it.text })),
      })
      for (const r of res.data.results || []) merged[r.key] = r.text
    } catch (e) {
      throw new Error(errText(e) || 'AI 다듬기에 실패했어요. 잠시 뒤 다시 시도해 주세요.')
    }
  }
  return merged   // { 칸이름: 다듬은 글 }
}

// 글을 단어 단위로 비교해서 바뀐 곳을 표시해요.
// 돌려주는 값: { before: [{t, hit}], after: [{t, hit}] }  (hit 가 true 면 바뀐 부분)
export function diffWords(a, b) {
  const tok = (s) => s.match(/\s+|\S+/g) || []
  const x = tok(a), y = tok(b)
  if (x.length * y.length > 4_000_000) {                     // 너무 길면 통째로 바뀐 것으로 표시
    return { before: [{ t: a, hit: true }], after: [{ t: b, hit: true }] }
  }
  // 가장 긴 공통 부분 찾기
  const n = x.length, m = y.length
  const L = Array.from({ length: n + 1 }, () => new Int32Array(m + 1))
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      L[i][j] = x[i] === y[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1])
    }
  }
  const before = [], after = []
  const push = (arr, t, hit) => {
    const last = arr[arr.length - 1]
    if (last && last.hit === hit) last.t += t
    else arr.push({ t, hit })
  }
  let i = 0, j = 0
  while (i < n && j < m) {
    if (x[i] === y[j]) { push(before, x[i], false); push(after, y[j], false); i++; j++ }
    else if (L[i + 1][j] >= L[i][j + 1]) { push(before, x[i], true); i++ }
    else { push(after, y[j], true); j++ }
  }
  while (i < n) { push(before, x[i++], true) }
  while (j < m) { push(after, y[j++], true) }
  return { before, after }
}

// 받아들인 글을 초안에 넣어서 새 초안을 돌려줘요 (원래 초안은 건드리지 않아요)
// changes: { 칸이름: 다듬은 글 }
export function applyToDraft(kind, draft, changes) {
  const d = JSON.parse(JSON.stringify(draft))
  for (const [key, text] of Object.entries(changes)) {
    if (kind === 'plan') {
      d[key] = text
    } else if (kind === 'analysis') {
      if (key.startsWith('summary.')) d.summary = { ...(d.summary || {}), [key.slice(8)]: text }
      else if (key.startsWith('part.')) d.parts = { ...(d.parts || {}), [key.slice(5)]: text }
      else if (key === 'whole') d.whole = text
    } else if (key.startsWith('row.')) {
      const idx = Number(key.slice(4))
      if (d.rows && d.rows[idx]) d.rows[idx] = { ...d.rows[idx], task: text }
    }
  }
  return d
}

// 기획서 검색: 제목에 검색어가 들어 있는 것만 (대소문자 구분 없이)
export function searchProjects(list, q) {
  const k = (q || '').trim().toLowerCase()
  if (!k) return list
  return list.filter((p) => (p.idea || '').toLowerCase().includes(k))
}

// 제목에서 검색어와 맞는 곳을 표시해요: [{t, hit}]
export function markMatch(title, q) {
  const k = (q || '').trim()
  if (!k) return [{ t: title, hit: false }]
  const i = title.toLowerCase().indexOf(k.toLowerCase())
  if (i < 0) return [{ t: title, hit: false }]
  return [
    { t: title.slice(0, i), hit: false },
    { t: title.slice(i, i + k.length), hit: true },
    { t: title.slice(i + k.length), hit: false },
  ].filter((s) => s.t)
}