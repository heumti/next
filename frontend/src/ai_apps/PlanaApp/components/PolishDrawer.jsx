import { useState, useEffect, useMemo } from 'react'
import apiClient from '../../../api/client'
import { errText } from '../utils'
import {
  METHODS, DOC_TYPES, buildDraft, buildEntries, pickItems, runPolish,
  diffWords, applyToDraft, searchProjects, markMatch,
} from '../polish'

// 오른쪽 아래 "AI 다듬기" 버튼 (AI Tutor 버튼 바로 위에 같은 크기로 떠 있어요)
export function PolishButton({ onClick }) {
  return (
    <button onClick={onClick}
      className="lift fixed bottom-[5.25rem] right-6 z-30 flex items-center gap-2 bg-[#1f1d2b] text-white rounded-full px-5 py-3 text-sm font-bold shadow-xl print:hidden">
      <span className="w-2 h-2 rounded-full bg-emerald-400" />
      AI 다듬기
    </button>
  )
}

const ALL_METHODS = METHODS.map((m) => m.id)

// 글 조각들을 이어서 보여줘요. hit 인 조각만 색을 칠해요
function Segs({ segs, hitClass }) {
  return (
    <>
      {segs.map((s, i) => (s.hit
        ? <mark key={i} className={`${hitClass} rounded px-0.5`}>{s.t}</mark>
        : <span key={i}>{s.t}</span>))}
    </>
  )
}

// 단계 제목 (번호 + 제목). 끝난 단계는 한 줄 요약과 "바꾸기"로 줄어들어요
function Step({ no, title, summary, onEdit, children }) {
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <span className="w-6 h-6 rounded-full bg-[#4f46e5] text-white text-xs font-black flex items-center justify-center shrink-0">{no}</span>
        <h3 className="font-bold text-sm text-slate-800 flex-1 min-w-0">{title}</h3>
        {summary && onEdit && (
          <button onClick={onEdit} className="text-xs text-[#4f46e5] font-bold hover:underline shrink-0">바꾸기</button>
        )}
      </div>
      {summary
        ? <p className="ml-8 text-sm text-slate-600 bg-[#eef2ff] rounded-xl px-3 py-2 truncate">{summary}</p>
        : <div className="ml-8">{children}</div>}
    </section>
  )
}

