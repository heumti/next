import { useEffect } from 'react'
import { parseSchedule } from '../utils'
import { MAX_TEXT, MAX_TITLE, MAX_INFO, MAX_DOC_NO, orgOf, isDate } from './DocumentSheet'
import { PagedScreen, PagedPrint, usePageCount, chunkText, MAX_PAGES } from './paged'
import {
  fld, numLabel, readLayout, payloadOf, checkLayout, useHistory, Err,
  LayoutBar, ApprovalEdit, InfoEdit, SectionList,
} from './layoutKit'

const ACCENT = '#1e3a5f'
const MAX_SUMMARY = 500   // 핵심 요약 한 칸 최대 글자 수 (서버와 같아야 해요)

// 분석 글의 네 칸 (글에서 '■ 내부 현황: …' 처럼 쓴 줄을 찾아서 나눠요)
export const SECTIONS = [
  { key: '내부 현황' },
  { key: '외부 환경' },
  { key: '벤치마킹' },
  { key: '시사점' },
]

const squash = (s) => String(s || '').replace(/\s+/g, '')

// '■ 내부 현황: 내용' 줄을 칸별로 나눠요. 네 칸 중 두 칸도 못 찾으면 null (예전 형식)
export function parseAnalysis(text) {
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

// ---------- 문서번호 ----------
// 자동 문서번호 (직접 고치지 않았을 때 써요)
export function autoAnaDocNo(p) {
  const written = p.created_at || ''
  return `PLANA-${(written || String(new Date().getFullYear())).slice(0, 4)}-${String(p.id || 0).padStart(4, '0')}-A`
}

// 지금 쓰는 현황 분석 문서번호 (직접 고친 번호가 있으면 그 번호)
export function anaDocNoOf(p) {
  return orgOf(p).ana_doc_no || autoAnaDocNo(p)
}

// ---------- 핵심 요약 ----------
const stripBullet = (s) => String(s || '').replace(/^[\s\-•·■▪]+/, '').trim()

function firstSentences(text, count, max) {
  const list = String(text || '')
    .split(/(?<=[.。!?])\s+|\n+/)
    .map(stripBullet)
    .filter(Boolean)
    .slice(0, count)
  let out = list.join(' ')
  if (out.length > max) out = out.slice(0, max) + '…'
  return out
}

// 기획서 내용으로 만든 자동 문장 (직접 고친 글이 없을 때 써요)
function autoSummary(p) {
  const weeks = parseSchedule(p.schedule).map((s) => Number(s.week) || 0).filter(Boolean)
  const maxWeek = weeks.length ? Math.max(...weeks) : 0
  return [
    { key: 'goal', label: '핵심 목표', text: firstSentences(p.overview, 2, 200) || '기획서 개요를 적으면 여기에 보여요.' },
    { key: 'effect', label: '기대 효과', text: firstSentences(p.expected_effect, 2, 220) || '기획서에 기대 효과를 적으면 여기에 보여요.' },
    {
      key: 'period', label: '추진 기간',
      text: maxWeek > 0
        ? `총 ${maxWeek}주 일정으로, 1주차부터 ${maxWeek}주차까지 단계별로 추진합니다.`
        : '추진 일정이 아직 없어요. 추진 일정 메뉴에서 확인해 주세요.',
    },
  ]
}

// 화면에 보여 줄 핵심 요약 (직접 고친 글이 있으면 그 글, 없으면 자동 문장)
export function summaryOf(p) {
  const saved = orgOf(p).summary || {}
  return autoSummary(p).map((r) => ({ ...r, text: String(saved[r.key] || '').trim() || r.text }))
}

// ---------- 문서 모양 (항목 이름·순서, 번호 모양, 결재란, 정보표, 핵심 요약 이름) ----------
// 항목 id: sum = 핵심 요약, a1~a4 = 분석 네 칸 (SECTIONS 순서), whole = 네 칸으로 나뉘지 않는 예전 형식의 분석 글
const A_IDS = ['a1', 'a2', 'a3', 'a4']
const ANA_SEC_IDS = ['sum', ...A_IDS, 'whole']

// 처음(기본) 모양. 결재란은 없어요 (＋ 결재란 추가 로 만들어요)
function anaDefaultLayout(p) {
  const structured = !!parseAnalysis(p.market_analysis)
  return {
    num: 'zero',
    appr: [],
    info: [
      { f: 'docno', k: '문서번호' }, { f: 'written', k: '작성일' },
      { f: 'dept', k: '작성부서' }, { f: 'author', k: '작성자' },
    ],
    sl: { goal: '핵심 목표', effect: '기대 효과', period: '추진 기간' },
    secs: [
      { id: 'sum', t: '핵심 요약' },
      ...(structured
        ? SECTIONS.map((s, i) => ({ id: A_IDS[i], t: s.key }))
        : [{ id: 'whole', t: '현황 및 시장 분석' }]),
    ],
  }
}

// 분석 글의 형식이 바뀐 경우(네 칸 ↔ 한 덩어리)에도 글이 문서에서 사라지지 않게 맞춰 줘요
function fixAnaSecs(L, structured) {
  const has = (id) => L.secs.some((s) => s.id === id)
  if (structured && !A_IDS.some(has) && has('whole')) {
    const i = L.secs.findIndex((s) => s.id === 'whole')
    L.secs.splice(i, 1, ...SECTIONS.map((s, k) => ({ id: A_IDS[k], t: s.key })))
  } else if (!structured && A_IDS.some(has) && !has('whole')) {
    const i = L.secs.findIndex((s) => A_IDS.includes(s.id))
    L.secs = L.secs.filter((s) => !A_IDS.includes(s.id))
    L.secs.splice(i, 0, { id: 'whole', t: '현황 및 시장 분석' })
  }
  return L
}

// 저장된 모양을 읽어요 (비어 있으면 기본 모양)
export function analysisLayoutOf(p) {
  const raw = orgOf(p).layouts && orgOf(p).layouts.ana
  const L = readLayout(raw, anaDefaultLayout(p), { secIds: ANA_SEC_IDS })
  return fixAnaSecs(L, !!parseAnalysis(p.market_analysis))
}

// 서버로 보낼 모양 (기본 모양과 같으면 빈 {})
export const layoutPayload = (d, p) => payloadOf(d.layout, anaDefaultLayout(p))

// 보이지 않는 항목 id (분석 글의 형식에 맞지 않는 것)
const hiddenIds = (structured) => (structured ? ['whole'] : [...A_IDS])

// ---------- 수정 ----------
// 수정을 시작할 때 쓰는 초안
export function makeAnalysisDraft(p) {
  const org = orgOf(p)
  const summary = {}
  summaryOf(p).forEach((r) => { summary[r.key] = r.text })
  const parts = parseAnalysis(p.market_analysis)
  const base = {
    title: p.idea || '', doc_no: anaDocNoOf(p), written: p.created_at || '',
    dept: org.dept, author: org.author, summary,
    layout: analysisLayoutOf(p),
  }
  if (parts) {
    const o = {}
    SECTIONS.forEach((s) => { o[s.key] = parts[s.key] || '' })
    return { ...base, structured: true, parts: o, whole: '' }
  }
  return { ...base, structured: false, parts: {}, whole: String(p.market_analysis || '') }
}

// 초안을 저장용 글(■ 줄 형식)로 합쳐요. 빈 칸은 빼요
export function buildAnalysis(d) {
  if (!d.structured) return d.whole.trim()
  return SECTIONS
    .filter((s) => (d.parts[s.key] || '').trim())
    .map((s) => `■ ${s.key}: ${d.parts[s.key].trim().replace(/\s*\n\s*/g, ' ')}`)
    .join('\n')
}

// 서버로 보낼 핵심 요약. 자동 문장과 같으면 비워서 보내요 (기획서가 바뀌면 같이 따라가게)
export function summaryPayload(p, d) {
  const out = {}
  autoSummary(p).forEach((r) => {
    const v = (d.summary[r.key] || '').trim()
    out[r.key] = v === r.text ? '' : v
  })
  return out
}

// 저장 전 검사 (문제 있는 칸 → 안내 글)
export function validateAnalysis(d) {
  const errs = {}
  const title = (d.title || '').trim()
  if (!title) errs.title = '제목을 적어 주세요.'
  else if (title.length > MAX_TITLE) errs.title = `제목은 ${MAX_TITLE}자까지 적을 수 있어요. (지금 ${title.length}자)`
  if ((d.doc_no || '').trim().length > MAX_DOC_NO) errs.doc_no = `문서번호는 ${MAX_DOC_NO}자 이내로 써 주세요.`
  if (d.written && !isDate(d.written)) errs.written = '작성일을 날짜로 골라 주세요.'
  if ((d.dept || '').trim().length > MAX_INFO) errs.dept = `작성부서는 ${MAX_INFO}자 이내로 써 주세요.`
  if ((d.author || '').trim().length > MAX_INFO) errs.author = `작성자는 ${MAX_INFO}자 이내로 써 주세요.`
  for (const [k, label] of [['goal', '핵심 목표'], ['effect', '기대 효과'], ['period', '추진 기간']]) {
    const n = (d.summary[k] || '').trim().length
    if (n > MAX_SUMMARY) errs[k] = `${label}은 ${MAX_SUMMARY}자 이내로 써 주세요. (지금 ${n}자)`
  }
  const text = buildAnalysis(d)
  if (!text) errs.all = '분석 내용을 한 칸 이상 적어 주세요.'
  else if (text.length > MAX_TEXT) errs.all = `분석 글은 ${MAX_TEXT}자까지 적을 수 있어요. (지금 ${text.length}자)`
  const lay = checkLayout(d.layout)
  if (lay) errs.layout = lay
  return errs
}

// 결재란 표 (보기·PDF 용)
function PrintApproval({ names }) {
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
export function analysisBlocks(p) {
  const org = orgOf(p)
  const lay = analysisLayoutOf(p)
  const parts = parseAnalysis(p.market_analysis)
  const docNo = anaDocNoOf(p)
  const cell = { border: '1px solid #cbd5e1', padding: '6px 10px', fontSize: 13, lineHeight: 1.7 }
  const th = { ...cell, background: '#f1f5f9', fontWeight: 700, width: 90, textAlign: 'left', verticalAlign: 'top' }

  // 정보표 한 칸의 값
  const infoVal = (it) => {
    if (it.f === 'docno') return docNo
    if (it.f === 'written') return p.created_at || '-'
    if (it.f === 'dept') return org.dept || '-'
    if (it.f === 'author') return org.author || '-'
    return it.v || '-'
  }
  const infoPairs = []
  for (let i = 0; i < lay.info.length; i += 2) infoPairs.push(lay.info.slice(i, i + 2))

  const blocks = []

  // 맨 위: 회사명 + 제목 + 결재란 + 문서 정보
  blocks.push({
    key: 'head',
    group: 'head',
    sig: [p.idea, org.company, docNo, p.created_at, org.dept, org.author, JSON.stringify([lay.appr, lay.info])].join('|'),
    node: (
      <div>
        {lay.appr.length > 0 && (
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 14 }}>
            <PrintApproval names={lay.appr} />
          </div>
        )}
        <div style={{ textAlign: 'center', marginBottom: 22 }}>
          {org.company && <div style={{ fontSize: 14, fontWeight: 700, color: '#64748b', marginBottom: 4 }}>{org.company}</div>}
          <div style={{ fontSize: 24, fontWeight: 900, lineHeight: 1.3 }}>{p.idea}</div>
        </div>
        {infoPairs.length > 0 && (
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <tbody>
              {infoPairs.map((pair, ri) => (
                <tr key={ri}>
                  {pair.map((it) => (
                    <PairView key={it.f} th={th} td={cell} k={it.k} v={infoVal(it)} span={pair.length === 1 ? 3 : 1} />
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    ),
  })

  // 번호 + 제목 줄 (첫 블록에만 나와요. 번호 모양이 '없음'이면 번호는 빠져요)
  const head = (no, title) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, borderBottom: `2px solid ${ACCENT}`, paddingBottom: 4, marginBottom: 10 }}>
      {no && <span style={{ fontWeight: 900, fontSize: 14, color: ACCENT }}>{no}</span>}
      <b style={{ fontSize: 15 }}>{title}</b>
    </div>
  )

  const addSection = (no, title, items, prefix) => {
    const list = items.length ? items : [{ sig: '', node: <div style={{ height: 8 }} /> }]
    list.forEach((it, i) => {
      const first = i === 0
      const sig = first ? `${it.sig}|${no}|${title}` : it.sig
      const wrap = (inner, lead) => (
        <div style={{ paddingTop: first && lead ? 24 : 0 }}>
          {first && lead && head(no, title)}
          {inner}
        </div>
      )
      if (it.text !== undefined) {
        blocks.push({
          key: `${prefix}-${i}`, group: prefix, sig,
          text: it.text, lh: it.lh, pad: it.pad, lead: first,
          render: (t, lead) => wrap(it.para(t), lead),
        })
      } else {
        blocks.push({
          key: `${prefix}-${i}`, group: prefix, sig,
          keep: first ? Math.min(2, list.length - 1) : 0,   // 제목 아래에 줄이 3개는 같이 있어야 해요
          node: wrap(it.node, true),
        })
      }
    })
  }

  // 글 한 문단 (줄 단위로 장을 나눌 수 있어요)
  const textItem = (t) => ({
    sig: t, text: t, lh: 13 * 1.8, pad: 4,
    para: (x) => (
      <p data-split="1" style={{ fontSize: 13, lineHeight: 1.8, color: '#334155', whiteSpace: 'pre-line', margin: 0, paddingBottom: 4 }}>{x}</p>
    ),
  })

  const hidden = hiddenIds(!!parts)
  const shown = lay.secs.filter((s) => !hidden.includes(s.id))
  shown.forEach((s, k) => {
    const no = numLabel(lay.num, k)
    if (s.id === 'sum') {
      // 핵심 요약 (한 줄씩 블록)
      addSection(no, s.t, summaryOf(p).map((r, i) => ({
        sig: lay.sl[r.key] + r.text,
        node: (
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <tbody>
              <tr>
                <th style={{ ...th, ...(i ? { borderTop: 'none' } : {}) }}>{lay.sl[r.key]}</th>
                <td style={{ ...cell, ...(i ? { borderTop: 'none' } : {}) }}>{r.text}</td>
              </tr>
            </tbody>
          </table>
        ),
      })), s.id)
    } else if (A_IDS.includes(s.id)) {
      addSection(no, s.t, chunkText((parts && parts[SECTIONS[A_IDS.indexOf(s.id)].key]) || '').map(textItem), s.id)
    } else if (s.id === 'whole') {
      addSection(no, s.t, chunkText(String(p.market_analysis || '')).map(textItem), s.id)
    } else {
      addSection(no, s.t, chunkText(s.x || '').map(textItem), s.id)   // 직접 만든 항목
    }
  })

  return blocks
}

// 정보표의 이름 칸 + 값 칸 (보기용)
function PairView({ th, td, k, v, span }) {
  return (
    <>
      <th style={th}>{k}</th>
      <td style={td} colSpan={span}>{v}</td>
    </>
  )
}

// 수정 중인 초안을 기획서 모양으로 바꿔요 (장 수를 미리 세기 위해서예요)
function draftAnalysisProject(p, d) {
  return {
    ...p,
    idea: d.title,
    created_at: d.written || p.created_at,
    market_analysis: buildAnalysis(d),
    org: {
      ...orgOf(p),
      dept: d.dept, author: d.author,
      ana_doc_no: (d.doc_no || '').trim(),
      summary: { ...d.summary },
      layouts: { ...(orgOf(p).layouts || {}), ana: d.layout },
    },
  }
}

// 현황 분석 한 장. 보기 상태에서는 A4 한 장씩 넘겨 보고, 수정 상태에서는 문서 그대로 눌러서 고쳐요
//  onPageCount: 수정 중 지금 몇 장인지 알려 줄 함수 (5장을 넘으면 저장을 막을 때 써요)
export default function AnalysisSheet(props) {
  const { project: p, editing, draft } = props
  if (!editing || !draft || !draft.layout) {
    return <PagedScreen blocks={analysisBlocks(p)} resetKey={p.id} />
  }
  return <AnalysisEditor {...props} />
}

function AnalysisEditor({ project: p, draft, setDraft, errors = {}, onPageCount }) {
  const [count, measureEl] = usePageCount(analysisBlocks(draftAnalysisProject(p, draft)))
  useEffect(() => { if (onPageCount) onPageCount(count) }, [count])   // eslint-disable-line react-hooks/exhaustive-deps

  const hist = useHistory(draft, setDraft)
  const lay = draft.layout
  const org = orgOf(p)
  const summary = summaryOf(p)

  const set = (k, v) => setDraft((d) => ({ ...d, [k]: v }))
  const setLay = (fn) => setDraft((d) => ({ ...d, layout: fn(d.layout) }))
  const over = count > MAX_PAGES

  // ✨ AI에게 물어보기: AI Tutor 에게 현황 분석 내용을 물어봐요 (서랍은 Planner 가 열어 줘요)
  const askAi = () => window.dispatchEvent(new CustomEvent('plana:ask-ai', {
    detail: { key: 'free', question: '현황 분석에 어떤 내용을 더 쓰면 좋을까?' },
  }))
  const ta = (bad) => `${fld(bad)} w-full text-[13px] leading-7 py-2 resize-y`

  // 정보표 기본 칸의 값 입력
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
    return (
      <>
        <input value={draft[it.f]} onChange={(e) => set(it.f, e.target.value)}
          maxLength={MAX_INFO + 10} placeholder="직접 입력" aria-label={it.k}
          className={`${fld(errors[it.f])} w-full`} />
        <Err text={errors[it.f]} />
      </>
    )
  }

  // 기본 항목의 내용
  const renderBody = (s) => {
    if (s.id === 'sum') {
      return (
        <div>
          <table className="w-full text-[13px] border-collapse">
            <tbody>
              {summary.map((r) => (
                <tr key={r.key}>
                  <th className="w-32 align-top bg-slate-50 border border-slate-200 px-2 py-2">
                    <input value={lay.sl[r.key]} maxLength={20} aria-label={`${r.label} 이름`}
                      onChange={(e) => setLay((L) => ({ ...L, sl: { ...L.sl, [r.key]: e.target.value } }))}
                      className={`${fld(!lay.sl[r.key].trim())} w-full font-bold`} />
                  </th>
                  <td className="border border-slate-200 px-2 py-2 leading-7 text-slate-700">
                    <textarea rows={3} value={draft.summary[r.key] || ''}
                      onChange={(e) => setDraft((d) => ({ ...d, summary: { ...d.summary, [r.key]: e.target.value } }))}
                      className={ta(errors[r.key])} />
                    <Err text={errors[r.key]} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-xs text-slate-400 mt-2">칸을 비우고 저장하면 기획서 내용으로 만든 자동 문장으로 돌아가요.</p>
        </div>
      )
    }
    if (s.id === 'whole') {
      return <textarea rows={10} className={ta(false)} value={draft.whole} onChange={(e) => set('whole', e.target.value)} />
    }
    const key = SECTIONS[A_IDS.indexOf(s.id)].key
    return (
      <textarea rows={4} className={ta(false)} value={draft.parts[key] || ''}
        onChange={(e) => setDraft((d) => ({ ...d, parts: { ...d.parts, [key]: e.target.value } }))} />
    )
  }

  return (
    <div>
      {measureEl}

      <LayoutBar hist={hist} num={lay.num} onNum={(n) => setLay((L) => ({ ...L, num: n }))} count={count} max={MAX_PAGES} />
      {(over || errors.total) && (
        <div className="max-w-[860px] mx-auto mb-2"><Err text={errors.total || `${MAX_PAGES}장을 넘었어요. 글을 줄여야 저장할 수 있어요.`} /></div>
      )}
      {errors.layout && <div className="max-w-[860px] mx-auto mb-2"><Err text={errors.layout} /></div>}

      <div className="relative bg-white rounded-[20px] border border-[#e5e1d8] shadow-sm pl-10 pr-6 sm:pl-14 sm:pr-12 py-10 max-w-[860px] mx-auto">
        {/* 맨 위: 결재란 + 회사명 + 제목 */}
        <div className="mb-6">
          <div className="flex justify-end mb-3">
            <ApprovalEdit names={lay.appr} defaults={org.approvers}
              onChange={(names) => setLay((L) => ({ ...L, appr: names }))} />
          </div>
          {org.company && <div className="text-center text-sm font-bold text-slate-500 mb-1">{org.company}</div>}
          <input value={draft.title} onChange={(e) => set('title', e.target.value)}
            maxLength={MAX_TITLE} placeholder="제목을 입력하세요" aria-label="제목"
            className={`${fld(errors.title)} w-full text-center text-[22px] font-black py-1.5`} />
          <Err text={errors.title} />
        </div>

        {/* 정보표 */}
        <div className="mb-7">
          <InfoEdit items={lay.info} renderValue={infoField}
            onChange={(items) => setLay((L) => ({ ...L, info: items }))} />
        </div>

        {/* 항목들 */}
        <SectionList lay={lay} setLay={setLay} builtinIds={ANA_SEC_IDS}
          hidden={hiddenIds(draft.structured)} renderBody={renderBody} />
        {errors.all && <p className="text-[12.5px] text-red-600 font-bold mt-3">{errors.all}</p>}
        {buildAnalysis(draft).length < 60 && (
          <button type="button" onClick={askAi}
            className="mt-3 text-[11px] font-bold text-indigo-600 hover:text-indigo-800 hover:underline">
            ✨ AI에게 물어보기 <span className="font-normal text-slate-400">· 현황 분석이 아직 짧아요</span>
          </button>
        )}
      </div>
    </div>
  )
}

// PDF 저장·인쇄에 쓰는 현황 분석 문서 (평소에는 화면 밖에 있어요)
export function AnalysisPrint({ project: p }) {
  if (!p) return null
  return <PagedPrint blocks={analysisBlocks(p)} />
}