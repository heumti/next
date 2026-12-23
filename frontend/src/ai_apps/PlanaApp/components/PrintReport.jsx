import { PagedPrint } from './paged'
import { planBlocks } from './DocumentSheet'

// PDF 저장·인쇄에 쓰는 기획 노트 문서 (평소에는 화면 밖에 있어요)
// 화면과 같은 블록(planBlocks)을 그대로 쓰기 때문에 고친 모양이 PDF 에도 똑같이 나와요.
export default function PrintReport({ project: p }) {
  if (!p) return null
  return <PagedPrint blocks={planBlocks(p)} />
}