import { useState, useEffect, useRef } from 'react'
import { useDispatch, useSelector, setMenu, setProject } from '../store'
import apiClient from '../../../api/client'
import { errText } from '../utils'
import { savePdf } from '../savepdf'
import { saveWord } from '../saveWord'
import TopNav from '../components/TopNav'
import PageFade from '../components/PageFade'
import TutorDrawer, { TutorButton } from '../components/TutorDrawer'
import PolishDrawer, { PolishButton } from '../components/PolishDrawer'
import PrintReport from '../components/PrintReport'
import DocumentSheet, {
  makeDraft, validateDraft, autoDocNo, docNoPayload, layoutPayload as planLayoutPayload, planApprovers, FIELDS,
} from '../components/DocumentSheet'
import { LIM, newLayId } from '../components/layoutKit'
import AnalysisSheet, {
  AnalysisPrint, makeAnalysisDraft, buildAnalysis, validateAnalysis, summaryPayload, autoAnaDocNo,
  layoutPayload as anaLayoutPayload,   // ←
} from '../components/AnalysisSheet'
import ScheduleSheet, {
  SchedulePrint, makeScheduleDraft, validateSchedule, buildScheduleText, statusList, endPayload, autoSchDocNo, layoutPayload,
} from '../components/ScheduleSheet'
import TeamSheet, { TeamPrint, makeTeamDraft, validateTeam, teamPayload } from '../components/TeamSheet'
import { MAX_PAGES } from '../components/paged'
import ProjectBrowser from '../components/ProjectBrowser'
import Home from './Home'

// 기획서가 아직 없을 때 보여주는 안내 상자
function NeedProject() {
  const dispatch = useDispatch()
  return (
    <div className="bg-white rounded-[28px] p-8 flex flex-col items-start gap-3">
      <p className="text-slate-600">아직 기획서가 없어요. 홈에서 주제를 골라 기획서를 만들어 주세요.</p>
      <button onClick={() => dispatch(setMenu('홈'))}
        className="bg-[#1f1d2b] text-white text-sm font-bold px-5 py-2.5 rounded-xl">홈으로 가기</button>
    </div>
  )
}

// AI Tutor 가 만든 글을 기획서 수정 내용(draft)에 끼워 넣어요. (저장은 안 해요)
//  성공하면 { draft, where }, 넣을 수 없으면 { error } 를 돌려줘요.
const MAX_BODY = 5000
function applyInsert(draft, pl) {
  const text = String(pl?.text || '').trim()
  if (!draft || !draft.layout || !text) return { error: '넣을 글이 없어요.' }
  const layout = { ...draft.layout, secs: [...draft.layout.secs] }
  const next = { ...draft, layout }
  const target = pl.target

  if (target === 'new') {
    if (layout.secs.length >= LIM.SECS) return { error: `항목이 이미 ${LIM.SECS}개예요. 항목을 하나 지운 뒤 다시 해 주세요.` }
    if (text.length > LIM.SEC_TEXT) return { error: `글이 ${LIM.SEC_TEXT}자보다 길어서 새 항목에 다 들어가지 않아요.` }
    const title = String(pl.title || 'AI Tutor 답변').trim().slice(0, LIM.SEC_TITLE) || 'AI Tutor 답변'
    layout.secs.push({ id: newLayId(), t: title, x: text })
    return { draft: next, where: `새 항목 '${title}'` }
  }

  const field = FIELDS.find((f) => f.key === target)
  if (!field) return { error: '넣을 곳을 찾지 못했어요.' }

  if (target === 'schedule') {
    // 일정 줄은 맨 아래에만 이어 붙여요 (줄 순서가 바뀌면 상태·담당이 어긋나요)
    const old = String(draft.schedule || '')
    const have = new Set(old.split('\n').map((l) => l.trim()).filter(Boolean))
    const add = text.split('\n').map((l) => l.trim()).filter((l) => l && !have.has(l))
    if (add.length === 0) return { error: '이미 일정에 들어 있는 내용이에요.' }
    const merged = (old.trimEnd() ? old.trimEnd() + '\n' : '') + add.join('\n')
    if (merged.length > MAX_BODY) return { error: `추진 일정이 ${MAX_BODY}자를 넘어서 넣을 수 없어요.` }
    next.schedule = merged
  } else {
    const old = String(draft[target] || '')
    const merged = (old.trimEnd() ? old.trimEnd() + '\n\n' : '') + text
    if (merged.length > MAX_BODY) return { error: `${field.title}이(가) ${MAX_BODY}자를 넘어서 넣을 수 없어요.` }
    next[target] = merged
  }

  // 그 항목을 문서에서 지워 둔 상태면, 글이 보이도록 다시 만들어요
  if (!layout.secs.some((x) => x.id === target)) {
    if (layout.secs.length >= LIM.SECS) return { error: `항목이 이미 ${LIM.SECS}개예요. 항목을 하나 지운 뒤 다시 해 주세요.` }
    layout.secs.push({ id: target, t: field.title })
  }
  return { draft: next, where: `'${field.title}'` }
}

