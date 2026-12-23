import {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, Footer,
  WidthType, AlignmentType, BorderStyle, ShadingType, TabStopType, VerticalAlign,
} from 'docx'
import { parseSchedule, parseTeam } from './utils'
import { orgOf, docNoOf, planLayoutOf, FIELDS } from './components/DocumentSheet'
import { SECTIONS, parseAnalysis, summaryOf, anaDocNoOf, analysisLayoutOf } from './components/AnalysisSheet'
import { STATUS, schDocNoOf, layoutOf, numLabel } from './components/ScheduleSheet'
import { teamLayoutOf, teamDocNoOf } from './components/TeamSheet'

// ---------- 모양 (PDF 와 같은 진한 남색) ----------
const ACCENT = '1E3A5F'
const LINE = 'CBD5E1'
const LABEL_BG = 'F1F5F9'
const FONT = 'Malgun Gothic'      // 맑은 고딕 (Word 가 없으면 비슷한 글꼴로 바뀌어요)
const PAGE_W = 11906              // A4 (단위: 1/20 pt)
const PAGE_H = 16838
const MARGIN = 800                // 약 14mm
const WIDTH = PAGE_W - MARGIN * 2 // 글을 쓰는 폭

const bd = { style: BorderStyle.SINGLE, size: 4, color: LINE }
const borders = { top: bd, bottom: bd, left: bd, right: bd }

// ---------- 작은 부품 ----------
const run = (text, o = {}) => new TextRun({ text: String(text ?? ''), font: FONT, ...o })

function para(text, o = {}) {
  const { size = 21, bold, color, align, after = 0, before = 0, line = 340 } = o
  return new Paragraph({
    alignment: align,
    spacing: { after, before, line },
    children: [run(text, { size, bold, color })],
  })
}

// 줄바꿈이 있는 글은 줄마다 문단으로 나눠요
function paras(text, o = {}) {
  const lines = String(text ?? '').split('\n')
  const list = lines.length ? lines : ['']
  return list.map((l) => para(l, { size: 21, line: 360, after: 40, color: '1F2937', ...o }))
}

function cell(content, w, o = {}) {
  const { bg, align, bold, size = 20, color, span, vAlign } = o
  const children = Array.isArray(content)
    ? content
    : [para(content, { size, bold, color, align, line: 300 })]
  return new TableCell({
    width: { size: w, type: WidthType.DXA },
    columnSpan: span,
    borders,
    verticalAlign: vAlign || VerticalAlign.CENTER,
    margins: { top: 70, bottom: 70, left: 110, right: 110 },
    shading: bg ? { type: ShadingType.CLEAR, color: 'auto', fill: bg } : undefined,
    children,
  })
}

// widths: 칸 너비 목록, rows: [[cell, cell...], ...]
function table(widths, rows, o = {}) {
  const total = widths.reduce((a, b) => a + b, 0)
  return new Table({
    width: { size: total, type: WidthType.DXA },
    columnWidths: widths,
    alignment: o.align,
    rows: rows.map((r) => new TableRow({ cantSplit: true, tableHeader: !!o.headerFirst && r === rows[0], children: r })),
  })
}

const gap = (h = 120) => new Paragraph({ spacing: { before: 0, after: 0, line: h }, children: [] })

// 번호 + 제목 줄 (아래에 남색 선)
function heading(no, title) {
  return new Paragraph({
    keepNext: true,
    spacing: { before: 360, after: 140 },
    border: { bottom: { style: BorderStyle.SINGLE, size: 12, color: ACCENT, space: 4 } },
    children: [...(no ? [run(`${no}  `, { size: 24, bold: true, color: ACCENT })] : []), run(title, { size: 26, bold: true })],
  })
}

const emptyNote = (text) => para(text, { size: 20, color: '94A3B8', align: AlignmentType.CENTER, before: 60, after: 60 })

