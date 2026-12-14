import { useEffect } from 'react'
import { parseSchedule } from '../utils'
import { MAX_TITLE, MAX_INFO, MAX_DOC_NO, orgOf, isDate, docNoPayload } from './DocumentSheet'
import { STATUS } from './ScheduleSheet'
import { PagedScreen, PagedPrint, usePageCount, chunkText, MAX_PAGES } from './paged'
import {
  fld, numLabel, readLayout, payloadOf, checkLayout, useHistory, Err,
  LayoutBar, ApprovalEdit, InfoEdit, SectionList,
} from './layoutKit'

const ACCENT = '#1e3a5f'
const LABEL_BG = '#eef2f8'

// 한도 (서버 models.py 와 같아야 해요)
const MAX_MEMBERS = 20
const MAX_RR = 20
const MAX_COMM = 20
const MEMBER_LIMIT = { name: 20, dept: 30, rank: 20, role: 30, task: 100, phone: 30 }
const MEMBER_LABEL = { name: '이름', dept: '부서', rank: '직책', role: '역할', task: '맡은 업무', phone: '연락처' }
const RR_TASK = 50
const RR_CELL = 20
const COMM_LIMIT = { kind: 30, cycle: 30, target: 30, content: 200 }
const COMM_LABEL = { kind: '구분', cycle: '주기', target: '대상', content: '내용' }

const statusOf = (key) => STATUS.find((s) => s.key === key) || STATUS[0]

// ---------- 문서번호 ----------
export function autoTeamDocNo(p) {
  const written = p.created_at || ''
  return `PLANA-${(written || String(new Date().getFullYear())).slice(0, 4)}-${String(p.id || 0).padStart(4, '0')}-T`
}
export const teamDocNoOf = (p) => orgOf(p).team_doc_no || autoTeamDocNo(p)

// ---------- 문서 모양 (항목 이름·순서, 번호 모양, 결재란, 정보표, 표 머리글 이름) ----------
// 항목 id: mem = 담당자 명단, as = 일정별 담당, rr = 역할 분담표, cm = 소통 계획
const TEAM_SEC_IDS = ['mem', 'as', 'rr', 'cm']

// 처음(기본) 모양. 결재란은 없어요 (＋ 결재란 추가 로 만들어요)
function teamDefaultLayout() {
  return {
    num: 'zero',
    appr: [],
    info: [
      { f: 'docno', k: '문서번호' }, { f: 'written', k: '작성일' },
      { f: 'dept', k: '작성부서' }, { f: 'author', k: '작성자' },
    ],
    mh: { name: '이름', dept: '부서', rank: '직책', role: '역할', task: '맡은 업무', phone: '연락처' },
    ah: { week: '주차', task: '일정 내용', who: '담당자' },
    rh: { task: '업무' },
    ch: { kind: '구분', cycle: '주기', target: '대상', content: '내용' },
    secs: [
      { id: 'mem', t: '담당자 명단' }, { id: 'as', t: '일정별 담당' },
      { id: 'rr', t: '역할 분담표' }, { id: 'cm', t: '소통 계획' },
    ],
  }
}

// 저장된 모양을 읽어요 (비어 있으면 기본 모양)
export function teamLayoutOf(p) {
  const raw = orgOf(p).layouts && orgOf(p).layouts.team
  return readLayout(raw, teamDefaultLayout(), { secIds: TEAM_SEC_IDS })
}

// 서버로 보낼 모양 (기본 모양과 같으면 빈 {})
export const layoutPayload = (d) => payloadOf(d.layout, teamDefaultLayout())

// ---------- 저장된 내용 읽기 ----------
// 예전에 AI Tutor 가 쓴 팀원 글("역할: 이름" 줄들)을 담당자 명단으로 바꿔요 (명단을 한 번도 저장하지 않았을 때만 써요)
function seedMembers(text) {
  const out = []
  const seen = new Set()
  for (const raw of String(text || '').split('\n')) {
    const line = raw.trim()
    if (!line) continue
    const i = line.search(/[:：]/)
    const role = i >= 0 ? line.slice(0, i).trim() : ''
    const name = (i >= 0 ? line.slice(i + 1) : line).trim().slice(0, MEMBER_LIMIT.name)
    if (!name || seen.has(name)) continue
    seen.add(name)
    out.push({ name, dept: '', rank: '', role: role.slice(0, MEMBER_LIMIT.role), task: '', phone: '' })
    if (out.length >= MAX_MEMBERS) break
  }
  return out
}

const str = (v) => (v == null ? '' : String(v))

function membersOf(p) {
  const org = orgOf(p)
  const list = Array.isArray(org.team_members) ? org.team_members : seedMembers(p.team)
  return list.map((m) => ({
    name: str(m.name), dept: str(m.dept), rank: str(m.rank), role: str(m.role), task: str(m.task), phone: str(m.phone),
  }))
}

