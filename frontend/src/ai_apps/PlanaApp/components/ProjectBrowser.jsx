import { useState } from 'react'
import { useDispatch, setMenu } from '../store'

// 목록에서 한 번에 보여 주는 수 (카드: 가로 3개 × 3줄, 목록: 15줄)
const CARD_PAGE = 9
const LIST_PAGE = 15

// 정렬 방법
const SORTS = [
  { key: 'latest', label: '최신순' },
  { key: 'oldest', label: '오래된순' },
  { key: 'name', label: '이름순' },
]

const VIEW_KEY = 'plana_list_view'

// 검색용: 소문자로 바꾸고 공백을 없애요
const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, '')

// 검색에 쓰는 글 칸 (제목 + 기획서 내용)
const SEARCH_FIELDS = ['idea', 'overview', 'market_analysis', 'schedule', 'expected_effect']

// 개요 미리보기 글 (줄바꿈을 공백으로)
const previewOf = (h) => String(h.overview || '').replace(/\s+/g, ' ').trim()

// 검색한 글자를 노란색으로 표시해요
function Hl({ text, q }) {
  const t = String(text || '')
  const key = q.trim()
  if (!key) return t
  const lower = t.toLowerCase()
  const k = key.toLowerCase()
  const parts = []
  let i = 0
  while (i < t.length) {
    const at = lower.indexOf(k, i)
    if (at === -1) { parts.push(t.slice(i)); break }
    if (at > i) parts.push(t.slice(i, at))
    parts.push(<mark key={at} className="bg-amber-200 rounded-sm text-inherit">{t.slice(at, at + k.length)}</mark>)
    i = at + k.length
  }
  return <>{parts}</>
}