// ---------- 문서 맨 위 (회사명 + 제목 + 문서 정보) ----------
function infoTable(docNo, written, org) {
  const L = 1500
  const V = (WIDTH - L * 2) / 2
  const row = (a, av, b, bv) => [
    cell(a, L, { bg: LABEL_BG, bold: true }), cell(av || '-', V),
    cell(b, L, { bg: LABEL_BG, bold: true }), cell(bv || '-', V),
  ]
  return table([L, V, L, V], [
    row('문서번호', docNo, '작성일', written),
    row('작성부서', org.dept, '작성자', org.author),
  ])
}

// 정보표 (칸 목록 [{k, v}] 을 두 칸씩 한 줄로 만들어요. 홀수면 마지막 칸을 넓게 써요)
function infoTableCells(items) {
  const L = 1500
  const V = (WIDTH - L * 2) / 2
  const rows = []
  for (let i = 0; i < items.length; i += 2) {
    const pair = items.slice(i, i + 2)
    if (pair.length === 2) {
      rows.push([
        cell(pair[0].k, L, { bg: LABEL_BG, bold: true }), cell(pair[0].v || '-', V),
        cell(pair[1].k, L, { bg: LABEL_BG, bold: true }), cell(pair[1].v || '-', V),
      ])
    } else {
      rows.push([cell(pair[0].k, L, { bg: LABEL_BG, bold: true }), cell(pair[0].v || '-', WIDTH - L, { span: 3 })])
    }
  }
  return table([L, V, L, V], rows)
}

function approvalTable(names) {
  const w = 1100
  const lw = 640
  return table([lw, ...names.map(() => w)], [
    [
      cell('결재', lw, { bg: LABEL_BG, bold: true, size: 18, align: AlignmentType.CENTER }),
      ...names.map((n) => cell(n, w, { bg: LABEL_BG, bold: true, size: 18, align: AlignmentType.CENTER })),
    ],
    [
      cell('', lw),
      ...names.map(() => cell(' ', w)),
    ],
  ], { align: AlignmentType.RIGHT })
}

function top({ company, title, docNo, written, org, approvers, info }) {
  const out = []
  out.push(new Paragraph({
    spacing: { before: 0, after: 200 },
    border: { top: { style: BorderStyle.SINGLE, size: 24, color: ACCENT, space: 8 } },
    children: [],
  }))
  if (company) out.push(para(company, { size: 24, bold: true, color: '64748B', align: AlignmentType.CENTER, after: 60 }))
  out.push(para(title, { size: 48, bold: true, align: AlignmentType.CENTER, after: approvers ? 160 : 280, line: 420 }))
  if (approvers) { out.push(approvalTable(approvers)); out.push(gap(160)) }
  if (info) { if (info.length) out.push(infoTableCells(info)) } else out.push(infoTable(docNo, written, org))
  return out
}

// ---------- 날짜 계산 (추진 일정) ----------
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '')
const pad2 = (n) => String(n).padStart(2, '0')
const parseYmd = (s) => { if (!isDate(s)) return null; const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) }
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
const ymd = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
const md = (d) => `${d.getMonth() + 1}/${d.getDate()}`

function weekRange(start, week) {
  const s = parseYmd(start)
  if (!s || !week) return null
  const from = addDays(s, (week - 1) * 7)
  return { from, to: addDays(from, 6) }
}

const statusOf = (key) => STATUS.find((s) => s.key === key) || STATUS[0]
const hex = (c) => String(c || '').replace('#', '')

function schedRows(p) {
  const status = orgOf(p).sch_status || []
  return parseSchedule(p.schedule).map((r, i) => ({
    week: r.week, task: r.task,
    status: STATUS.some((s) => s.key === status[i]) ? status[i] : 'todo',
  }))
}

const statusCell = (key, w) => {
  const st = statusOf(key)
  return cell([para(st.label, { size: 18, bold: true, color: hex(st.fg), align: AlignmentType.CENTER, line: 280 })], w, { bg: hex(st.bg) })
}