// 추진 일정 줄 [{ week, task, status }]
function schedRows(p) {
  const status = orgOf(p).sch_status || []
  return parseSchedule(p.schedule).map((r, i) => ({
    week: r.week, task: r.task,
    status: STATUS.some((s) => s.key === status[i]) ? status[i] : 'todo',
  }))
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

// ---------- 문서(A4 장) ----------
export function teamBlocks(p) {
  const org = orgOf(p)
  const lay = teamLayoutOf(p)
  const members = membersOf(p)
  const rows = schedRows(p)
  const assign = org.team_assign || []
  const rr = (org.team_rr || []).filter((r) => r.task)
  const comm = org.team_comm || []
  const docNo = teamDocNoOf(p)
  const written = p.created_at || ''

  const bd = '1px solid #cbd5e1'
  const cell = { border: bd, padding: '7px 11px', fontSize: 13, lineHeight: 1.7 }
  const th = { ...cell, background: LABEL_BG, fontWeight: 700, width: 100, textAlign: 'left' }
  const cs = (w, first, extra) => ({
    ...(w ? { width: w, flexShrink: 0 } : { flex: 1, minWidth: 0 }),
    padding: '7px 9px', fontSize: 12.5, lineHeight: 1.6, wordBreak: 'break-word',
    borderLeft: first ? 'none' : bd, ...extra,
  })
  const headRow = (cells) => (
    <div style={{ display: 'flex', border: bd, background: LABEL_BG, fontWeight: 700, textAlign: 'center' }}>{cells}</div>
  )
  const bodyRow = (cells, bg) => (
    <div style={{ display: 'flex', borderLeft: bd, borderRight: bd, borderBottom: bd, background: bg || '#ffffff' }}>{cells}</div>
  )

  // 정보표 한 칸의 값
  const infoVal = (it) => {
    if (it.f === 'docno') return docNo
    if (it.f === 'written') return written || '-'
    if (it.f === 'dept') return org.dept || '-'
    if (it.f === 'author') return org.author || '-'
    return it.v || '-'
  }
  const infoPairs = []
  for (let i = 0; i < lay.info.length; i += 2) infoPairs.push(lay.info.slice(i, i + 2))

  const blocks = []

  // 맨 위: 결재란 + 제목 + 문서 정보
  blocks.push({
    key: 'head', group: 'head',
    sig: [p.idea, docNo, written, org.dept, org.author, JSON.stringify([lay.appr, lay.info])].join('|'),
    node: (
      <div style={{ borderTop: `3px solid ${ACCENT}`, paddingTop: 16 }}>
        {lay.appr.length > 0 && (
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 14 }}>
            <PrintApproval names={lay.appr} />
          </div>
        )}
        <div style={{ textAlign: 'center', marginBottom: 20 }}>
          <div style={{ fontSize: 26, fontWeight: 900, lineHeight: 1.3 }}>{p.idea}</div>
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

  // 섹션 제목 (번호 + 제목. 번호 모양이 '없음'이면 번호는 빠져요)
  const head = (no, title) => (
    <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, borderBottom: `2px solid ${ACCENT}`, paddingBottom: 5, marginBottom: 10 }}>
      {no && <span style={{ fontWeight: 900, fontSize: 15 }}>{no}</span>}
      <b style={{ fontSize: 15.5 }}>{title}</b>
    </div>
  )

  // 항목은 { sig, node } (표의 한 줄) 또는 { sig, text, lh, pad, para } (글, 줄 단위로 장을 나눌 수 있어요)
  //  lsig: 표 머리글 이름 (첫 줄에 같이 그려지기 때문에 바뀌면 다시 그려야 해요)
  const addSection = (no, title, items, prefix, lsig = '') => {
    items.forEach((it, i) => {
      const first = i === 0
      const sig = first ? `${it.sig}|${no}|${title}|${lsig}` : it.sig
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
          keep: first ? Math.min(2, items.length - 1) : 0,
          node: wrap(it.node, true),
        })
      }
    })
  }
  const empty = (text) => [{ sig: `empty:${text}`, node: <div style={{ border: bd, padding: '14px 12px', textAlign: 'center', fontSize: 12.5, color: '#94a3b8' }}>{text}</div> }]
  const textItem = (t) => ({
    sig: t, text: t, lh: 13 * 1.8, pad: 4,
    para: (x) => (
      <p data-split="1" style={{ fontSize: 13, lineHeight: 1.8, color: '#334155', whiteSpace: 'pre-line', margin: 0, paddingBottom: 4 }}>{x}</p>
    ),
  })

  // 담당자 명단
  const memSection = (no, title) => {
    const memHead = headRow(
      <>
        <div style={cs(36, true)}>No</div><div style={cs(76)}>{lay.mh.name}</div><div style={cs(92)}>{lay.mh.dept}</div>
        <div style={cs(58)}>{lay.mh.rank}</div><div style={cs(92)}>{lay.mh.role}</div><div style={cs(0)}>{lay.mh.task}</div><div style={cs(110)}>{lay.mh.phone}</div>
      </>,
    )
    addSection(no, title,
      members.length
        ? members.map((m, i) => ({
            sig: [i, m.name, m.dept, m.rank, m.role, m.task, m.phone].join('|'),
            node: (
              <div>
                {i === 0 && memHead}
                {bodyRow(
                  <>
                    <div style={cs(36, true, { textAlign: 'center' })}>{i + 1}</div>
                    <div style={cs(76, false, { fontWeight: 800 })}>{m.name}</div>
                    <div style={cs(92)}>{m.dept || '-'}</div>
                    <div style={cs(58, false, { textAlign: 'center' })}>{m.rank || '-'}</div>
                    <div style={cs(92)}>{m.role || '-'}</div>
                    <div style={cs(0)}>{m.task || '-'}</div>
                    <div style={cs(110)}>{m.phone || '-'}</div>
                  </>,
                )}
              </div>
            ),
          }))
        : empty('아직 담당자가 없어요. 수정을 눌러 추가해 주세요.'),
      'mem', JSON.stringify(lay.mh))
  }

  // 일정별 담당
  const asSection = (no, title) => {
    const asHead = headRow(
      <>
        <div style={cs(64, true)}>{lay.ah.week}</div><div style={cs(0)}>{lay.ah.task}</div><div style={cs(90)}>{lay.ah.who}</div><div style={cs(86)}>상태</div>
      </>,
    )
    addSection(no, title,
      rows.length
        ? rows.map((r, i) => {
            const st = statusOf(r.status)
            const who = assign[i] || ''
            return {
              sig: [r.week, r.task, r.status, who].join('|'),
              node: (
                <div>
                  {i === 0 && asHead}
                  {bodyRow(
                    <>
                      <div style={cs(64, true, { textAlign: 'center', fontWeight: 800, background: LABEL_BG })}>{r.week ? `${r.week}주차` : '-'}</div>
                      <div style={cs(0)}>{r.task}</div>
                      <div style={cs(90, false, { textAlign: 'center', fontWeight: who ? 700 : 400, color: who ? '#1f1d2b' : '#94a3b8' })}>{who || '-'}</div>
                      <div style={cs(86, false, { textAlign: 'center' })}>
                        <span style={{ display: 'inline-block', fontSize: 11.5, fontWeight: 800, padding: '2px 9px', borderRadius: 99, background: st.bg, color: st.fg }}>{st.label}</span>
                      </div>
                    </>,
                  )}
                </div>
              ),
            }
          })
        : empty('추진 일정이 아직 없어요.'),
      'as', JSON.stringify(lay.ah))
  }

  // 역할 분담표
  const rrSection = (no, title) => {
    const rrHead = headRow(
      <>
        <div style={cs(150, true)}>{lay.rh.task}</div>
        {members.map((m, j) => <div key={j} style={cs(0)}>{m.name}</div>)}
      </>,
    )
    addSection(no, title,
      rr.length && members.length
        ? rr.map((r, i) => ({
            sig: [r.task, members.map((m) => m.name).join(','), (r.cells || []).join(',')].join('|'),
            node: (
              <div>
                {i === 0 && rrHead}
                {bodyRow(
                  <>
                    <div style={cs(150, true)}>{r.task}</div>
                    {members.map((m, j) => <div key={j} style={cs(0, false, { textAlign: 'center' })}>{(r.cells || [])[j] || '-'}</div>)}
                  </>,
                )}
              </div>
            ),
          }))
        : empty(members.length ? '아직 역할 분담이 없어요.' : '담당자를 먼저 추가해 주세요.'),
      'rr', JSON.stringify(lay.rh))
  }

  // 소통 계획
  const cmSection = (no, title) => {
    const cmHead = headRow(
      <>
        <div style={cs(118, true)}>{lay.ch.kind}</div><div style={cs(126)}>{lay.ch.cycle}</div><div style={cs(120)}>{lay.ch.target}</div><div style={cs(0)}>{lay.ch.content}</div>
      </>,
    )
    addSection(no, title,
      comm.length
        ? comm.map((r, i) => ({
            sig: [r.kind, r.cycle, r.target, r.content].join('|'),
            node: (
              <div>
                {i === 0 && cmHead}
                {bodyRow(
                  <>
                    <div style={cs(118, true, { fontWeight: 700 })}>{r.kind || '-'}</div>
                    <div style={cs(126)}>{r.cycle || '-'}</div>
                    <div style={cs(120)}>{r.target || '-'}</div>
                    <div style={cs(0)}>{r.content || '-'}</div>
                  </>,
                )}
              </div>
            ),
          }))
        : empty('아직 소통 계획이 없어요.'),
      'cm', JSON.stringify(lay.ch))
  }

  lay.secs.forEach((s, k) => {
    const no = numLabel(lay.num, k)
    if (s.id === 'mem') memSection(no, s.t)
    else if (s.id === 'as') asSection(no, s.t)
    else if (s.id === 'rr') rrSection(no, s.t)
    else if (s.id === 'cm') cmSection(no, s.t)
    else addSection(no, s.t, chunkText(s.x || '').map(textItem), s.id)   // 직접 만든 항목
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

// ---------- 수정 ----------
let seq = 0
const newId = () => `t${Date.now()}-${seq++}`
const blankMember = () => ({ id: newId(), name: '', dept: '', rank: '', role: '', task: '', phone: '' })
const blankComm = () => ({ id: newId(), kind: '', cycle: '', target: '', content: '' })

// 수정을 시작할 때 쓰는 초안. 일정별 담당은 담당자 이름 대신 번호표(id)로 들고 있어요 (이름을 고쳐도 담당이 따라가게)
export function makeTeamDraft(p) {
  const org = orgOf(p)
  const members = membersOf(p).map((m) => ({ id: newId(), ...m }))
  const names = org.team_assign || []
  const assign = schedRows(p).map((_, i) => {
    const m = members.find((x) => x.name && x.name === names[i])
    return m ? m.id : ''
  })
  const rr = (org.team_rr || []).map((r) => ({
    id: newId(), task: str(r.task), cells: members.map((_, j) => str((r.cells || [])[j])),
  }))
  const comm = (org.team_comm || []).map((r) => ({
    id: newId(), kind: str(r.kind), cycle: str(r.cycle), target: str(r.target), content: str(r.content),
  }))
  return {
    title: p.idea || '',
    doc_no: teamDocNoOf(p), written: p.created_at || '',
    dept: org.dept, author: org.author,
    members, assign, rr, comm,
    layout: teamLayoutOf(p),
  }
}

const isBlankMember = (m) => !Object.keys(MEMBER_LIMIT).some((k) => (m[k] || '').trim())

// 초안에서 빈 줄을 뺀 깨끗한 내용을 만들어요 (저장과 장 수 세기가 같이 써요)
function cleaned(d) {
  const keep = d.members.map((m) => !isBlankMember(m))
  const mem = d.members.filter((_, i) => keep[i])
  const members = mem.map((m) => ({
    id: m.id, name: m.name.trim(), dept: m.dept.trim(), rank: m.rank.trim(),
    role: m.role.trim(), task: m.task.trim(), phone: m.phone.trim(),
  }))
  const rr = d.rr
    .map((r) => ({ task: r.task.trim(), cells: r.cells.filter((_, j) => keep[j]).map((c) => c.trim()) }))
    .filter((r) => r.task || r.cells.some(Boolean))
  const comm = d.comm
    .map((r) => ({ kind: r.kind.trim(), cycle: r.cycle.trim(), target: r.target.trim(), content: r.content.trim() }))
    .filter((r) => r.kind || r.cycle || r.target || r.content)
  const assign = d.assign.map((id) => {
    const m = members.find((x) => x.id === id)
    return m ? m.name : ''
  })
  return { members, rr, comm, assign }
}

// 서버로 보낼 내용 (Planner 의 저장이 써요)
export function teamPayload(p, d) {
  const c = cleaned(d)
  return {
    title: d.title.trim(),
    team_doc_no: docNoPayload(d.doc_no, autoTeamDocNo(p)),
    written: d.written,
    dept: d.dept, author: d.author,
    team_members: c.members.map(({ id, ...m }) => m),   // eslint-disable-line no-unused-vars
    team_assign: c.assign,
    team_rr: c.rr,
    team_comm: c.comm,
    layouts: { team: layoutPayload(d) },   // 항목 이름·순서·번호 모양·결재란·정보표·표 머리글 (기본 모양이면 빈 {})
  }
}

// 저장 전 검사 (문제 있는 칸 → 안내 글)
export function validateTeam(d) {
  const errs = {}
  const title = (d.title || '').trim()
  if (!title) errs.title = '제목을 적어 주세요.'
  else if (title.length > MAX_TITLE) errs.title = `제목은 ${MAX_TITLE}자까지 적을 수 있어요. (지금 ${title.length}자)`
  if ((d.doc_no || '').trim().length > MAX_DOC_NO) errs.doc_no = `문서번호는 ${MAX_DOC_NO}자 이내로 써 주세요.`
  if (d.written && !isDate(d.written)) errs.written = '작성일을 날짜로 골라 주세요.'
  for (const [k, label] of [['dept', '작성부서'], ['author', '작성자']]) {
    if ((d[k] || '').trim().length > MAX_INFO) errs[k] = `${label}은 ${MAX_INFO}자 이내로 써 주세요.`
  }

  const seen = new Set()
  let count = 0
  d.members.forEach((m, i) => {
    if (isBlankMember(m)) return
    count += 1
    const name = m.name.trim()
    if (!name) { errs[`mem${i}`] = '이름이 비어 있어요.'; return }
    for (const k of Object.keys(MEMBER_LIMIT)) {
      const len = (m[k] || '').trim().length
      if (len > MEMBER_LIMIT[k]) { errs[`mem${i}`] = `${MEMBER_LABEL[k]}은 ${MEMBER_LIMIT[k]}자 이내로 써 주세요.`; return }
    }
    if (seen.has(name)) errs[`mem${i}`] = `'${name}' 이름이 겹쳐요. 이름이 같으면 구분해서 적어 주세요.`
    seen.add(name)
  })
  if (count > MAX_MEMBERS) errs.members = `담당자는 ${MAX_MEMBERS}명까지 적을 수 있어요.`

  d.rr.forEach((r, i) => {
    const task = r.task.trim()
    const cells = r.cells.map((c) => c.trim())
    if (!task && !cells.some(Boolean)) return
    if (!task) errs[`rr${i}`] = '업무 이름이 비어 있어요.'
    else if (task.length > RR_TASK) errs[`rr${i}`] = `업무는 ${RR_TASK}자 이내로 써 주세요.`
    else if (cells.some((c) => c.length > RR_CELL)) errs[`rr${i}`] = `칸은 ${RR_CELL}자 이내로 써 주세요.`
  })
  if (d.rr.length > MAX_RR) errs.rrs = `역할 분담표는 ${MAX_RR}줄까지 쓸 수 있어요.`

  d.comm.forEach((r, i) => {
    for (const k of Object.keys(COMM_LIMIT)) {
      if ((r[k] || '').trim().length > COMM_LIMIT[k]) { errs[`cm${i}`] = `${COMM_LABEL[k]}은 ${COMM_LIMIT[k]}자 이내로 써 주세요.`; return }
    }
  })
  if (d.comm.length > MAX_COMM) errs.comms = `소통 계획은 ${MAX_COMM}줄까지 쓸 수 있어요.`

  const lay = checkLayout(d.layout)
  if (lay) errs.layout = lay
  return errs
}

// 수정 중인 초안을 기획서 모양으로 바꿔요 (장 수를 미리 세기 위해서예요)
function draftTeamProject(p, d) {
  const c = cleaned(d)
  return {
    ...p,
    idea: d.title,
    created_at: d.written || p.created_at,
    org: {
      ...orgOf(p),
      dept: d.dept, author: d.author,
      team_doc_no: (d.doc_no || '').trim(),
      team_members: c.members.map(({ id, ...m }) => m),   // eslint-disable-line no-unused-vars
      team_assign: c.assign,
      team_rr: c.rr,
      team_comm: c.comm,
      layouts: { ...(orgOf(p).layouts || {}), team: d.layout },
    },
  }
}

// 담당자 한 장. 보기 상태에서는 A4 한 장씩 넘겨 보고, 수정 상태에서는 문서 그대로 눌러서 고쳐요
export default function TeamSheet(props) {
  const { project: p, editing, draft } = props
  if (!editing || !draft || !draft.layout) {
    return <PagedScreen blocks={teamBlocks(p)} resetKey={p.id} />
  }
  return <TeamEditor {...props} />
}

function TeamEditor({ project: p, draft, setDraft, errors = {}, onPageCount }) {
  const [count, measureEl] = usePageCount(teamBlocks(draftTeamProject(p, draft)))
  useEffect(() => { if (onPageCount) onPageCount(count) }, [count])   // eslint-disable-line react-hooks/exhaustive-deps

  const hist = useHistory(draft, setDraft)
  const lay = draft.layout

  const inp = (bad) => `${fld(bad)} w-full min-w-0 !px-1.5`
  const smallBtn = 'w-7 h-7 shrink-0 rounded-lg border border-slate-300 bg-white text-slate-500 text-xs hover:bg-slate-50 disabled:opacity-30 disabled:cursor-not-allowed'
  const addBtn = 'mt-3 w-full border-2 border-dashed border-[#A3B3FF] text-[#4F46E5] text-[13px] font-bold rounded-xl py-2 hover:bg-indigo-50 disabled:opacity-40'

  const set = (k, v) => setDraft((d) => ({ ...d, [k]: v }))
  const setLay = (fn) => setDraft((d) => ({ ...d, layout: fn(d.layout) }))
  const swap = (arr, i, j) => { const a = [...arr]; [a[i], a[j]] = [a[j], a[i]]; return a }

  // 표 머리글 이름 칸 (누르면 바로 고쳐요)
  const labIn = (group, key, cls = '') => (
    <input value={lay[group][key]} maxLength={20} aria-label="표 머리글 이름"
      onChange={(e) => setLay((L) => ({ ...L, [group]: { ...L[group], [key]: e.target.value } }))}
      className={`${fld(!lay[group][key].trim())} w-full min-w-0 !px-1 !py-0.5 !text-[11px] !font-bold text-center ${cls}`} />
  )
  const labFixed = (t) => <span className="text-[11px] font-bold text-slate-500 text-center truncate py-1">{t}</span>

  // ----- 담당자 명단 -----
  const setMem = (i, patch) => setDraft((d) => ({ ...d, members: d.members.map((m, j) => (j === i ? { ...m, ...patch } : m)) }))
  const moveMem = (i, dir) => setDraft((d) => {
    const j = i + dir
    if (j < 0 || j >= d.members.length) return d
    return {
      ...d, members: swap(d.members, i, j),
      rr: d.rr.map((r) => ({ ...r, cells: swap(r.cells, i, j) })),   // 역할 분담표의 칸도 같이 옮겨요
    }
  })
  const delMem = (i) => setDraft((d) => {
    const id = d.members[i].id
    return {
      ...d,
      members: d.members.filter((_, j) => j !== i),
      rr: d.rr.map((r) => ({ ...r, cells: r.cells.filter((_, j) => j !== i) })),
      assign: d.assign.map((a) => (a === id ? '' : a)),               // 맡았던 일정은 '선택 안 함'
    }
  })
  const addMem = () => setDraft((d) => {
    if (d.members.length >= MAX_MEMBERS) return d
    return { ...d, members: [...d.members, blankMember()], rr: d.rr.map((r) => ({ ...r, cells: [...r.cells, ''] })) }
  })

  // ----- 일정별 담당 -----
  const setAssign = (i, id) => setDraft((d) => ({ ...d, assign: d.assign.map((a, j) => (j === i ? id : a)) }))

  // ----- 역할 분담표 -----
  const setRr = (i, patch) => setDraft((d) => ({ ...d, rr: d.rr.map((r, j) => (j === i ? { ...r, ...patch } : r)) }))
  const setCell = (i, j, v) => setDraft((d) => ({
    ...d, rr: d.rr.map((r, k) => (k === i ? { ...r, cells: r.cells.map((c, m) => (m === j ? v : c)) } : r)),
  }))
  const moveRr = (i, dir) => setDraft((d) => (i + dir < 0 || i + dir >= d.rr.length ? d : { ...d, rr: swap(d.rr, i, i + dir) }))
  const delRr = (i) => setDraft((d) => ({ ...d, rr: d.rr.filter((_, j) => j !== i) }))
  const addRr = () => setDraft((d) => (d.rr.length >= MAX_RR ? d : { ...d, rr: [...d.rr, { id: newId(), task: '', cells: d.members.map(() => '') }] }))

  // ----- 소통 계획 -----
  const setComm = (i, patch) => setDraft((d) => ({ ...d, comm: d.comm.map((r, j) => (j === i ? { ...r, ...patch } : r)) }))
  const moveComm = (i, dir) => setDraft((d) => (i + dir < 0 || i + dir >= d.comm.length ? d : { ...d, comm: swap(d.comm, i, i + dir) }))
  const delComm = (i) => setDraft((d) => ({ ...d, comm: d.comm.filter((_, j) => j !== i) }))
  const addComm = () => setDraft((d) => (d.comm.length >= MAX_COMM ? d : { ...d, comm: [...d.comm, blankComm()] }))

  const over = count > MAX_PAGES
  const rows = schedRows(p)
  const named = draft.members.filter((m) => m.name.trim())
  const memGrid = '72px 88px 58px 84px minmax(0,1fr) 104px 92px'
  const rrGrid = `minmax(110px,1.3fr) repeat(${Math.max(draft.members.length, 1)}, minmax(64px,1fr)) 92px`
  const cmGrid = '104px 116px 104px minmax(0,1fr) 92px'

  const ctl = (i, len, move, del) => (
    <div className="flex gap-1 shrink-0">
      <button type="button" className={smallBtn} onClick={() => move(i, -1)} disabled={i === 0} aria-label="위로">▲</button>
      <button type="button" className={smallBtn} onClick={() => move(i, 1)} disabled={i === len - 1} aria-label="아래로">▼</button>
      <button type="button" className={`${smallBtn} hover:!text-red-600`} onClick={() => del(i)} aria-label="줄 지우기">×</button>
    </div>
  )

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

  // 기본 항목 네 가지의 내용
  const memBody = () => (
    <div>
      <div className="overflow-x-auto">
        <div style={{ minWidth: 640 }}>
          <div className="grid gap-1.5 mb-1" style={{ gridTemplateColumns: memGrid }}>
            {['name', 'dept', 'rank', 'role', 'task', 'phone'].map((k) => <div key={k}>{labIn('mh', k)}</div>)}<span />
          </div>
          <div className="flex flex-col gap-2">
            {draft.members.map((m, i) => (
              <div key={m.id}>
                <div className="grid gap-1.5 items-center" style={{ gridTemplateColumns: memGrid }}>
                  <input value={m.name} onChange={(e) => setMem(i, { name: e.target.value })} aria-label={`${i + 1}번째 이름`}
                    maxLength={MEMBER_LIMIT.name + 5} className={`${inp(errors[`mem${i}`])} font-bold`} />
                  <input value={m.dept} onChange={(e) => setMem(i, { dept: e.target.value })} aria-label={`${i + 1}번째 부서`}
                    maxLength={MEMBER_LIMIT.dept + 5} className={inp()} />
                  <input value={m.rank} onChange={(e) => setMem(i, { rank: e.target.value })} aria-label={`${i + 1}번째 직책`}
                    maxLength={MEMBER_LIMIT.rank + 5} className={inp()} />
                  <input value={m.role} onChange={(e) => setMem(i, { role: e.target.value })} aria-label={`${i + 1}번째 역할`}
                    maxLength={MEMBER_LIMIT.role + 5} className={inp()} />
                  <input value={m.task} onChange={(e) => setMem(i, { task: e.target.value })} aria-label={`${i + 1}번째 맡은 업무`}
                    maxLength={MEMBER_LIMIT.task + 5} className={inp()} />
                  <input value={m.phone} onChange={(e) => setMem(i, { phone: e.target.value })} aria-label={`${i + 1}번째 연락처`}
                    maxLength={MEMBER_LIMIT.phone + 5} className={inp()} />
                  {ctl(i, draft.members.length, moveMem, delMem)}
                </div>
                <Err text={errors[`mem${i}`]} />
              </div>
            ))}
          </div>
        </div>
      </div>
      <button type="button" onClick={addMem} disabled={draft.members.length >= MAX_MEMBERS} className={addBtn}>＋ 담당자 추가</button>
      <Err text={errors.members} />
      <p className="text-[11px] text-slate-400 mt-2">담당자를 지우면 그 사람이 맡았던 일정은 ‘선택 안 함’이 돼요.</p>
    </div>
  )

  const asBody = () => (
    <div>
      {rows.length === 0 ? (
        <p className="text-sm text-slate-400 border border-dashed border-slate-300 rounded-xl py-4 text-center">추진 일정이 아직 없어요. 추진 일정에서 먼저 만들어 주세요.</p>
      ) : (
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-2">
            <div className="w-14 shrink-0">{labIn('ah', 'week')}</div>
            <div className="flex-1 min-w-0">{labIn('ah', 'task')}</div>
            <div className="shrink-0 w-[130px]">{labIn('ah', 'who')}</div>
          </div>
          {rows.map((r, i) => (
            <div key={i} className="flex items-center gap-2">
              <span className="w-14 shrink-0 text-center text-[12.5px] font-black bg-[#eef2f8] rounded-lg py-1.5">{r.week ? `${r.week}주차` : '-'}</span>
              <span className="flex-1 min-w-0 text-[12.5px] text-slate-700 truncate" title={r.task}>{r.task}</span>
              <select value={named.some((m) => m.id === draft.assign[i]) ? draft.assign[i] : ''}
                onChange={(e) => setAssign(i, e.target.value)} aria-label={`${i + 1}번째 일정 담당자`}
                className={`${fld(false)} shrink-0 w-[130px]`}>
                <option value="">선택 안 함</option>
                {named.map((m) => <option key={m.id} value={m.id}>{m.name.trim()}</option>)}
              </select>
            </div>
          ))}
        </div>
      )}
      <p className="text-[11px] text-slate-400 mt-2">목록에서 담당자를 골라요. 일정 내용과 진행 상태는 ‘추진 일정’에서 고쳐요.</p>
    </div>
  )

  const rrBody = () => (
    <div>
      {named.length === 0 ? (
        <p className="text-sm text-slate-400 border border-dashed border-slate-300 rounded-xl py-4 text-center">담당자를 먼저 추가해 주세요. 담당자 이름이 칸 제목이 돼요.</p>
      ) : (
        <>
          <div className="overflow-x-auto">
            <div style={{ minWidth: 480 }}>
              <div className="grid gap-1.5 mb-1" style={{ gridTemplateColumns: rrGrid }}>
                <div>{labIn('rh', 'task')}</div>
                {draft.members.map((m, j) => <span key={m.id}>{labFixed(m.name.trim() || `담당자 ${j + 1}`)}</span>)}
                <span />
              </div>
              <div className="flex flex-col gap-2">
                {draft.rr.map((r, i) => (
                  <div key={r.id}>
                    <div className="grid gap-1.5 items-center" style={{ gridTemplateColumns: rrGrid }}>
                      <input value={r.task} onChange={(e) => setRr(i, { task: e.target.value })} aria-label={`${i + 1}번째 업무`}
                        maxLength={RR_TASK + 5} placeholder="업무 이름" className={inp(errors[`rr${i}`])} />
                      {draft.members.map((m, j) => (
                        <input key={m.id} value={r.cells[j] || ''} onChange={(e) => setCell(i, j, e.target.value)}
                          aria-label={`${i + 1}번째 업무 ${m.name.trim() || `담당자 ${j + 1}`}`}
                          maxLength={RR_CELL + 5} placeholder="예: 책임" className={`${inp()} text-center`} />
                      ))}
                      {ctl(i, draft.rr.length, moveRr, delRr)}
                    </div>
                    <Err text={errors[`rr${i}`]} />
                  </div>
                ))}
              </div>
            </div>
          </div>
          <button type="button" onClick={addRr} disabled={draft.rr.length >= MAX_RR} className={addBtn}>＋ 업무 추가</button>
          <Err text={errors.rrs} />
        </>
      )}
      <p className="text-[11px] text-slate-400 mt-2">칸마다 자유롭게 적어요 (예: 책임, 승인, 협조, 참고)</p>
    </div>
  )

  const cmBody = () => (
    <div>
      <div className="overflow-x-auto">
        <div style={{ minWidth: 560 }}>
          <div className="grid gap-1.5 mb-1" style={{ gridTemplateColumns: cmGrid }}>
            {['kind', 'cycle', 'target', 'content'].map((k) => <div key={k}>{labIn('ch', k)}</div>)}<span />
          </div>
          <div className="flex flex-col gap-2">
            {draft.comm.map((r, i) => (
              <div key={r.id}>
                <div className="grid gap-1.5 items-center" style={{ gridTemplateColumns: cmGrid }}>
                  <input value={r.kind} onChange={(e) => setComm(i, { kind: e.target.value })} aria-label={`${i + 1}번째 구분`}
                    maxLength={COMM_LIMIT.kind + 5} placeholder="예: 주간 회의" className={inp(errors[`cm${i}`])} />
                  <input value={r.cycle} onChange={(e) => setComm(i, { cycle: e.target.value })} aria-label={`${i + 1}번째 주기`}
                    maxLength={COMM_LIMIT.cycle + 5} placeholder="예: 매주 월요일" className={inp()} />
                  <input value={r.target} onChange={(e) => setComm(i, { target: e.target.value })} aria-label={`${i + 1}번째 대상`}
                    maxLength={COMM_LIMIT.target + 5} placeholder="예: 담당자 전원" className={inp()} />
                  <input value={r.content} onChange={(e) => setComm(i, { content: e.target.value })} aria-label={`${i + 1}번째 내용`}
                    maxLength={COMM_LIMIT.content + 5} placeholder="어떻게 소통하는지 적어 주세요" className={inp()} />
                  {ctl(i, draft.comm.length, moveComm, delComm)}
                </div>
                <Err text={errors[`cm${i}`]} />
              </div>
            ))}
          </div>
        </div>
      </div>
      <button type="button" onClick={addComm} disabled={draft.comm.length >= MAX_COMM} className={addBtn}>＋ 줄 추가</button>
      <Err text={errors.comms} />
      <p className="text-[11px] text-slate-400 mt-2">회의와 보고 방법을 적어요.</p>
    </div>
  )

  const renderBody = (s) => {
    if (s.id === 'mem') return memBody()
    if (s.id === 'as') return asBody()
    if (s.id === 'rr') return rrBody()
    return cmBody()
  }

  return (
    <div>
      {measureEl}

      <LayoutBar hist={hist} num={lay.num} onNum={(n) => setLay((L) => ({ ...L, num: n }))} count={count} max={MAX_PAGES} />
      <div className="max-w-[900px] mx-auto mb-2 text-xs font-medium text-slate-500">담당자 {named.length}명 · 일정 {rows.length}줄</div>
      {(over || errors.total) && (
        <div className="max-w-[900px] mx-auto mb-2"><Err text={errors.total || `${MAX_PAGES}장을 넘었어요. 글을 줄여야 저장할 수 있어요.`} /></div>
      )}
      {errors.layout && <div className="max-w-[900px] mx-auto mb-2"><Err text={errors.layout} /></div>}

      <div className="relative bg-white rounded-[20px] border border-[#e5e1d8] shadow-sm pl-10 pr-6 sm:pl-14 sm:pr-12 py-10 max-w-[900px] mx-auto">
        {/* 맨 위: 결재란 + 제목 */}
        <div className="pt-4 mb-5" style={{ borderTop: `3px solid ${ACCENT}` }}>
          <div className="flex justify-end mb-3">
            <ApprovalEdit names={lay.appr} defaults={orgOf(p).approvers}
              onChange={(names) => setLay((L) => ({ ...L, appr: names }))} />
          </div>
          <input value={draft.title} onChange={(e) => set('title', e.target.value)}
            maxLength={MAX_TITLE} placeholder="제목을 입력하세요" aria-label="제목"
            className={`${fld(errors.title)} w-full text-[22px] font-black py-1.5 text-center`} />
          <Err text={errors.title} />
        </div>

        {/* 정보표 */}
        <div className="mb-7">
          <InfoEdit items={lay.info} renderValue={infoField}
            onChange={(items) => setLay((L) => ({ ...L, info: items }))} />
        </div>

        {/* 항목들 */}
        <SectionList lay={lay} setLay={setLay} builtinIds={TEAM_SEC_IDS} renderBody={renderBody} />
      </div>
    </div>
  )
}

// PDF 저장·인쇄에 쓰는 담당자 문서 (평소에는 화면 밖에 있어요)
export function TeamPrint({ project: p }) {
  if (!p) return null
  return <PagedPrint blocks={teamBlocks(p)} />
}