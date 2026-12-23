import { useDispatch, useSelector, setMenu } from '../store'
import { MENUS } from '../config'

// 화면에 보이는 메뉴 이름 (왼쪽: 내부 이름 - 바꾸지 마세요, 오른쪽: 화면에 보이는 이름)
const LABEL = {
  '홈': '홈',
  '기획서 생성': '기획 노트',
  '시장 분석': '현황 분석',
  '일정 관리': '추진 일정',
  '팀원 관리': '담당자',
}

// 위쪽 메뉴 (로고 + 메뉴 알약)
export default function TopNav() {
  const dispatch = useDispatch()
  const activeMenu = useSelector((s) => s.plana.activeMenu)

  return (
    <header className="bg-[#fcfbfa] px-[60px] py-4 flex items-center gap-5">
      {/* 로고 */}
      <div className="shrink-0 flex items-center gap-2">
        <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white font-black text-sm flex items-center justify-center">
          P
        </div>
        <span className="font-extrabold text-base text-indigo-900">PLANA</span>
      </div>

      {/* 메뉴 알약 */}
      <nav className="flex-1 min-w-0 overflow-x-auto bg-indigo-50 rounded-full flex items-center gap-1.5">
        {MENUS.map((m) => {
          const active = activeMenu === m
          return (
            <button key={m} onClick={() => dispatch(setMenu(m))}
              className={`shrink-0 whitespace-nowrap rounded-full px-4 py-1.5 text-sm leading-5 transition ${
                active
                  ? 'bg-indigo-600 text-white font-bold'
                  : 'text-indigo-700 font-medium hover:bg-indigo-100'
              }`}>
              {LABEL[m] || m}
            </button>
          )
        })}
      </nav>
    </header>
  )
}