// ---------- 문서 4종 ----------
// 기획 노트 (항목 이름·순서, 번호 모양, 결재란, 정보표는 화면에서 고친 모양을 따라가요)
function planBody(p) {
  const org = orgOf(p)
  const lay = planLayoutOf(p)
  const docNo = docNoOf(p)
  const written = p.created_at || ''

  const infoVal = (it) => {
    if (it.f === 'docno') return docNo
    if (it.f === 'written') return written
    if (it.f === 'dept') return org.dept
    if (it.f === 'author') return org.author
    return it.v
  }

  const out = top({
    company: org.company, title: p.idea || '', docNo, written, org,
    approvers: lay.appr.length ? lay.appr : null,
    info: lay.info.map((it) => ({ k: it.k, v: infoVal(it) })),
  })

  const sch = parseSchedule(p.schedule)
  const team = parseTeam(p.team)

  // 담당자가 없으면 담당자 항목은 나오지 않고 번호도 세지 않아요
  const shown = lay.secs.filter((s) => s.id !== 'team' || team.length > 0)
  shown.forEach((s, i) => {
    const no = numLabel(lay.num, i)
    if (s.id === 'schedule') {
      out.push(heading(no, s.t))
      if (sch.length) {
        out.push(table([1300, WIDTH - 1300], sch.map((r) => [
          cell(r.week ? `${r.week}주차` : '-', 1300, { bg: LABEL_BG, bold: true, align: AlignmentType.CENTER, color: ACCENT }),
          cell(r.task, WIDTH - 1300),
        ])))
      } else out.push(emptyNote('추진 일정이 아직 없어요.'))
    } else if (s.id === 'team') {
      out.push(heading(no, s.t))
      out.push(table([2600, WIDTH - 2600], team.map((m) => [
        cell(m.role, 2600, { bg: LABEL_BG, color: '6B7280' }),
        cell(m.name, WIDTH - 2600, { bold: true }),
      ])))
    } else if (FIELDS.some((f) => f.key === s.id)) {
      out.push(heading(no, s.t), ...paras(p[s.id]))
    } else {
      out.push(heading(no, s.t), ...paras(s.x || ' '))   // 직접 만든 항목
    }
  })
  return out
}

// 현황 분석 (항목 이름·순서, 번호 모양, 결재란, 정보표, 핵심 요약 이름은 화면에서 고친 모양을 따라가요)
function analysisBody(p) {
  const org = orgOf(p)
  const lay = analysisLayoutOf(p)
  const parts = parseAnalysis(p.market_analysis)
  const docNo = anaDocNoOf(p)
  const written = p.created_at || ''

  const infoVal = (it) => {
    if (it.f === 'docno') return docNo
    if (it.f === 'written') return written
    if (it.f === 'dept') return org.dept
    if (it.f === 'author') return org.author
    return it.v
  }

  const out = top({
    company: org.company, title: p.idea || '', docNo, written, org,
    approvers: lay.appr.length ? lay.appr : null,
    info: lay.info.map((it) => ({ k: it.k, v: infoVal(it) })),
  })

  // 항목 id: sum = 핵심 요약, a1~a4 = 분석 네 칸, whole = 한 덩어리 분석 글 (글 형식에 맞지 않는 쪽은 나오지 않아요)
  const A_IDS = ['a1', 'a2', 'a3', 'a4']
  const hidden = parts ? ['whole'] : A_IDS
  lay.secs.filter((s) => !hidden.includes(s.id)).forEach((s, i) => {
    const no = numLabel(lay.num, i)
    if (s.id === 'sum') {
      out.push(heading(no, s.t))
      out.push(table([1800, WIDTH - 1800], summaryOf(p).map((r) => [
        cell(lay.sl[r.key], 1800, { bg: LABEL_BG, bold: true }),
        cell(r.text, WIDTH - 1800),
      ])))
    } else if (A_IDS.includes(s.id)) {
      out.push(heading(no, s.t), ...paras((parts && parts[SECTIONS[A_IDS.indexOf(s.id)].key]) || ' ', { color: '334155' }))
    } else if (s.id === 'whole') {
      out.push(heading(no, s.t), ...paras(String(p.market_analysis || ' '), { color: '334155' }))
    } else {
      out.push(heading(no, s.t), ...paras(s.x || ' ', { color: '334155' }))   // 직접 만든 항목
    }
  })
  return out
}

