import { useEffect } from 'react'
import { parseSchedule, parseTeam } from '../utils'
import { PagedScreen, usePageCount, chunkText, MAX_PAGES } from './paged'
import {
  ACCENT as KIT_ACCENT, fld, numLabel, readLayout, payloadOf, checkLayout, useHistory, Err,
  LayoutBar, ApprovalEdit, InfoEdit, SectionList,
} from './layoutKit'

// 포인트 색 (PDF 와 같은 진한 남색)
const ACCENT = KIT_ACCENT

export const MAX_TEXT = 5000        // 본문 한 칸 최대 글자 수 (서버와 같아야 해요)
export const MAX_APPROVERS = 6      // 결재란 최대 칸 수
export const MAX_TITLE = 40         // 제목 최대 글자 수 (서버와 같아야 해요)
export const MAX_INFO = 50          // 회사명·작성부서·작성자 최대 글자 수
export const MAX_DOC_NO = 30        // 문서번호 최대 글자 수 (서버와 같아야 해요)

// 본문 네 칸
export const FIELDS = [
  { key: 'overview', no: 1, title: '프로젝트 개요' },
  { key: 'market_analysis', no: 2, title: '현황 및 시장 분석' },
  { key: 'schedule', no: 3, title: '추진 일정' },
  { key: 'expected_effect', no: 4, title: '기대 효과' },
]

const DEFAULT_ORG = { company: '', dept: '', author: '', approvers: ['담당', '팀장', '본부장', '임원'] }

// 기획서에서 문서 정보를 꺼내요 (없는 예전 기획서는 기본값)
export function orgOf(p) {
  const org = { ...DEFAULT_ORG, ...(p?.org || {}) }
  if (!Array.isArray(org.approvers) || org.approvers.length === 0) org.approvers = [...DEFAULT_ORG.approvers]
  return org
}

// 자동 문서번호 (직접 고치지 않았을 때 써요)
export function autoDocNo(p) {
  const written = p.created_at || ''
  return `PLANA-${(written || String(new Date().getFullYear())).slice(0, 4)}-${String(p.id || 0).padStart(4, '0')}`
}

// 지금 쓰는 문서번호 (직접 고친 번호가 있으면 그 번호)
export function docNoOf(p) {
  return orgOf(p).doc_no || autoDocNo(p)
}

// 날짜 칸 검사용 (YYYY-MM-DD)
export const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s)

// ---------- 문서 모양 (항목 이름·순서, 번호 모양, 결재란, 정보표) ----------
const PLAN_SEC_IDS = ['overview', 'market_analysis', 'schedule', 'expected_effect', 'team']

// 처음(기본) 모양. 결재란은 지금 저장된 결재란 직책을 그대로 써요
function planDefaultLayout(p) {
  return {
    num: 'zero',
    appr: [...orgOf(p).approvers],
    info: [
      { f: 'docno', k: '문서번호' }, { f: 'written', k: '작성일' },
      { f: 'dept', k: '작성부서' }, { f: 'author', k: '작성자' },
    ],
    secs: [...FIELDS.map((f) => ({ id: f.key, t: f.title })), { id: 'team', t: '담당자' }],
  }
}

// 저장된 모양을 읽어요 (비어 있으면 기본 모양)
export function planLayoutOf(p) {
  const raw = orgOf(p).layouts && orgOf(p).layouts.plan
  return readLayout(raw, planDefaultLayout(p), { secIds: PLAN_SEC_IDS })
}

// 서버로 보낼 모양 (기본 모양과 같으면 빈 {})
export const layoutPayload = (d, p) => payloadOf(d.layout, planDefaultLayout(p))

// 서버로 보낼 결재란 직책들 (결재란을 지웠어도 서버에는 기존 직책을 남겨 둬요)
export function planApprovers(d) {
  const a = ((d.layout && d.layout.appr) || []).map((x) => x.trim()).filter(Boolean)
  return a.length ? a : (d.approvers || []).filter((x) => x && x.trim())
}

// 수정을 시작할 때 쓰는 초안 (문서 전체를 한 덩어리로 들고 있어요)
export function makeDraft(p) {
  const org = orgOf(p)
  return {
    title: p.idea || '',
    doc_no: docNoOf(p), written: p.created_at || '',
    company: org.company, dept: org.dept, author: org.author, approvers: [...org.approvers],
    overview: p.overview || '', market_analysis: p.market_analysis || '',
    schedule: p.schedule || '', expected_effect: p.expected_effect || '',
    layout: planLayoutOf(p),
  }
}