// 추진 일정 수정 화면에 AI Tutor 의 일정 줄("N주차: 내용")을 맨 아래에 이어 붙여요
const MAX_SCH_ROWS = 60      // 일정 줄 수 최대 (서버와 같아요)
const MAX_SCH_TASK = 200     // 일정 한 줄 내용 최대 글자 수
function applyScheduleInsert(draft, pl) {
  if (!draft || !Array.isArray(draft.rows)) return { error: '일정 수정 화면이 아니에요.' }
  if (pl.target !== 'schedule') return { error: '추진 일정에는 일정 초안만 넣을 수 있어요.' }
  const keyOf = (w, t) => `${String(w || '').trim()}|${String(t || '').trim()}`
  const rows = draft.rows.filter((r, i) => !(draft.rows.length === 1 && i === 0 && !String(r.task || '').trim()))   // 빈 첫 줄은 비워 둔 칸이라 대신 채워요
  const have = new Set(rows.map((r) => keyOf(r.week, r.task)))
  const add = []
  String(pl.text || '').split('\n').forEach((raw, i) => {
    const line = raw.trim()
    if (!line) return
    const m = line.match(/^(\d{1,2})\s*주차\s*[:：]\s*(\S.*)$/)
    const week = m ? String(Number(m[1])) : ''
    const task = (m ? m[2] : line).trim().slice(0, MAX_SCH_TASK)
    const k = keyOf(week, task)
    if (have.has(k)) return
    have.add(k)
    add.push({ id: `ai${Date.now().toString(36)}${i}`, week, task, status: 'todo' })
  })
  if (add.length === 0) return { error: '이미 일정에 들어 있는 내용이에요.' }
  if (rows.length + add.length > MAX_SCH_ROWS) return { error: `일정은 ${MAX_SCH_ROWS}줄까지 쓸 수 있어요. 줄을 지운 뒤 다시 해 주세요.` }
  const next = { ...draft, rows: [...rows, ...add] }
  if (buildScheduleText(next).length > MAX_BODY) return { error: `추진 일정이 ${MAX_BODY}자를 넘어서 넣을 수 없어요.` }
  return { draft: next, where: `추진 일정(${add.length}줄 추가)` }
}

// 현황 분석 수정 화면에 AI Tutor 의 답변 글을 이어 붙여요 (네 칸으로 나뉜 분석이면 '시사점' 칸, 아니면 분석 글 맨 아래)
function applyAnalysisInsert(draft, pl) {
  if (!draft || typeof draft.structured !== 'boolean') return { error: '현황 분석 수정 화면이 아니에요.' }
  if (pl.target !== 'new') return { error: '현황 분석에는 질문 답변 글만 넣을 수 있어요.' }
  const text = String(pl.text || '').trim()
  if (!text) return { error: '넣을 글이 없어요.' }
  let next, where
  if (draft.structured) {
    const old = String(draft.parts['시사점'] || '').trim()
    const add = text.replace(/\s*\n\s*/g, ' ')
    next = { ...draft, parts: { ...draft.parts, 시사점: old ? `${old} ${add}` : add } }
    where = "현황 분석의 '시사점'"
  } else {
    const old = String(draft.whole || '').trimEnd()
    next = { ...draft, whole: old ? `${old}\n\n${text}` : text }
    where = '현황 분석'
  }
  if (buildAnalysis(next).length > MAX_BODY) return { error: `현황 분석이 ${MAX_BODY}자를 넘어서 넣을 수 없어요.` }
  return { draft: next, where }
}