// 추진 일정 (항목 이름·순서, 번호 모양, 결재란, 정보표는 화면에서 고친 모양을 따라가요)
function scheduleBody(p) {
  const org = orgOf(p)
  const lay = layoutOf(p)
  const rows = schedRows(p)
  const maxWeek = rows.reduce((m, r) => Math.max(m, Number(r.week) || 0), 0)
  const start = org.sch_start || ''
  const autoEnd = start && maxWeek ? ymd(addDays(parseYmd(start) || new Date(), maxWeek * 7 - 1)) : ''
  const end = org.sch_end || autoEnd
  const done = rows.filter((r) => r.status === 'done').length
  const pct = rows.length ? Math.round((done / rows.length) * 100) : 0
  const docNo = schDocNoOf(p)
  const written = p.created_at || ''

  const infoVal = (it) => {
    if (it.f === 'docno') return docNo
    if (it.f === 'written') return written
    if (it.f === 'dept') return org.dept
    if (it.f === 'author') return org.author
    return it.v
  }

  const out = top({
    company: org.company, title: p.idea || '', docNo, written, org,
    approvers: lay.appr.length ? lay.appr : null,
    info: lay.info.map((it) => ({ k: it.k, v: infoVal(it) })),
  })

  const sumSection = (no, title) => {
    out.push(heading(no, title))
    const L = 1500
    const V = (WIDTH - L * 2) / 2
    out.push(table([L, V, L, V], [
      [
        cell(lay.sl.total, L, { bg: LABEL_BG, bold: true }),
        cell(maxWeek > 0 ? `${maxWeek}주 · ${rows.length}단계` : `${rows.length}단계`, V),
        cell(lay.sl.range, L, { bg: LABEL_BG, bold: true }),
        cell(start || end ? `${start || '미정'} → ${end || '미정'}` : '미정', V),
      ],
      [
        cell(lay.sl.prog, L, { bg: LABEL_BG, bold: true }),
        cell(`${done} / ${rows.length} 완료 (${pct}%)`, WIDTH - L, { span: 3 }),
      ],
    ]))
  }

  const rowSection = (no, title) => {
    out.push(heading(no, title))
    if (!rows.length) { out.push(emptyNote('추진 일정이 아직 없어요.')); return }
    const hasDates = !!start
    const W = hasDates ? [1000, 2000, WIDTH - 1000 - 2000 - 1300, 1300] : [1000, WIDTH - 1000 - 1300, 1300]
    const head = hasDates
      ? [lay.th.week, lay.th.period, lay.th.task, lay.th.status]
      : [lay.th.week, lay.th.task, lay.th.status]
    const today = ymd(new Date())
    const body = rows.map((r) => {
      const range = hasDates ? weekRange(start, r.week) : null
      const now = !!range && today >= ymd(range.from) && today <= ymd(range.to)
      const bg = now ? 'EEF2FF' : undefined
      const cells = [cell(r.week ? `${r.week}주차` : '-', W[0], { bold: true, color: ACCENT, align: AlignmentType.CENTER, bg })]
      if (hasDates) cells.push(cell(range ? `${md(range.from)} ~ ${md(range.to)}` : '-', W[1], { align: AlignmentType.CENTER, color: '64748B', size: 19, bg }))
      cells.push(cell(`${now ? '[이번 주] ' : ''}${r.task}`, hasDates ? W[2] : W[1], { bg }))
      cells.push(statusCell(r.status, W[W.length - 1]))
      return cells
    })
    out.push(table(W, [head.map((h, i) => cell(h, W[i], { bg: LABEL_BG, bold: true, align: AlignmentType.CENTER })), ...body], { headerFirst: true }))
  }

  lay.secs.forEach((s, i) => {
    const no = numLabel(lay.num, i)
    if (s.id === 'sum') sumSection(no, s.t)
    else if (s.id === 'row') rowSection(no, s.t)
    else out.push(heading(no, s.t), ...paras(s.x || ' '))
  })
  return out
}