// 오른쪽에서 밀려 나오는 AI 다듬기 창
// onApply({ kind, project, draft, count }) : 다듬은 글이 들어간 초안을 부모에게 넘겨요 (저장은 부모 화면에서 해요)
export default function PolishDrawer({ open, onClose, onApply }) {
  const [projects, setProjects] = useState(null)     // null = 불러오는 중
  const [loadErr, setLoadErr] = useState('')
  const [kind, setKind] = useState(null)             // plan / analysis / schedule
  const [q, setQ] = useState('')
  const [proj, setProj] = useState(null)
  const [methods, setMethods] = useState(ALL_METHODS)
  const [picked, setPicked] = useState([])           // 고른 칸(entry) id
  const [phase, setPhase] = useState('pick')         // pick / loading / result
  const [results, setResults] = useState(null)       // { 칸이름: 다듬은 글 }
  const [accepted, setAccepted] = useState([])       // 적용하기로 한 칸 id
  const [runErr, setRunErr] = useState('')

  // 창을 열 때마다 처음 상태로 돌아가고, 기획서 목록을 새로 불러와요
  useEffect(() => {
    if (!open) return
    setKind(null); setQ(''); setProj(null); setMethods(ALL_METHODS); setPicked([])
    setPhase('pick'); setResults(null); setAccepted([]); setRunErr(''); setLoadErr('')
    setProjects(null)
    let alive = true
    apiClient.get('/api/plana/projects')
      .then((res) => { if (alive) setProjects(Array.isArray(res.data) ? res.data : []) })
      .catch((e) => { if (alive) { setProjects([]); setLoadErr(errText(e) || '기획서 목록을 불러오지 못했어요.') } })
    return () => { alive = false }
  }, [open])

  // Esc 키로 닫기
  useEffect(() => {
    if (!open) return
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  // 고른 기획서·문서로 초안과 "다듬을 칸 목록"을 만들어요
  const draft = useMemo(() => {
    if (!proj || !kind) return null
    try { return buildDraft(kind, proj) } catch { return null }
  }, [proj, kind])
  const entries = useMemo(() => (draft ? buildEntries(kind, draft) : []), [draft, kind])

  // 기획서를 고르면 칸은 전부 선택된 상태로 시작해요
  useEffect(() => { setPicked(entries.map((e) => e.id)) }, [entries])

  const found = useMemo(() => searchProjects(projects || [], q), [projects, q])

  if (!open) return null

  const kindInfo = DOC_TYPES.find((d) => d.id === kind)
  const allPicked = entries.length > 0 && picked.length === entries.length
  const somePicked = picked.length > 0 && !allPicked
  const canRun = !!proj && methods.length > 0 && picked.length > 0 && phase !== 'loading'

  const chooseKind = (id) => { setKind(id); setProj(null); setQ(''); setResults(null); setPhase('pick') }
  const toggleMethod = (id) => setMethods((m) => (m.includes(id) ? m.filter((x) => x !== id) : [...m, id]))
  const togglePick = (id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))
  const toggleAll = () => setPicked(allPicked ? [] : entries.map((e) => e.id))

  // 다듬기 시작 (다시 다듬기도 같아요)
  const run = async () => {
    if (!canRun) return
    setPhase('loading'); setRunErr(''); setAccepted([])
    try {
      const r = await runPolish(methods, pickItems(entries, picked))
      setResults(r)
      setPhase('result')
    } catch (e) {
      setRunErr(e.message || 'AI 다듬기에 실패했어요.')
      setPhase('pick')
    }
  }

  // 결과 화면에 보여줄 칸마다 "바뀐 글" 목록을 만들어요
  const cards = phase === 'result' && results
    ? entries.filter((e) => picked.includes(e.id)).map((e) => ({
        ...e,
        changed: e.items
          .filter((it) => typeof results[it.key] === 'string' && results[it.key] !== it.text)
          .map((it) => ({ ...it, after: results[it.key], diff: diffWords(it.text, results[it.key]) })),
      }))
    : []
  const withChange = cards.filter((c) => c.changed.length > 0)
  const noChange = cards.filter((c) => c.changed.length === 0)
  const changeCount = withChange.reduce((n, c) => n + c.changed.length, 0)

  // 적용: 고른 칸의 다듬은 글을 초안에 넣어 부모에게 넘기고 창을 닫아요
  const applyIds = (ids) => {
    const changes = {}
    let count = 0
    for (const c of withChange) {
      if (!ids.includes(c.id)) continue
      for (const it of c.changed) { changes[it.key] = it.after; count++ }
    }
    if (!count) return
    onApply({ kind, project: proj, draft: applyToDraft(kind, draft, changes), count })
    onClose()
  }
  const toggleAccept = (id) => setAccepted((a) => (a.includes(id) ? a.filter((x) => x !== id) : [...a, id]))
  const acceptedCount = withChange.filter((c) => accepted.includes(c.id)).reduce((n, c) => n + c.changed.length, 0)

  const methodNames = METHODS.filter((m) => methods.includes(m.id)).map((m) => m.label).join('·')

  return (
    <div className="fixed inset-0 z-40 print:hidden">
      {/* 뒤쪽 어두운 막: 누르면 닫혀요 */}
      <div className="fade-in absolute inset-0 bg-slate-900/30" onClick={onClose} />

      {/* 오른쪽에서 밀려 나오는 다듬기 창 */}
      <aside className="slide-in absolute right-0 top-0 h-full w-full sm:w-[26rem] bg-white rounded-l-3xl shadow-2xl flex flex-col p-5 gap-3">
        <div className="flex items-center justify-between">
          <h2 className="font-black text-lg flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-400" />AI 다듬기
          </h2>
          <button onClick={onClose} aria-label="닫기"
            className="w-9 h-9 rounded-full hover:bg-slate-100 text-slate-500 text-lg">✕</button>
        </div>

        <div className="flex-1 flex flex-col gap-4 overflow-y-auto pr-1">
          <div className="rounded-2xl px-4 py-3 text-sm bg-[#fef0c7]">
            맞춤법, 띄어쓰기, 문장을 다듬어 드려요. 순서대로 골라 주세요.
          </div>

          {phase !== 'result' && (
            <>
              {/* 1. 문서 고르기 */}
              <Step no={1} title="어떤 문서를 다듬을까요?"
                summary={kindInfo ? kindInfo.label : ''} onEdit={() => chooseKind(null)}>
                <div className="flex flex-col gap-2">
                  {DOC_TYPES.map((d) => (
                    <button key={d.id} onClick={() => chooseKind(d.id)}
                      className="text-left rounded-xl border border-[#c7d2fe] bg-white px-4 py-3 hover:bg-[#eef2ff] hover:border-[#a5b4fc]">
                      <div className="font-bold text-sm text-slate-800">{d.label}</div>
                      <div className="text-xs text-slate-500">{d.sub}</div>
                    </button>
                  ))}
                </div>
              </Step>

              {/* 2. 기획서 고르기 (검색) */}
              {kind && (
                <Step no={2} title="어떤 기획서일까요?"
                  summary={proj ? proj.idea : ''} onEdit={() => { setProj(null); setResults(null) }}>
                  <div className="flex flex-col gap-2">
                    <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="기획서 제목으로 찾기"
                      className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm outline-none focus:border-[#4f46e5]" />
                    {projects === null ? (
                      <p className="text-sm text-slate-500 py-2">기획서를 불러오는 중...</p>
                    ) : loadErr ? (
                      <p className="text-sm text-red-600 py-2">{loadErr}</p>
                    ) : projects.length === 0 ? (
                      <p className="text-sm text-slate-500 py-2">아직 만든 기획서가 없어요.</p>
                    ) : (
                      <>
                        <p className="text-xs text-slate-500">
                          {q.trim() ? `검색 결과 ${found.length}개 (총 ${projects.length}개 중)` : `총 ${projects.length}개`} · 최근순
                        </p>
                        <div className="flex flex-col gap-1 max-h-52 overflow-y-auto pr-1">
                          {found.length === 0 && <p className="text-sm text-slate-500 py-2">맞는 기획서가 없어요.</p>}
                          {found.map((p) => (
                            <button key={p.id} onClick={() => setProj(p)}
                              className="text-left rounded-xl border border-[#c7d2fe] bg-white px-3 py-2 hover:bg-[#eef2ff]">
                              <div className="text-sm font-bold text-slate-800 truncate">
                                <Segs segs={markMatch(p.idea || '', q)} hitClass="bg-[#fef0c7]" />
                              </div>
                              <div className="text-xs text-slate-500">{p.created_at || ''}</div>
                            </button>
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                </Step>
              )}

              {/* 3. 방법과 칸 고르기 */}
              {kind && proj && (
                <Step no={3} title="다듬을 방법과 칸">
                  <div className="flex flex-col gap-3">
                    <div className="flex flex-wrap gap-2">
                      {METHODS.map((m) => {
                        const on = methods.includes(m.id)
                        return (
                          <button key={m.id} onClick={() => toggleMethod(m.id)} aria-pressed={on}
                            className={`rounded-full px-3 py-1.5 text-xs font-bold border ${on ? 'bg-[#4f46e5] text-white border-[#4f46e5]' : 'bg-white text-slate-600 border-[#c7d2fe] hover:bg-[#eef2ff]'}`}>
                            {on ? '✓ ' : ''}{m.label}
                          </button>
                        )
                      })}
                    </div>

                    {entries.length === 0 ? (
                      <p className="text-sm text-slate-500">다듬을 글이 아직 없어요.</p>
                    ) : (
                      <div className="rounded-xl border border-[#c7d2fe] overflow-hidden">
                        <button onClick={toggleAll}
                          className="w-full flex items-center gap-2 bg-[#eef2ff] px-3 py-2 text-sm font-bold text-slate-800">
                          <Box on={allPicked} partial={somePicked} />
                          <span className="flex-1 text-left">전체 선택</span>
                          <span className="text-xs text-[#4f46e5]">{picked.length} / {entries.length} 선택</span>
                        </button>
                        {entries.map((e) => (
                          <button key={e.id} onClick={() => togglePick(e.id)}
                            className="w-full flex items-center gap-2 px-3 py-2 text-sm text-slate-700 border-t border-[#e0e7ff] hover:bg-[#f5f7ff]">
                            <Box on={picked.includes(e.id)} />
                            <span className="flex-1 text-left">{e.title}</span>
                          </button>
                        ))}
                      </div>
                    )}
                    {runErr && <p className="text-sm text-red-600">{runErr}</p>}
                  </div>
                </Step>
              )}
            </>
          )}

          {/* 결과 화면 */}
          {phase === 'result' && (
            <div className="flex flex-col gap-3">
              <div className="rounded-xl bg-[#eef2ff] px-3 py-2 text-sm text-slate-700">
                <div className="font-bold truncate">{kindInfo?.label} · {proj?.idea}</div>
                <div className="text-xs text-slate-500">{methodNames}</div>
              </div>

              <div className="flex items-center gap-2">
                <h3 className="font-black text-sm flex-1">수정 제안 {changeCount}곳</h3>
                {changeCount > 0 && (
                  <button onClick={() => applyIds(withChange.map((c) => c.id))}
                    className="rounded-full bg-[#4f46e5] text-white text-xs font-bold px-3 py-2 hover:bg-[#4338ca]">모두 적용</button>
                )}
                <button onClick={run}
                  className="rounded-full border border-[#c7d2fe] text-[#4f46e5] text-xs font-bold px-3 py-2 hover:bg-[#eef2ff]">다시 다듬기</button>
              </div>

              {withChange.map((c) => {
                const on = accepted.includes(c.id)
                return (
                  <div key={c.id} className={`rounded-2xl border p-3 flex flex-col gap-2 ${on ? 'border-[#4f46e5] bg-[#f5f7ff]' : 'border-[#c7d2fe] bg-white'}`}>
                    <div className="font-bold text-sm text-slate-800">{c.title}</div>
                    {c.changed.map((it) => (
                      <div key={it.key} className="flex flex-col gap-1">
                        {(c.items.length > 1 || c.changed.length > 1) && (
                          <span className="self-start text-[11px] font-bold text-[#4f46e5] bg-[#eef2ff] rounded-full px-2 py-0.5">{it.label}</span>
                        )}
                        <p className="text-xs text-slate-500 whitespace-pre-line break-words">
                          <Segs segs={it.diff.before} hitClass="bg-rose-100 text-rose-700" />
                        </p>
                        <p className="text-sm text-slate-800 whitespace-pre-line break-words">
                          <Segs segs={it.diff.after} hitClass="bg-emerald-100 text-emerald-800" />
                        </p>
                      </div>
                    ))}
                    <div className="flex justify-end">
                      <button onClick={() => toggleAccept(c.id)}
                        className={`rounded-full text-xs font-bold px-4 py-1.5 ${on ? 'bg-[#4f46e5] text-white' : 'border border-[#c7d2fe] text-[#4f46e5] hover:bg-[#eef2ff]'}`}>
                        {on ? '적용 ✓' : '적용'}
                      </button>
                    </div>
                  </div>
                )
              })}

              {noChange.map((c) => (
                <p key={c.id} className="text-sm text-slate-600">✅ {c.title} · 이상 없어요</p>
              ))}

              {changeCount === 0 && (
                <p className="text-sm text-slate-600">고칠 곳을 찾지 못했어요. 글이 이미 잘 다듬어져 있어요.</p>
              )}

              <p className="text-xs text-slate-500 leading-relaxed">
                AI가 고친 글은 꼭 한 번 확인해 주세요. 적용하면 수정 화면에 들어가고, <b>저장</b>을 눌러야 문서에 남아요.
              </p>
              <button onClick={() => { setPhase('pick'); setResults(null); setAccepted([]) }}
                className="self-start text-xs text-[#4f46e5] font-bold hover:underline">← 선택 바꾸기</button>
            </div>
          )}
        </div>

        {/* 아래 고정 버튼 */}
        {phase !== 'result' ? (
          <button onClick={run} disabled={!canRun}
            className="w-full rounded-xl bg-[#4f46e5] text-white font-bold py-3 hover:bg-[#4338ca] disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed">
            {phase === 'loading' ? '다듬는 중...' : '다듬기 시작'}
          </button>
        ) : (
          <button onClick={() => applyIds(accepted)} disabled={acceptedCount === 0}
            className="w-full rounded-xl bg-[#4f46e5] text-white font-bold py-3 hover:bg-[#4338ca] disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed">
            {acceptedCount > 0 ? `고른 ${acceptedCount}곳 적용하기` : '적용할 칸을 골라 주세요'}
          </button>
        )}
      </aside>
    </div>
  )
}

// 체크 상자 (전체 선택은 일부만 골랐을 때 "−" 로 보여요)
function Box({ on, partial }) {
  return (
    <span className={`w-5 h-5 rounded-md border flex items-center justify-center text-xs font-black shrink-0 ${on || partial ? 'bg-[#4f46e5] border-[#4f46e5] text-white' : 'bg-white border-[#a5b4fc] text-transparent'}`}>
      {partial ? '−' : '✓'}
    </span>
  )
}