// 서버로 보낼 문서번호. 자동 번호와 같으면 비워서 보내요 (작성일을 바꾸면 자동 번호도 따라가게)
export function docNoPayload(value, auto) {
  const v = (value || '').trim()
  return v === auto ? '' : v
}

// 저장하기 전에 확인해요. 문제가 있으면 { 칸이름: '안내 글' } 을 돌려줘요
export function validateDraft(d) {
  const errs = {}
  const title = (d.title || '').trim()
  if (!title) errs.title = '제목을 적어 주세요.'
  else if (title.length > MAX_TITLE) errs.title = `제목은 ${MAX_TITLE}자까지 적을 수 있어요. (지금 ${title.length}자)`
  if ((d.doc_no || '').trim().length > MAX_DOC_NO) errs.doc_no = `문서번호는 ${MAX_DOC_NO}자 이내로 써 주세요.`
  if (d.written && !isDate(d.written)) errs.written = '작성일을 날짜로 골라 주세요.'
  const shown = (d.layout ? d.layout.secs : FIELDS.map((f) => ({ id: f.key }))).map((s) => s.id)
  for (const f of FIELDS) {
    if (!shown.includes(f.key)) continue          // 지운 항목은 검사하지 않아요 (내용은 그대로 남아 있어요)
    const v = (d[f.key] || '').trim()
    if (!v) errs[f.key] = '내용이 비어 있어요. 글을 입력해 주세요.'
    else if (v.length > MAX_TEXT) errs[f.key] = `글이 너무 길어요. ${MAX_TEXT}자 이내로 써 주세요. (지금 ${v.length}자)`
  }
  for (const [k, label] of [['company', '회사명'], ['dept', '작성부서'], ['author', '작성자']]) {
    if ((d[k] || '').trim().length > MAX_INFO) errs[k] = `${label}은 ${MAX_INFO}자 이내로 써 주세요.`
  }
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
export function planBlocks(p) {
  const org = orgOf(p)
  const lay = planLayoutOf(p)
  const docNo = docNoOf(p)
  const written = p.created_at || ''
  const schedule = parseSchedule(p.schedule)
  const team = parseTeam(p.team)

  const th = { background: '#f3f4f6', textAlign: 'left', padding: '8px 12px', border: '1px solid #d1d5db', fontSize: 12, fontWeight: 700, width: 92 }
  const td = { padding: '8px 12px', border: '1px solid #d1d5db', fontSize: 12.5, height: 38 }

  const blocks = []

  // 정보표 한 칸의 값
  const infoVal = (it) => {
    if (it.f === 'docno') return docNo
    if (it.f === 'written') return written || '-'
    if (it.f === 'dept') return org.dept
    if (it.f === 'author') return org.author
    return it.v || ''
  }
  const infoRows = []
  for (let i = 0; i < lay.info.length; i += 2) infoRows.push(lay.info.slice(i, i + 2))

  // 맨 위: 회사명 + 제목 + 결재란 + 문서 정보
  blocks.push({
    key: 'head',
    group: 'head',
    sig: [p.idea, org.company, docNo, written, org.dept, org.author, JSON.stringify([lay.appr, lay.info])].join('|'),
    node: (
      <div style={{ borderTop: `3px solid ${ACCENT}`, paddingTop: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 24 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            {org.company && (
              <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: 0.5, color: ACCENT }}>{org.company}</div>
            )}
            <div style={{ fontSize: 26, fontWeight: 900, lineHeight: 1.25, marginTop: 8 }}>{p.idea}</div>
          </div>
          {lay.appr.length > 0 && <PrintApproval names={lay.appr} />}
        </div>
        {infoRows.length > 0 && (
          <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 20 }}>
            <tbody>
              {infoRows.map((pair, ri) => (
                <tr key={ri}>
                  {pair.map((it) => (
                    <PairView key={it.f} th={th} td={td} k={it.k} v={infoVal(it)} span={pair.length === 1 ? 3 : 1} />
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    ),
  })

  // 번호가 붙은 한 섹션 (첫 블록에만 번호와 제목이 나와요)
  const addSection = (no, title, items, prefix) => {
    const list = items.length ? items : [{ sig: '', node: <div style={{ height: 8 }} /> }]
    list.forEach((it, i) => {
      const first = i === 0
      const sig = first ? `${it.sig}|${no}|${title}` : it.sig
      const wrap = (inner, lead) => {
        const show = first && lead
        return (
          <div style={{ display: 'flex', gap: 20, paddingTop: show ? 26 : 0 }}>
            {lay.num !== 'none' && (
              <div style={{ width: 48, flexShrink: 0, fontSize: 30, lineHeight: 1, fontWeight: 300, color: ACCENT, opacity: 0.55 }}>
                {show ? no : ''}
              </div>
            )}
            <div style={{ flex: 1, minWidth: 0 }}>
              {show && <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 8 }}>{title}</div>}
              {inner}
            </div>
          </div>
        )
      }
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
      <p data-split="1" style={{ fontSize: 13, lineHeight: 1.8, color: '#1f2937', whiteSpace: 'pre-line', margin: 0, paddingBottom: 4 }}>{x}</p>
    ),
  })

  // 담당자가 없으면 담당자 항목은 나오지 않고 번호도 세지 않아요
  const shownSecs = lay.secs.filter((s) => s.id !== 'team' || team.length > 0)
  shownSecs.forEach((s, k) => {
    const no = numLabel(lay.num, k)
    if (s.id === 'schedule') {
      addSection(no, s.t, schedule.map((r) => ({
        sig: `${r.week}${r.task}`,
        node: (
          <div style={{ display: 'flex', borderBottom: '1px solid #e5e7eb', padding: '8px 0', fontSize: 12.5, lineHeight: 1.6 }}>
            <div style={{ width: 72, flexShrink: 0, fontWeight: 700, color: ACCENT }}>{r.week ? `${r.week}주차` : '-'}</div>
            <div style={{ flex: 1, minWidth: 0 }}>{r.task}</div>
          </div>
        ),
      })), s.id)
    } else if (s.id === 'team') {
      addSection(no, s.t, team.map((m) => ({
        sig: `${m.role}${m.name}`,
        node: (
          <div style={{ display: 'flex', borderBottom: '1px solid #e5e7eb', padding: '8px 0', fontSize: 12.5 }}>
            <div style={{ width: 140, flexShrink: 0, color: '#6b7280' }}>{m.role}</div>
            <div style={{ flex: 1, fontWeight: 700 }}>{m.name}</div>
          </div>
        ),
      })), s.id)
    } else if (FIELDS.some((f) => f.key === s.id)) {
      addSection(no, s.t, chunkText(p[s.id]).map(textItem), s.id)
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
function draftProject(p, d) {
  return {
    ...p,
    idea: d.title,
    created_at: d.written || p.created_at,
    overview: d.overview, market_analysis: d.market_analysis,
    schedule: d.schedule, expected_effect: d.expected_effect,
    org: {
      ...orgOf(p),
      company: d.company, dept: d.dept, author: d.author,
      approvers: planApprovers(d),
      doc_no: (d.doc_no || '').trim(),
      layouts: { ...(orgOf(p).layouts || {}), plan: d.layout },
    },
  }
}

// 내용이 비었거나 약한 항목 옆에 "✨ AI에게 물어보기" 를 보여 줘요 (고치는 동안 글이 채워지면 저절로 사라져요)
//  key: AI Tutor 가 이어서 불러 줄 도우미 (dir 방향 후보 / step 단계 나누기 / free 자유 질문)
function askHint(id, text) {
  const t = (text || '').trim()
  if (id === 'overview' && t.length < 100) return { key: 'dir', why: t ? '개요가 아직 짧아요' : '비어 있어요' }
  if (id === 'expected_effect' && !/\d/.test(t)) return { key: 'dir', why: t ? '숫자 기준이 없어요' : '비어 있어요' }
  if (id === 'schedule' && t.split('\n').filter((l) => l.trim()).length < 4) return { key: 'step', why: '일정이 아직 짧아요' }
  if (id === 'market_analysis' && t.length < 60) {
    return { key: 'free', question: '현황 분석에 어떤 내용을 더 쓰면 좋을까?', why: t ? '현황 분석이 아직 짧아요' : '비어 있어요' }
  }
  return null
}

// AI Tutor 에게 부탁을 전해요 (Planner 가 서랍을 열고, 서랍이 알맞은 도우미를 불러 줘요)
const askAi = (h) => window.dispatchEvent(new CustomEvent('plana:ask-ai', { detail: { key: h.key, question: h.question || '' } }))

// 문서 한 장. 보기 상태에서는 A4 한 장씩 넘겨 보고, 수정 상태에서는 문서 그대로 눌러서 고쳐요
//  onPageCount: 수정 중 지금 몇 장인지 알려 줄 함수 (5장을 넘으면 저장을 막을 때 써요)
export default function DocumentSheet(props) {
  const { project: p, editing, draft } = props
  if (!editing || !draft || !draft.layout) {
    return <PagedScreen blocks={planBlocks(p)} resetKey={p.id} />
  }
  return <PlanEditor {...props} />
}

function PlanEditor({ project: p, draft, setDraft, errors = {}, onPageCount }) {
  const [count, measureEl] = usePageCount(planBlocks(draftProject(p, draft)))
  useEffect(() => { if (onPageCount) onPageCount(count) }, [count])   // eslint-disable-line react-hooks/exhaustive-deps

  const hist = useHistory(draft, setDraft)
  const lay = draft.layout
  const team = parseTeam(p.team)

  const set = (k, v) => setDraft((d) => ({ ...d, [k]: v }))
  const setLay = (fn) => setDraft((d) => ({ ...d, layout: fn(d.layout) }))
  const over = count > MAX_PAGES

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

  // 기본 항목의 내용 (본문 글 상자 / 담당자 목록)
  const renderBody = (s) => {
    if (s.id === 'team') {
      return (
        <div>
          <table className="w-full border-collapse text-[12.5px]">
            <tbody>
              {team.map((m, i) => (
                <tr key={i}>
                  <td className="border-b border-gray-200 w-[140px] py-2 text-gray-500">{m.role}</td>
                  <td className="border-b border-gray-200 py-2 font-bold">{m.name}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-[11px] text-slate-400 mt-1">담당자는 “담당자” 메뉴나 AI Tutor 에서 고쳐요.</p>
        </div>
      )
    }
    const hint = askHint(s.id, draft[s.id])
    return (
      <>
        <textarea value={draft[s.id]} onChange={(e) => set(s.id, e.target.value)}
          rows={Math.max(4, draft[s.id].split('\n').length + 1)}
          className={`${fld(errors[s.id])} w-full text-[13px] leading-7 py-2 resize-y`} />
        {s.id === 'schedule' && (
          <p className="text-[11px] text-slate-400 mt-1">한 줄에 한 주씩, “1주차: 내용” 형식으로 써 주세요.</p>
        )}
        {hint && (
          <button type="button" onClick={() => askAi(hint)}
            className="mt-1 text-[11px] font-bold text-indigo-600 hover:text-indigo-800 hover:underline">
            ✨ AI에게 물어보기 <span className="font-normal text-slate-400">· {hint.why}</span>
          </button>
        )}
        <Err text={errors[s.id]} />
      </>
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
        <div className="pt-4 mb-6" style={{ borderTop: `3px solid ${ACCENT}` }}>
          <div className="flex justify-end mb-3">
            <ApprovalEdit names={lay.appr} defaults={orgOf(p).approvers}
              onChange={(names) => setLay((L) => ({ ...L, appr: names }))} />
          </div>
          <input value={draft.company} onChange={(e) => set('company', e.target.value)}
            maxLength={MAX_INFO + 10} placeholder="회사명 (비워 둬도 돼요)" aria-label="회사명"
            className={`${fld(errors.company)} w-full text-center`} />
          <Err text={errors.company} />
          <input value={draft.title} onChange={(e) => set('title', e.target.value)}
            maxLength={MAX_TITLE} placeholder="제목을 입력하세요" aria-label="기획서 제목"
            className={`${fld(errors.title)} w-full mt-2 text-center text-[22px] font-black py-1.5`} />
          <Err text={errors.title} />
        </div>

        {/* 정보표 */}
        <div className="mb-7">
          <InfoEdit items={lay.info} renderValue={infoField}
            onChange={(items) => setLay((L) => ({ ...L, info: items }))} />
        </div>

        {/* 항목들 (01, 02 …) */}
        <SectionList lay={lay} setLay={setLay} builtinIds={PLAN_SEC_IDS}
          hidden={team.length === 0 ? ['team'] : []} renderBody={renderBody} />
      </div>
    </div>
  )
}