// 담당자 (항목 이름·순서, 번호 모양, 결재란, 정보표, 표 머리글 이름은 화면에서 고친 모양을 따라가요)
function teamBody(p) {
  const org = orgOf(p)
  const lay = teamLayoutOf(p)
  const str = (v) => (v == null ? '' : String(v))
  const members = (Array.isArray(org.team_members)
    ? org.team_members
    : parseTeam(p.team).map((m) => ({ name: m.name, role: m.role }))
  ).map((m) => ({
    name: str(m.name), dept: str(m.dept), rank: str(m.rank), role: str(m.role), task: str(m.task), phone: str(m.phone),
  }))
  const rows = schedRows(p)
  const assign = org.team_assign || []
  const rr = (org.team_rr || []).filter((r) => r.task)
  const comm = org.team_comm || []
  const docNo = teamDocNoOf(p)
  const written = p.created_at || ''

  const infoVal = (it) => {
    if (it.f === 'docno') return docNo
    if (it.f === 'written') return written
    if (it.f === 'dept') return org.dept
    if (it.f === 'author') return org.author
    return it.v
  }

  const out = top({
    company: '', title: p.idea || '', docNo, written, org,
    approvers: lay.appr.length ? lay.appr : null,
    info: lay.info.map((it) => ({ k: it.k, v: infoVal(it) })),
  })

  // 담당자 명단
  const memSection = (no, title) => {
    out.push(heading(no, title))
    if (members.length) {
      const W = [600, 1300, 1600, 1100, 1700, 0, 1800]
      W[5] = WIDTH - (W[0] + W[1] + W[2] + W[3] + W[4] + W[6])
      const H = ['No', lay.mh.name, lay.mh.dept, lay.mh.rank, lay.mh.role, lay.mh.task, lay.mh.phone]
      out.push(table(W, [
        H.map((h, i) => cell(h, W[i], { bg: LABEL_BG, bold: true, align: AlignmentType.CENTER })),
        ...members.map((m, i) => [
          cell(String(i + 1), W[0], { align: AlignmentType.CENTER }),
          cell(m.name, W[1], { bold: true }),
          cell(m.dept || '-', W[2]),
          cell(m.rank || '-', W[3], { align: AlignmentType.CENTER }),
          cell(m.role || '-', W[4]),
          cell(m.task || '-', W[5]),
          cell(m.phone || '-', W[6]),
        ]),
      ], { headerFirst: true }))
    } else out.push(emptyNote('아직 담당자가 없어요.'))
  }

  // 일정별 담당
  const asSection = (no, title) => {
    out.push(heading(no, title))
    if (rows.length) {
      const W = [1000, 0, 1700, 1300]
      W[1] = WIDTH - W[0] - W[2] - W[3]
      const H = [lay.ah.week, lay.ah.task, lay.ah.who, '상태']
      out.push(table(W, [
        H.map((h, i) => cell(h, W[i], { bg: LABEL_BG, bold: true, align: AlignmentType.CENTER })),
        ...rows.map((r, i) => {
          const who = assign[i] || ''
          return [
            cell(r.week ? `${r.week}주차` : '-', W[0], { bg: LABEL_BG, bold: true, align: AlignmentType.CENTER }),
            cell(r.task, W[1]),
            cell(who || '-', W[2], { align: AlignmentType.CENTER, bold: !!who, color: who ? '1F1D2B' : '94A3B8' }),
            statusCell(r.status, W[3]),
          ]
        }),
      ], { headerFirst: true }))
    } else out.push(emptyNote('추진 일정이 아직 없어요.'))
  }

  // 역할 분담표
  const rrSection = (no, title) => {
    out.push(heading(no, title))
    if (rr.length && members.length) {
      const first = 1900
      const w = Math.floor((WIDTH - first) / members.length)
      const W = [first, ...members.map(() => w)]
      out.push(table(W, [
        [cell(lay.rh.task, W[0], { bg: LABEL_BG, bold: true, align: AlignmentType.CENTER }),
          ...members.map((m, j) => cell(m.name, W[j + 1], { bg: LABEL_BG, bold: true, align: AlignmentType.CENTER, size: 18 }))],
        ...rr.map((r) => [
          cell(r.task, W[0]),
          ...members.map((_, j) => cell((r.cells || [])[j] || '-', W[j + 1], { align: AlignmentType.CENTER, size: 19 })),
        ]),
      ], { headerFirst: true }))
    } else out.push(emptyNote(members.length ? '아직 역할 분담이 없어요.' : '담당자를 먼저 추가해 주세요.'))
  }

  // 소통 계획
  const cmSection = (no, title) => {
    out.push(heading(no, title))
    if (comm.length) {
      const W = [1700, 1800, 1800, 0]
      W[3] = WIDTH - W[0] - W[1] - W[2]
      const H = [lay.ch.kind, lay.ch.cycle, lay.ch.target, lay.ch.content]
      out.push(table(W, [
        H.map((h, i) => cell(h, W[i], { bg: LABEL_BG, bold: true, align: AlignmentType.CENTER })),
        ...comm.map((r) => [
          cell(r.kind || '-', W[0], { bold: true }),
          cell(r.cycle || '-', W[1]),
          cell(r.target || '-', W[2]),
          cell(r.content || '-', W[3]),
        ]),
      ], { headerFirst: true }))
    } else out.push(emptyNote('아직 소통 계획이 없어요.'))
  }

  lay.secs.forEach((s, i) => {
    const no = numLabel(lay.num, i)
    if (s.id === 'mem') memSection(no, s.t)
    else if (s.id === 'as') asSection(no, s.t)
    else if (s.id === 'rr') rrSection(no, s.t)
    else if (s.id === 'cm') cmSection(no, s.t)
    else out.push(heading(no, s.t), ...paras(s.x || ' '))   // 직접 만든 항목
  })
  return out
}

