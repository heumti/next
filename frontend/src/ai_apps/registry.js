import { lazy } from 'react';
import PlaceholderApp from './PlaceholderApp';

// slug <-> 서비스 전용 UI 청크 매핑. 미등록 slug는 PlaceholderApp을 노출합니다.
// 서비스당 1줄만 추가합니다 (scripts/new_service.py가 자동 추가, 다른 서비스 줄은 수정 금지).
export const APP_REGISTRY = {
  // --- SERVICE APPS ---
  'stock-check': lazy(() => import('./StockCheckApp')),
  'interview-coach': lazy(() => import('./InterviewCoachApp')),
  'daily-pause': lazy(() => import('./DailyPauseApp')),
  // --- END SERVICE APPS ---
};

// 메인 화면(대시보드)에 카드를 보여 줄 서비스만 등록합니다 (선택 사항, 서비스당 1줄).
// 카드는 { service, onOpen }을 받고, onOpen({ tab: '...' })처럼 부르면 그 값이 서비스 주소에 붙습니다.
export const HOME_WIDGETS = {
  // --- HOME WIDGETS ---
  'daily-pause': lazy(() => import('./DailyPauseApp/HomePotCard')),
  // --- END HOME WIDGETS ---
};

export function resolveAppComponent(slug) {
  return APP_REGISTRY[slug] || PlaceholderApp;
}

export function resolveHomeWidget(slug) {
  return HOME_WIDGETS[slug] || null;
}
