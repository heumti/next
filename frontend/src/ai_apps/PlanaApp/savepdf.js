// savePdf.js: 화면 밖에 그려 둔 보고서(PrintReport)를 PDF 파일로 저장해요.
import html2canvas from 'html2canvas-pro'
import { jsPDF } from 'jspdf'

const ID = 'plana-report'   // PrintReport 바깥 상자의 id
const PAGE_W = 210          // A4 가로(mm)
const PAGE_H = 297          // A4 세로(mm)
const MARGIN = 14           // 여백(mm)
const GAP = 4               // 블록 사이 간격(mm)

export async function savePdf(project) {
  const root = document.getElementById(ID)
  if (!root || !project) return

  const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' })
  const contentW = PAGE_W - MARGIN * 2
  const bottomY = PAGE_H - MARGIN - 8   // 쪽 번호 자리를 남겨 둠
  let y = MARGIN

  // 보고서를 위에서부터 덩어리(제목, 표, 각 항목)로 나눠 하나씩 그림으로 만들어요.
  const blocks = Array.from(root.children).filter((e) => e.tagName !== 'STYLE' && e.offsetHeight > 0)

  const newPage = () => { pdf.addPage(); y = MARGIN }
  const put = (canvas, h) => {
    pdf.addImage(canvas.toDataURL('image/jpeg', 0.95), 'JPEG', MARGIN, y, contentW, h)
    y += h
  }

  for (const el of blocks) {
    const canvas = await html2canvas(el, {
      scale: 2,
      backgroundColor: '#ffffff',
      onclone: (doc) => {
        // 화면 밖에 있던 보고서를 복사본에서만 제자리로 옮겨 그려요.
        const r = doc.getElementById(ID)
        if (r) { r.style.position = 'absolute'; r.style.left = '0px'; r.style.top = '0px' }
      },
    })
    const mmPerPx = contentW / canvas.width
    const h = canvas.height * mmPerPx

    if (h <= bottomY - y) {                 // 지금 쪽에 들어가요
      put(canvas, h)
    } else if (h <= bottomY - MARGIN) {     // 새 쪽에 통째로 들어가요
      newPage()
      put(canvas, h)
    } else {                                // 한 쪽보다 길어서 나눠 넣어요
      let sy = 0
      while (sy < canvas.height) {
        if (bottomY - y < 20) newPage()
        const slicePx = Math.min(canvas.height - sy, Math.floor((bottomY - y) / mmPerPx))
        const slice = document.createElement('canvas')
        slice.width = canvas.width
        slice.height = slicePx
        slice.getContext('2d').drawImage(canvas, 0, sy, canvas.width, slicePx, 0, 0, canvas.width, slicePx)
        put(slice, slicePx * mmPerPx)
        sy += slicePx
        if (sy < canvas.height) newPage()
      }
    }
    y += GAP
  }

  // 모든 쪽 아래에 쪽 번호
  const total = pdf.getNumberOfPages()
  pdf.setFontSize(9)
  pdf.setTextColor(150)
  for (let i = 1; i <= total; i++) {
    pdf.setPage(i)
    pdf.text(`${i} / ${total}`, PAGE_W / 2, PAGE_H - 8, { align: 'center' })
  }

  const safe = String(project.idea || '기획서').replace(/[\\/:*?"<>|]/g, '').trim() || '기획서'
  pdf.save(`${safe} 기획서.pdf`)
}