// 메인 화면 (위쪽 메뉴 + 가운데 화면 + AI Tutor 서랍)
export default function Planner() {
  const dispatch = useDispatch()
  const { activeMenu, currentProject: p } = useSelector((s) => s.plana)
  const [loading, setLoading] = useState(false)
  const [history, setHistory] = useState([])
  const [tutorOpen, setTutorOpen] = useState(false)   // AI Tutor 서랍이 열려 있는지
  const [polishOpen, setPolishOpen] = useState(false) // AI 다듬기 서랍이 열려 있는지
  const [pending, setPending] = useState(null)        // AI 다듬기에서 적용한 내용 (화면을 옮긴 뒤 수정 상태로 넣어요)
  const [polishNote, setPolishNote] = useState('')     // 수정 화면 위에 보여주는 다듬기 안내
  const [saving, setSaving] = useState('')            // 파일을 만드는 중인지 ('' / 'pdf' / 'word')
  const [saveMenu, setSaveMenu] = useState(false)     // 저장 ▾ 목록이 펼쳐져 있는지
  const saveBox = useRef(null)                        // 저장 버튼 + 목록 (바깥을 누르면 닫으려고 써요)
  const [detail, setDetail] = useState(false)         // 기획 노트에서 기획서를 열어 보고 있는지 (false 면 목록)
  const [anaDetail, setAnaDetail] = useState(false)   // 현황 분석에서 기획서를 열어 보고 있는지 (false 면 목록)
  const [schDetail, setSchDetail] = useState(false)   // 추진 일정에서 기획서를 열어 보고 있는지 (false 면 목록)
  const [teamDetail, setTeamDetail] = useState(false) // 담당자에서 기획서를 열어 보고 있는지 (false 면 목록)

  // 문서 수정 (기획 노트, 현황 분석, 추진 일정이 같이 써요)
  const [editing, setEditing] = useState(false)       // 수정 상태인지
  const [draft, setDraft] = useState(null)            // 고치는 중인 내용 (제목·문서번호·작성일 포함)
  const [fieldErrs, setFieldErrs] = useState({})      // 칸별 빨간 안내
  const [saveErr, setSaveErr] = useState('')          // 서버가 알려 준 저장 실패 이유
  const [savingEdit, setSavingEdit] = useState(false) // 저장하는 중인지
  const [livePages, setLivePages] = useState(0)       // 수정 중인 문서가 지금 몇 장인지 (문서 화면이 알려 줘요)

  const isAnalysis = activeMenu === '시장 분석'
  const isSchedule = activeMenu === '일정 관리'
  const isTeam = activeMenu === '팀원 관리'

  const loadHistory = async () => {
    try {
      const res = await apiClient.get('/api/plana/projects')
      setHistory(res.data)
    } catch {
      /* 서버가 꺼져 있으면 목록만 비워 둠 */
    }
  }

  useEffect(() => { loadHistory() }, [])

  // 메뉴를 떠나면 다음에 들어올 때는 목록부터 보여요
  useEffect(() => {
    if (activeMenu !== '기획서 생성') setDetail(false)
    if (activeMenu !== '시장 분석') setAnaDetail(false)
    if (activeMenu !== '일정 관리') setSchDetail(false)
    if (activeMenu !== '팀원 관리') setTeamDetail(false)
  }, [activeMenu])

  // 다른 기획서를 열거나 화면을 떠나면 수정 상태는 끝내요
  useEffect(() => {
    setEditing(false)
    setDraft(null)
    setFieldErrs({})
    setSaveErr('')
    setLivePages(0)
    setPolishNote('')
    setSaveMenu(false)
  }, [activeMenu, detail, anaDetail, schDetail, teamDetail, p?.id])

  // 저장 ▾ 목록: 바깥을 누르거나 Esc 를 누르면 닫혀요
  useEffect(() => {
    if (!saveMenu) return
    const onDown = (e) => { if (saveBox.current && !saveBox.current.contains(e.target)) setSaveMenu(false) }
    const onKey = (e) => { if (e.key === 'Escape') setSaveMenu(false) }
    document.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [saveMenu])

  // AI 다듬기·AI Tutor 에서 넣은 내용을 수정 상태로 넣어요.
  // (위의 '수정 끝내기' 보다 꼭 뒤에 있어야 해요. 화면을 옮긴 뒤에만 넣어요)
  useEffect(() => {
    if (!pending) return
    const menuOf = { plan: '기획서 생성', analysis: '시장 분석', schedule: '일정 관리' }[pending.kind]
    const opened = pending.kind === 'analysis' ? anaDetail : pending.kind === 'schedule' ? schDetail : detail
    if (activeMenu !== menuOf || !opened || p?.id !== pending.id) return
    setDraft(pending.draft)
    setFieldErrs({})
    setSaveErr('')
    setLivePages(0)
    setEditing(true)
    setPolishNote(pending.note || `AI 다듬기로 ${pending.count}곳이 바뀌었어요. 내용을 확인하고 위의 저장을 눌러 주세요.`)
    setPending(null)
  })

  // text: 기획할 업무 요청 내용
  const generate = async (text) => {
    if (!text.trim() || loading) return
    setLoading(true)
    try {
      const res = await apiClient.post('/api/plana/projects/generate', { idea: text })
      dispatch(setProject(res.data))
      setDetail(true)                          // 방금 만든 기획서는 바로 열어 보여줘요
      dispatch(setMenu('기획서 생성'))
      loadHistory()
    } catch {
      alert('기획서를 만들지 못했어요. 백엔드(uvicorn)가 켜져 있는지 확인해 주세요.')
    }
    setLoading(false)
  }

  // 기획서를 눌러서 열기 (홈의 최근 프로젝트, 목록 카드 모두)
  const openProject = (h) => {
    dispatch(setProject(h))
    setDetail(true)
    dispatch(setMenu('기획서 생성'))
  }

  // 현황 분석에서 기획서를 골랐을 때
  const openAnalysis = (h) => {
    dispatch(setProject(h))
    setAnaDetail(true)
  }

  // 추진 일정에서 기획서를 골랐을 때
  const openSchedule = (h) => {
    dispatch(setProject(h))
    setSchDetail(true)
  }

  // 담당자에서 기획서를 골랐을 때
  const openTeam = (h) => {
    dispatch(setProject(h))
    setTeamDetail(true)
  }

  // ---------- 문서 수정 ----------
  const startEdit = () => {
    if (!p) return
    setSaveMenu(false)
    if (isAnalysis) setDraft(makeAnalysisDraft(p))
    else if (isSchedule) setDraft(makeScheduleDraft(p))
    else if (isTeam) setDraft(makeTeamDraft(p))
    else setDraft(makeDraft(p))
    setFieldErrs({})
    setSaveErr('')
    setEditing(true)
  }

  const cancelEdit = () => {
    setEditing(false)
    setDraft(null)
    setFieldErrs({})
    setSaveErr('')
    setLivePages(0)
    setPolishNote('')
  }

  // AI Tutor 와 AI 다듬기 서랍은 하나만 열어요
  const openTutor = () => { setPolishOpen(false); setTutorOpen(true) }
  const openPolish = () => { setTutorOpen(false); setPolishOpen(true) }

  // 수정 화면의 "✨ AI에게 물어보기" 를 누르면 AI Tutor 서랍을 열어 줘요 (뭘 도와줄지는 서랍이 정해요)
  useEffect(() => {
    const onAsk = () => { setPolishOpen(false); setTutorOpen(true) }
    window.addEventListener('plana:ask-ai', onAsk)
    return () => window.removeEventListener('plana:ask-ai', onAsk)
  }, [])

  // AI 다듬기에서 '적용'을 눌렀을 때: 그 문서를 열고, 다듬은 글이 들어간 수정 화면으로 보내요 (저장은 안 해요)
  const applyPolish = ({ kind, project, draft: newDraft, count }) => {
    if (editing && !window.confirm('수정 중인 내용이 저장되지 않아요. 다듬은 내용으로 바꿀까요?')) return
    dispatch(setProject(project))
    dispatch(setMenu(kind === 'analysis' ? '시장 분석' : kind === 'schedule' ? '일정 관리' : '기획서 생성'))
    setDetail(kind === 'plan')
    setAnaDetail(kind === 'analysis')
    setSchDetail(kind === 'schedule')
    setTeamDetail(false)
    setPending({ id: project.id, kind, draft: newDraft, count })
  }

  // AI Tutor 에서 '수정 화면에 넣기'를 눌렀을 때: 지금 보던 문서의 수정 화면에 글을 넣어 둬요 (저장은 사용자가 해요)
  //  추진 일정을 보던 중 일정 초안 → 추진 일정, 현황 분석을 보던 중 답변 글 → 현황 분석, 그 밖에는 기획서
  //  넣었으면 true, 못 넣었으면 false (서랍이 글을 복사해 줘요)
  const insertFromTutor = (pl) => {
    if (!p) return false
    const kind = pl.target === 'schedule' && activeMenu === '일정 관리' ? 'schedule'
      : pl.target === 'new' && activeMenu === '시장 분석' ? 'analysis' : 'plan'
    const menu = { plan: '기획서 생성', analysis: '시장 분석', schedule: '일정 관리' }[kind]
    const label = { plan: '기획서', analysis: '현황 분석', schedule: '추진 일정' }[kind]
    const opened = kind === 'analysis' ? anaDetail : kind === 'schedule' ? schDetail : detail
    const editingNow = activeMenu === menu && opened && editing && !!draft
    if (!editingNow && editing && !window.confirm(`수정 중인 내용이 저장되지 않아요. ${label} 수정 화면으로 옮길까요?`)) return false
    const base = editingNow ? draft
      : kind === 'analysis' ? makeAnalysisDraft(p) : kind === 'schedule' ? makeScheduleDraft(p) : makeDraft(p)
    const r = kind === 'analysis' ? applyAnalysisInsert(base, pl)
      : kind === 'schedule' ? applyScheduleInsert(base, pl) : applyInsert(base, pl)
    if (r.error) { alert(r.error); return false }
    const note = `AI Tutor 글이 ${r.where}에 들어갔어요. 내용을 확인하고 위의 저장을 눌러 주세요.`
    if (editingNow) {
      setDraft(r.draft)
      setPolishNote(note)
    } else {
      setSaveMenu(false)
      setDetail(kind === 'plan')
      setAnaDetail(kind === 'analysis')
      setSchDetail(kind === 'schedule')
      setTeamDetail(false)
      dispatch(setMenu(menu))
      setPending({ id: p.id, kind, draft: r.draft, count: 1, note })
    }
    setTutorOpen(false)
    return true
  }

  // 저장 한 번으로 문서를 저장해요. 하나라도 틀리면 아무것도 저장하지 않아요.
  const saveAll = async () => {
    if (!p || !draft || savingEdit) return
    let found
    if (isAnalysis) found = validateAnalysis(draft)
    else if (isSchedule) found = validateSchedule(draft)
    else if (isTeam) found = validateTeam(draft)
    else found = validateDraft(draft)
    const errs = { ...found }
    if (livePages > MAX_PAGES) {
      errs.total = `문서가 ${livePages}장이에요. 최대 ${MAX_PAGES}장까지 저장할 수 있어요. 글을 줄여 주세요.`
    }
    setFieldErrs(errs)
    setSaveErr('')
    if (Object.keys(errs).length > 0) return
    setSavingEdit(true)
    try {
      let body
      if (isAnalysis) {
        // 현황 분석: 제목·문서번호·작성일·작성부서·작성자·핵심 요약·분석 글을 바꾸고, 나머지는 지금 기획서 내용 그대로 보내요
        const base = makeDraft(p)
        body = {
          title: draft.title.trim(),
          ana_doc_no: docNoPayload(draft.doc_no, autoAnaDocNo(p)),
          written: draft.written,
          company: base.company, dept: draft.dept, author: draft.author,
          approvers: base.approvers,
          overview: base.overview, market_analysis: buildAnalysis(draft),
          schedule: base.schedule, expected_effect: base.expected_effect,
          summary: summaryPayload(p, draft),
          layouts: { ana: anaLayoutPayload(draft, p) },   // ← 항목 이름·순서·번호 모양·결재란·정보표 (기본 모양이면 빈 {})
        }
      } else if (isSchedule) {
        // 추진 일정: 제목·문서번호·작성일·회사명·작성부서·작성자·일정 줄·시작일·종료일·줄별 상태·문서 모양만 보내요
        body = {
          title: draft.title.trim(),
          sch_doc_no: docNoPayload(draft.doc_no, autoSchDocNo(p)),
          written: draft.written,
          company: draft.company, dept: draft.dept, author: draft.author,
          schedule: buildScheduleText(draft),
          sch_start: draft.start,
          sch_end: endPayload(draft),
          sch_status: statusList(draft),
          layouts: { sch: layoutPayload(draft) },   // 항목 이름·순서·번호 모양·결재란·정보표 (기본 모양이면 빈 {})
        }
      } else if (isTeam) {
        // 담당자: 제목·문서번호·작성일·작성부서·작성자·명단·일정별 담당·역할 분담표·소통 계획만 보내요
        body = teamPayload(p, draft)
      } else {
        body = {
          title: draft.title.trim(),
          doc_no: docNoPayload(draft.doc_no, autoDocNo(p)),
          written: draft.written,
          company: draft.company, dept: draft.dept, author: draft.author,
          approvers: planApprovers(draft),            // 결재란 직책 (결재란을 지워도 기존 직책은 남겨 둬요)
          overview: draft.overview, market_analysis: draft.market_analysis,
          schedule: draft.schedule, expected_effect: draft.expected_effect,
          layouts: { plan: planLayoutPayload(draft, p) },   // 항목 이름·순서·번호 모양·결재란·정보표 (기본 모양이면 빈 {})
        }
      }
      const res = await apiClient.put(`/api/plana/projects/${p.id}`, body)
      dispatch(setProject(res.data))   // 화면의 기획서를 저장된 내용으로 바꿔요 (PDF, 인쇄도 같이 바뀌어요)
      loadHistory()
      setEditing(false)
      setDraft(null)
      setLivePages(0)
      setPolishNote('')
    } catch (err) {
      setSaveErr(errText(err))
    }
    setSavingEdit(false)
  }

  // 수정 중 단축키: Ctrl + Enter 저장, Esc 취소
  useEffect(() => {
    if (!editing) return
    const onKey = (e) => {
      if (tutorOpen || polishOpen) return   // 서랍이 열려 있을 땐 서랍이 Esc 를 써요
      if (e.key === 'Escape') {
        cancelEdit()
      } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault()
        saveAll()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // 목록으로 돌아가기 (수정 중이면 한 번 물어봐요)
  const backToList = () => {
    if (editing && !window.confirm('수정 중인 내용이 저장되지 않아요. 목록으로 갈까요?')) return
    if (isAnalysis) setAnaDetail(false)
    else if (isSchedule) setSchDetail(false)
    else if (isTeam) setTeamDetail(false)
    else setDetail(false)
  }

  // 기획서 삭제: 확인창 → 서버에서 삭제 → 목록 새로고침
  const deleteProject = async (target) => {
    if (!window.confirm(`'${target.idea}' 기획서를 삭제할까요?\n삭제하면 되돌릴 수 없어요.`)) return
    try {
      await apiClient.delete(`/api/plana/projects/${target.id}`)
      if (p && p.id === target.id) {
        dispatch(setProject(null))     // 지금 보고 있던 기획서면 화면에서도 비움
        if (detail || anaDetail || schDetail || teamDetail) {   // 열어 보던 기획서를 지웠다면 홈으로, 목록에서 지웠다면 목록에 그대로 있어요
          setDetail(false)
          setAnaDetail(false)
          setSchDetail(false)
          setTeamDetail(false)
          dispatch(setMenu('홈'))
        }
      }
      loadHistory()
    } catch {
      alert('삭제하지 못했어요. 백엔드가 켜져 있는지 확인해 주세요.')
    }
  }

  // PDF 파일로 바로 저장 (다운로드)
  const downloadPdf = async () => {
    if (!p || saving) return
    setSaveMenu(false)
    setSaving('pdf')
    try {
      // 현황 분석·추진 일정·담당자에서는 파일 이름 뒤에 문서 종류가 붙어요
      let target = p
      if (isAnalysis) target = { ...p, idea: `${p.idea} 현황 분석` }
      else if (isSchedule) target = { ...p, idea: `${p.idea} 추진 일정` }
      else if (isTeam) target = { ...p, idea: `${p.idea} 담당자` }
      await savePdf(target)
    } catch (e) {
      console.error(e)
      alert('PDF를 저장하지 못했어요. 잠시 뒤 다시 시도하거나 "인쇄" 버튼을 써 주세요.')
    }
    setSaving('')
  }

  // Word 파일로 저장 (다운로드). 지금 보고 있는 문서 종류에 맞게 만들어요
  const downloadWord = async () => {
    if (!p || saving) return
    setSaveMenu(false)
    setSaving('word')
    try {
      const kind = isAnalysis ? 'analysis' : isSchedule ? 'schedule' : isTeam ? 'team' : 'plan'
      await saveWord(p, kind)
    } catch (e) {
      console.error(e)
      alert('Word 파일을 저장하지 못했어요. 잠시 뒤 다시 시도하거나 "PDF"로 저장해 주세요.')
    }
    setSaving('')
  }

  const off = 'opacity-40 cursor-not-allowed pointer-events-none'

  // 문서 한 장 화면 (기획 노트, 현황 분석, 추진 일정, 담당자가 같은 모양을 써요)
  //  sheet: 가운데 문서
  const renderSheetPage = (sheet) => (
    <section>
      <div className="flex justify-between items-center gap-3 mb-4 flex-wrap">
        {/* ← 목록 + 제목 (제목은 문서 안에서 고쳐요) */}
        <div className="flex items-center gap-3 min-w-0">
          <button onClick={backToList}
            className="shrink-0 bg-indigo-600 text-white text-sm font-bold px-4 py-2 rounded-xl hover:bg-indigo-700 transition">
            ← 목록
          </button>
          <h2 className="font-black text-2xl min-w-0 truncate">{p.idea}</h2>
        </div>

        {/* 버튼 줄: 보기 상태 / 수정 상태 */}
        <div className="flex gap-2 shrink-0">
          {editing ? (
            <>
              <button onClick={cancelEdit} disabled={savingEdit}
                className="bg-white border border-slate-300 text-slate-700 text-sm font-bold px-5 py-2.5 rounded-xl hover:bg-slate-50">취소</button>
              <button onClick={saveAll} disabled={savingEdit}
                className="bg-indigo-600 text-white text-sm font-bold px-6 py-2.5 rounded-xl hover:bg-indigo-700 transition disabled:opacity-60">
                {savingEdit ? '저장 중...' : '저장'}
              </button>
            </>
          ) : (
            <button onClick={startEdit}
              className="bg-white border-2 border-indigo-600 text-indigo-600 text-sm font-bold px-5 py-2.5 rounded-xl hover:bg-indigo-50">✎ 수정</button>
          )}
          {/* 저장 ▾ : 누르면 PDF / Word 중에서 골라요 (수정 중에는 숨겨요) */}
          {!editing && (
            <div ref={saveBox} className="relative">
              <button onClick={() => setSaveMenu((o) => !o)} disabled={!!saving}
                aria-haspopup="menu" aria-expanded={saveMenu}
                className="bg-indigo-600 text-white text-sm font-bold px-6 py-2.5 rounded-xl hover:bg-indigo-700 transition disabled:opacity-60">
                {saving === 'pdf' ? 'PDF 저장 중...' : saving === 'word' ? 'Word 저장 중...' : (
                  <>저장 <span className="text-[11px] ml-1">{saveMenu ? '▴' : '▾'}</span></>
                )}
              </button>
              {saveMenu && (
                <div role="menu" className="absolute top-full left-0 right-0 mt-1.5 z-20 bg-white border border-slate-200 rounded-2xl shadow-xl p-1.5">
                  <button role="menuitem" onClick={downloadPdf}
                    className="block w-full text-left px-3.5 py-2.5 rounded-lg text-sm font-bold text-slate-700 hover:bg-indigo-50 hover:text-indigo-800">PDF</button>
                  <button role="menuitem" onClick={downloadWord}
                    className="block w-full text-left px-3.5 py-2.5 rounded-lg text-sm font-bold text-slate-700 hover:bg-indigo-50 hover:text-indigo-800">Word</button>
                </div>
              )}
            </div>
          )}
          <button onClick={() => window.print()} disabled={editing}
            className={`bg-white border border-slate-300 text-slate-700 text-sm font-bold px-5 py-2.5 rounded-xl hover:bg-slate-50 ${editing ? off : ''}`}>인쇄</button>
          <button onClick={() => deleteProject(p)} disabled={editing}
            className={`bg-white border border-red-200 text-red-600 text-sm font-bold px-5 py-2.5 rounded-xl hover:bg-red-50 ${editing ? off : ''}`}>삭제</button>
        </div>
      </div>

      {/* 수정 중 안내 */}
      {editing && (
        <div className="bg-indigo-50 border border-indigo-200 rounded-2xl px-4 py-2.5 mb-3 flex items-center justify-between gap-3 flex-wrap">
          <span className="text-sm font-bold text-indigo-900">수정 중 · 제목과 내용을 한꺼번에 고치고, 위의 저장을 한 번만 누르세요</span>
          <span className="text-xs text-slate-500">Ctrl + Enter 저장 · Esc 취소</span>
        </div>
      )}

      {/* AI 다듬기·AI Tutor 로 바뀐 곳 안내 */}
      {editing && polishNote && (
        <div className="bg-[#eef2ff] border border-[#c7d2fe] text-indigo-900 rounded-2xl px-4 py-2.5 mb-3 text-sm font-bold">
          ✨ {polishNote}
        </div>
      )}

      {/* 저장하지 못했을 때 이유 */}
      {editing && (saveErr || Object.keys(fieldErrs).length > 0) && (
        <div className="bg-red-50 border border-red-200 text-red-700 rounded-2xl px-4 py-2.5 mb-3 text-sm">
          {saveErr || fieldErrs.total || '빨간 글씨로 표시된 칸을 고친 뒤 다시 저장해 주세요.'}
        </div>
      )}

      {/* 문서 한 장 (기획서가 바뀌면 새로 시작하도록 key 에 번호를 넣어요) */}
      <div key={p.id} className="stagger">{sheet}</div>
    </section>
  )

  return (
    <>
      {/* 화면 전체 (인쇄할 때는 숨기고 PrintReport 만 보여줘요) */}
      <div className="min-h-screen bg-[#efece6] text-[#1f1d2b] print:hidden">
        <div className="max-w-7xl mx-auto p-5 flex flex-col gap-5">
          <TopNav />

          {/* 메뉴를 옮길 때마다 아래에서 살짝 올라오며 나타나요 */}
          <PageFade id={activeMenu + (detail ? ':detail' : '') + (anaDetail ? ':ana' : '') + (schDetail ? ':sch' : '') + (teamDetail ? ':team' : '')}>
            {activeMenu === '홈' && (
              <Home project={p} history={history} loading={loading}
                onGenerate={generate} onOpen={openProject} onDelete={deleteProject}
                onOpenTutor={openTutor} />
            )}

            {activeMenu === '기획서 생성' && (
              detail && p ? (
                renderSheetPage(
                  <DocumentSheet project={p} editing={editing} draft={draft}
                    setDraft={setDraft} errors={fieldErrs} onPageCount={setLivePages} />)
              ) : (
                <ProjectBrowser
                  heading={<h2 className="font-black text-2xl">기획 노트</h2>}
                  history={history} currentId={p?.id}
                  onOpen={openProject} onDelete={deleteProject}
                  showNew empty={<NeedProject />} />
              )
            )}

            {activeMenu === '시장 분석' && (
              anaDetail && p ? (
                renderSheetPage(
                  <AnalysisSheet project={p} editing={editing} draft={draft}
                    setDraft={setDraft} errors={fieldErrs} onPageCount={setLivePages} />)
              ) : (
                <ProjectBrowser
                  heading={<h2 className="font-black text-2xl">현황 분석</h2>}
                  history={history} currentId={p?.id}
                  onOpen={openAnalysis} actionLabel="분석 보기 →"
                  empty={<NeedProject />} />
              )
            )}

            {activeMenu === '일정 관리' && (
              schDetail && p ? (
                renderSheetPage(
                  <ScheduleSheet project={p} editing={editing} draft={draft}
                    setDraft={setDraft} errors={fieldErrs} onPageCount={setLivePages} />)
              ) : (
                <ProjectBrowser
                  heading={<h2 className="font-black text-2xl">추진 일정</h2>}
                  history={history} currentId={p?.id}
                  onOpen={openSchedule} actionLabel="일정 보기 →"
                  empty={<NeedProject />} />
              )
            )}

            {activeMenu === '팀원 관리' && (
              teamDetail && p ? (
                renderSheetPage(
                  <TeamSheet project={p} editing={editing} draft={draft}
                    setDraft={setDraft} errors={fieldErrs} onPageCount={setLivePages} />)
              ) : (
                <ProjectBrowser
                  heading={<h2 className="font-black text-2xl">담당자</h2>}
                  history={history} currentId={p?.id}
                  onOpen={openTeam} actionLabel="담당자 보기 →"
                  empty={<NeedProject />} />
              )
            )}
          </PageFade>
        </div>

        {/* 홈에는 AI Tutor 타일이 있어서, 다른 화면에서만 떠 있는 버튼을 보여줘요 */}
        {activeMenu !== '홈' && <TutorButton onClick={openTutor} />}
        {activeMenu !== '홈' && <PolishButton onClick={openPolish} />}
        <TutorDrawer open={tutorOpen} onClose={() => setTutorOpen(false)} onChanged={loadHistory} onInsert={insertFromTutor} />
        <PolishDrawer open={polishOpen} onClose={() => setPolishOpen(false)} onApply={applyPolish} />
      </div>

      {/* PDF 저장·인쇄에 쓰는 문서 (평소에는 화면 밖에 있어요). 메뉴에 맞는 문서가 나가요 */}
      {isAnalysis ? <AnalysisPrint project={p} /> : isSchedule ? <SchedulePrint project={p} /> : isTeam ? <TeamPrint project={p} /> : <PrintReport project={p} />}
    </>
  )
}