// ---------- 저장 ----------
const BUILDERS = { plan: planBody, analysis: analysisBody, schedule: scheduleBody, team: teamBody }
const SUFFIX = { plan: '', analysis: ' 현황 분석', schedule: ' 추진 일정', team: ' 담당자' }

// 파일 이름에 못 쓰는 글자는 빼요
const safeName = (s) => String(s || '').replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim()

// project: 기획서, kind: 'plan' | 'analysis' | 'schedule' | 'team'
export async function saveWord(project, kind = 'plan') {
  const p = project
  const build = BUILDERS[kind] || planBody
  const org = orgOf(p)
  const docNo = kind === 'analysis' ? anaDocNoOf(p) : kind === 'schedule' ? schDocNoOf(p)
    : kind === 'team' ? (org.team_doc_no || `PLANA-${(p.created_at || String(new Date().getFullYear())).slice(0, 4)}-${String(p.id || 0).padStart(4, '0')}-T`)
      : docNoOf(p)

  const footer = new Footer({
    children: [new Paragraph({
      tabStops: [{ type: TabStopType.RIGHT, position: WIDTH }],
      border: { top: { style: BorderStyle.SINGLE, size: 4, color: 'E5E7EB', space: 4 } },
      children: [
        run(`PLANA${org.company ? ` · ${org.company}` : ''}`, { size: 16, color: '9CA3AF' }),
        run(`\t${docNo}`, { size: 16, color: '9CA3AF' }),
      ],
    })],
  })

  const doc = new Document({
    title: p.idea || 'PLANA',
    creator: 'PLANA',
    styles: { default: { document: { run: { font: { ascii: FONT, hAnsi: FONT, eastAsia: FONT, cs: FONT }, size: 21 } } } },
    sections: [{
      properties: { page: { size: { width: PAGE_W, height: PAGE_H }, margin: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN } } },
      footers: { default: footer },
      children: build(p),
    }],
  })

  const blob = await Packer.toBlob(doc)
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${safeName(`${p.idea}${SUFFIX[kind] ?? ''}`) || 'PLANA'}.docx`
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}