// 기획서 목록: 검색 · 정렬 · 카드/목록 보기
//  heading    : 제목 줄 왼쪽에 보여 줄 내용
//  onDelete   : 있으면 카드에 '삭제' 버튼을 보여줘요 (없으면 actionLabel 을 보여줘요)
//  actionLabel: 삭제 대신 보여 줄 글 (예: '분석 보기 →')
//  showNew    : true 면 '＋ 새로 만들기' 버튼을 보여줘요
//  empty      : 기획서가 하나도 없을 때 보여 줄 내용
export default function ProjectBrowser({
  heading, history, currentId, onOpen, onDelete, actionLabel = '', showNew = false, empty = null,
}) {
  const dispatch = useDispatch()
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState('latest')
  const [view, setView] = useState(() => {
    try { return localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'card' } catch { return 'card' }
  })
  const pageSize = view === 'list' ? LIST_PAGE : CARD_PAGE
  const [shown, setShown] = useState(pageSize)       // 지금 보여 주는 개수

  const changeView = (v) => {
    setView(v)
    setShown(v === 'list' ? LIST_PAGE : CARD_PAGE)
    try { localStorage.setItem(VIEW_KEY, v) } catch { /* 저장이 막혀 있어도 화면은 정상이에요 */ }
  }
  const changeQuery = (v) => { setQuery(v); setShown(pageSize) }
  const changeSort = (v) => { setSort(v); setShown(pageSize) }

  // 검색 → 정렬
  const key = norm(query)
  const rows = key
    ? history.filter((h) => norm(SEARCH_FIELDS.map((f) => h[f] || '').join(' ')).includes(key))
    : [...history]
  if (sort === 'oldest') rows.sort((a, b) => a.id - b.id)
  else if (sort === 'name') rows.sort((a, b) => String(a.idea).localeCompare(String(b.idea), 'ko'))
  else rows.sort((a, b) => b.id - a.id)

  const visible = rows.slice(0, shown)
  const rest = rows.length - visible.length      // 아직 안 보이는 개수

  // 세 칸 버튼 공통 모양
  const segWrap = 'inline-flex bg-white border border-[#e5e1d8] rounded-full p-0.5'
  const segBtn = (on) =>
    `whitespace-nowrap px-3 py-1 rounded-full text-[13px] font-bold transition ${on ? 'bg-indigo-600 text-white' : 'text-slate-500 hover:text-slate-800'}`

  return (
    <section>
      {/* 제목 줄: 제목 + 검색 + 정렬 + 보기 전환 (+ 새로 만들기) */}
      <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
        <div>{heading}</div>
        <div className="flex items-center gap-2 flex-wrap">
          {/* 검색 (알약 모양, 너비 352px) */}
          <div className="flex items-center gap-2 bg-white border border-[#e5e1d8] rounded-full px-3.5 py-1.5 w-[352px] max-w-full">
            <span className="text-sm text-slate-400">🔍</span>
            <input value={query} onChange={(e) => changeQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Escape' && changeQuery('')}
              placeholder="검색" aria-label="기획서 검색"
              className="flex-1 min-w-0 outline-none bg-transparent text-[13px]" />
            {query && (
              <button onClick={() => changeQuery('')} aria-label="검색 지우기"
                className="text-slate-400 hover:text-slate-700 text-xs leading-none">✕</button>
            )}
          </div>

          {/* 정렬: 세 칸 버튼 */}
          <div className={segWrap} role="group" aria-label="정렬">
            {SORTS.map((s) => (
              <button key={s.key} onClick={() => changeSort(s.key)} aria-pressed={sort === s.key}
                className={segBtn(sort === s.key)}>{s.label}</button>
            ))}
          </div>

          {/* 보기 전환: 카드 / 목록 */}
          <div className={segWrap} role="group" aria-label="보기 방식">
            <button onClick={() => changeView('card')} aria-label="카드로 보기" title="카드로 보기"
              aria-pressed={view === 'card'} className={segBtn(view === 'card')}>▦</button>
            <button onClick={() => changeView('list')} aria-label="목록으로 보기" title="목록으로 보기"
              aria-pressed={view === 'list'} className={segBtn(view === 'list')}>☰</button>
          </div>

          {showNew && (
            <button onClick={() => dispatch(setMenu('홈'))}
              className="whitespace-nowrap bg-indigo-600 text-white text-sm font-bold px-5 py-2 rounded-xl hover:bg-indigo-700 transition">＋ 새로 만들기</button>
          )}
        </div>
      </div>

      {history.length === 0 ? (
        empty
      ) : (
        <>
          {key && rows.length > 0 && (
            <p className="text-[12.5px] text-slate-500 mb-3 pl-1">
              “{query.trim()}” 검색 결과 {rows.length}개 · 제목과 내용에서 찾았어요
            </p>
          )}

          {rows.length === 0 ? (
            <div className="bg-white rounded-[24px] p-8 flex flex-col items-start gap-3">
              <p className="text-slate-600">“{query.trim()}”에 맞는 검색 결과가 없어요.</p>
              <button onClick={() => changeQuery('')}
                className="bg-[#1f1d2b] text-white text-sm font-bold px-5 py-2.5 rounded-xl">검색 지우기</button>
            </div>
          ) : view === 'card' ? (
            <div className="stagger grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {visible.map((h) => (
                <div key={h.id} role="button" tabIndex={0}
                  onClick={() => onOpen(h)}
                  onKeyDown={(e) => e.key === 'Enter' && onOpen(h)}
                  className={`lift cursor-pointer bg-white rounded-[24px] p-5 flex flex-col gap-1.5 ${currentId === h.id ? 'ring-2 ring-indigo-500' : ''}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-bold text-base min-w-0 truncate"><Hl text={h.idea} q={query} /></div>
                    {onDelete && (
                      <button onClick={(e) => { e.stopPropagation(); onDelete(h) }}
                        className="shrink-0 text-xs text-red-500 hover:bg-red-50 rounded-lg px-2 py-1 -mt-1 -mr-1">삭제</button>
                    )}
                  </div>
                  <div className="text-[11.5px] text-slate-400">{h.created_at ? `작성일 ${h.created_at}` : ' '}</div>
                  <p className="text-[12.5px] leading-relaxed text-slate-600 line-clamp-3">
                    <Hl text={previewOf(h)} q={query} />
                  </p>
                  {!onDelete && actionLabel && (
                    <div className="mt-1 text-[12.5px] font-bold text-indigo-600">{actionLabel}</div>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="stagger bg-white rounded-[24px] overflow-hidden">
              {visible.map((h) => (
                <div key={h.id} role="button" tabIndex={0}
                  onClick={() => onOpen(h)}
                  onKeyDown={(e) => e.key === 'Enter' && onOpen(h)}
                  className={`cursor-pointer flex items-center gap-4 px-5 py-3 border-t border-slate-100 first:border-t-0 hover:bg-indigo-50/40 ${currentId === h.id ? 'bg-indigo-50/60' : ''}`}>
                  <div className="w-40 sm:w-52 shrink-0 font-bold text-sm truncate"><Hl text={h.idea} q={query} /></div>
                  <div className="flex-1 min-w-0 hidden sm:block text-[12.5px] text-slate-500 truncate">
                    <Hl text={previewOf(h)} q={query} />
                  </div>
                  <div className="ml-auto shrink-0 text-xs text-slate-400">{h.created_at || ''}</div>
                  {onDelete ? (
                    <button onClick={(e) => { e.stopPropagation(); onDelete(h) }}
                      className="shrink-0 text-xs text-red-500 hover:bg-red-50 rounded-lg px-2 py-1">삭제</button>
                  ) : (
                    actionLabel && <span className="shrink-0 text-xs font-bold text-indigo-600">{actionLabel}</span>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* 더보기 / 접기 */}
          {rows.length > pageSize && (
            <div className="flex justify-center mt-5">
              {rest > 0 ? (
                <button onClick={() => setShown((n) => n + pageSize)}
                  className="bg-indigo-600 text-white text-sm font-bold px-8 py-2.5 rounded-xl hover:bg-indigo-700 transition">
                  더보기
                </button>
              ) : (
                <button onClick={() => setShown(pageSize)}
                  className="bg-indigo-600 text-white text-sm font-bold px-8 py-2.5 rounded-xl hover:bg-indigo-700 transition">
                  접기
                </button>
              )}
            </div>
          )}
        </>
      )}
    </section>
  )
}