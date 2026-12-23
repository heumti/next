import { useState, useEffect, useLayoutEffect, useRef } from 'react'

// A4 한 장 크기 (px) 와 안쪽 여백
export const PAGE_W = 794
export const PAGE_H = 1120
const PAD_X = 56
const PAD_T = 52
const PAD_B = 72
export const BODY_W = PAGE_W - PAD_X * 2   // 글이 들어가는 너비
export const BODY_H = PAGE_H - PAD_T - PAD_B // 글이 들어가는 높이
export const MAX_PAGES = 5                  // 최대 장 수

// 글을 줄바꿈 단위 문단으로 나눠요 (장 사이에서 나누는 건 아래 layout 이 줄 단위로 해요)
export function chunkText(text, max = 1000000) {
  const out = []
  for (const raw of String(text || '').split('\n')) {
    const line = raw.trim()
    if (!line) continue
    if (line.length <= max) { out.push(line); continue }
    let cur = ''
    for (let s of line.split(/(?<=[.。!?])\s+/)) {
      while (s.length > max) {
        if (cur) { out.push(cur); cur = '' }
        out.push(s.slice(0, max))
        s = s.slice(max)
      }
      if (cur && (cur + ' ' + s).length > max) { out.push(cur); cur = s }
      else cur = cur ? cur + ' ' + s : s
    }
    if (cur) out.push(cur)
  }
  return out
}

// 문단이 화면에서 몇 번째 글자에서 줄이 바뀌는지 알아내요 (각 줄이 시작하는 글자 번호 목록)
function lineStarts(p) {
  const node = p.firstChild
  if (!node || node.nodeType !== 3) return [0]
  const range = document.createRange()
  const starts = [0]
  let top = null
  for (let k = 0; k < node.length; k += 1) {
    range.setStart(node, k)
    range.setEnd(node, k + 1)
    const r = range.getClientRects()[0]
    if (!r || r.height === 0) continue
    if (top === null) { top = r.top; continue }
    if (r.top - top > 3) { starts.push(k); top = r.top }
  }
  return starts
}

// 블록 높이를 바탕으로 장을 나눠요. 한 장은 [{ i: 블록번호, s: 시작글자, e: 끝글자 }, ...]
//  - 글 블록(render 가 있는 블록)은 줄 단위로 나눠서 장 아래까지 꽉 채워요
//  - 문단이 나뉠 때 장 위·아래에 한 줄만 남지 않게 최소 2줄을 지켜요
//  - 항목 제목이 붙은 첫 블록은 제목 아래에 글 3줄(또는 keep 개수의 줄)이 같이 있어야 해요
function layout(kids, blocks) {
  const result = []
  let cur = []
  let used = 0
  const flush = () => { if (cur.length) result.push(cur); cur = []; used = 0 }
  const hs = kids.map((el) => el.getBoundingClientRect().height)

  for (let i = 0; i < blocks.length && i < kids.length; i += 1) {
    const b = blocks[i]
    const h = hs[i]

    // 줄로 나눌 수 없는 블록 (표 한 줄, 일정 한 줄, 머리글 등)
    if (!b.render) {
      let need = h
      if (b.keep) {
        for (let j = 1; j <= b.keep && i + j < blocks.length; j += 1) {
          if (blocks[i + j].group !== b.group) break
          need += hs[i + j]
        }
      }
      if (cur.length && used + need > BODY_H) flush()
      cur.push({ i })
      used += h
      continue
    }

    // 줄로 나눌 수 있는 글 블록
    const len = b.text.length
    if (used + h <= BODY_H) { cur.push({ i, s: 0, e: len }); used += h; continue }

    const pEl = kids[i].querySelector('[data-split]')
    const starts = pEl ? lineStarts(pEl) : [0]
    const n = starts.length
    const { lh, pad } = b
    const over = Math.max(0, h - n * lh - pad)   // 제목 등 글 위에 붙는 높이
    let line = 0
    while (line < n) {
      const first = line === 0
      const ov = first ? over : 0
      const remain = n - line
      if (ov + remain * lh + pad <= BODY_H - used) {
        cur.push({ i, s: starts[line], e: len })
        used += ov + remain * lh + pad
        break
      }
      const minK = first && b.lead ? 3 : 2
      let k = Math.floor((BODY_H - used - ov - pad) / lh)
      if (k > remain - 2) k = remain - 2
      if (k < minK) {
        if (cur.length) { flush(); continue }       // 이 장에는 안 들어가요 → 다음 장 맨 위에서 다시
        k = Math.max(1, Math.min(remain, Math.floor((BODY_H - ov - pad) / lh)))
      }
      const end = line + k >= n ? len : starts[line + k]
      cur.push({ i, s: starts[line], e: end })
      used += ov + k * lh + pad
      flush()
      line += k
    }
  }
  flush()
  if (!result.length) result.push([])
  return result
}

// 블록을 화면 밖에 그려서 높이를 재고 장을 나눠요
//  blocks: [{ key, sig, group, node } 또는 { key, sig, group, text, lh, pad, lead, render }]
function usePages(blocks) {
  const boxRef = useRef(null)
  const [pages, setPages] = useState(() => [blocks.map((_, i) => ({ i }))])
  const sig = blocks.map((b) => b.key + b.sig).join('\u0001')

  const measure = () => {
    const box = boxRef.current
    if (!box) return
    const result = layout(Array.from(box.children), blocks)
    setPages((prev) => (JSON.stringify(prev) === JSON.stringify(result) ? prev : result))
  }

  useLayoutEffect(() => { measure() }, [sig])   // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let alive = true
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => { if (alive) measure() })
    }
    return () => { alive = false }
  }, [sig])                                      // eslint-disable-line react-hooks/exhaustive-deps

  const measureEl = (
    <div ref={boxRef} className="plana-measure" aria-hidden="true"
      style={{ position: 'absolute', left: -99999, top: 0, width: BODY_W, visibility: 'hidden', pointerEvents: 'none' }}>
      {blocks.map((b) => (
        <div key={b.key} style={{ display: 'flow-root' }}>{b.render ? b.render(b.text, true) : b.node}</div>
      ))}
    </div>
  )
  return [pages, measureEl]
}

// 수정 화면에서 지금 글이 몇 장이 되는지 세요 → [장 수, 화면 밖 상자(꼭 화면에 넣어 주세요)]
export function usePageCount(blocks) {
  const [pages, measureEl] = usePages(blocks)
  return [pages.length, measureEl]
}

// A4 한 장
function Page({ blocks, segs, no, total }) {
  return (
    <div data-pdf-page="1"
      style={{
        width: PAGE_W, height: PAGE_H, background: '#fff', position: 'relative', boxSizing: 'border-box',
        padding: `${PAD_T}px ${PAD_X}px 0`, overflow: 'hidden', color: '#1f1d2b', fontFamily: 'inherit',
      }}>
      {segs.filter((sg) => sg.i < blocks.length).map((sg) => {
        const b = blocks[sg.i]
        return (
          <div key={`${b.key}:${sg.s || 0}`} style={{ display: 'flow-root' }}>
            {b.render ? b.render(b.text.slice(sg.s, sg.e).trim(), sg.s === 0) : b.node}
          </div>
        )
      })}
      {total > 1 && (
        <div style={{ position: 'absolute', bottom: 28, left: 0, right: 0, textAlign: 'center', fontSize: 11, color: '#94a3b8' }}>
          {no} / {total}
        </div>
      )}
    </div>
  )
}

// 화면용: 한 장씩 보이고 위쪽 버튼으로 이전/다음을 넘겨요
export function PagedScreen({ blocks, resetKey }) {
  const [pages, measureEl] = usePages(blocks)
  const [cur, setCur] = useState(0)
  useEffect(() => { setCur(0) }, [resetKey])

  const total = pages.length
  const at = Math.min(cur, total - 1)
  const btn = 'bg-white border border-slate-300 text-slate-700 text-sm font-bold px-4 py-1.5 rounded-xl hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed'

  return (
    <div style={{ position: 'relative' }}>
      {measureEl}

      {/* 위쪽 버튼 (아래쪽에는 두지 않아요) */}
      {total > 1 && (
        <div className="flex items-center justify-center gap-3 mb-3 flex-wrap">
          <button type="button" className={btn} disabled={at <= 0} onClick={() => setCur(at - 1)}>◀ 이전</button>
          <span className="text-sm font-bold text-slate-600 min-w-[64px] text-center">{at + 1} / {total}쪽</span>
          <button type="button" className={btn} disabled={at >= total - 1} onClick={() => setCur(at + 1)}>다음 ▶</button>
          {total > MAX_PAGES && (
            <span className="text-xs font-bold text-red-600">{MAX_PAGES}장을 넘었어요. 글을 줄여 주세요.</span>
          )}
        </div>
      )}

      <div style={{ overflowX: 'auto' }}>
        <div style={{ width: PAGE_W, margin: '0 auto', background: '#fff', border: '1px solid #e2e8f0', boxShadow: '0 1px 3px rgba(0,0,0,.1)' }}>
          <Page blocks={blocks} segs={pages[at] || []} no={at + 1} total={total} />
        </div>
      </div>
    </div>
  )
}

// PDF 저장·인쇄용: 모든 장을 이어서 그려 둬요 (평소에는 화면 밖에 있어요)
export function PagedPrint({ blocks }) {
  const [pages, measureEl] = usePages(blocks)
  return (
    <>
      <style>{`
        #plana-report { position: fixed; left: -10000px; top: 0; width: ${PAGE_W}px; background: #fff; }
        @page { size: A4; margin: 0; }
        @media print {
          .plana-measure { display: none !important; }
          #plana-report { position: static; left: auto; top: auto; width: ${PAGE_W}px; margin: 0; }
          #plana-report [data-pdf-page] { break-after: page; page-break-after: always; }
          #plana-report [data-pdf-page]:last-of-type { break-after: auto; page-break-after: auto; }
        }
      `}</style>
      {measureEl}
      <div id="plana-report">
        {pages.map((segs, n) => (
          <Page key={n} blocks={blocks} segs={segs} no={n + 1} total={pages.length} />
        ))}
      </div>
    </>
  )
}