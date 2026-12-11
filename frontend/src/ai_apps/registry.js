import { lazy } from 'react';
import PlaceholderApp from './PlaceholderApp';

// slug <-> 서비스 전용 UI 청크 매핑. 미등록 slug는 PlaceholderApp을 노출합니다.
// 서비스당 1줄만 추가합니다 (scripts/new_service.py가 자동 추가, 다른 서비스 줄은 수정 금지).
export const APP_REGISTRY = {
  // --- SERVICE APPS ---
  'stock-check': lazy(() => import('./StockCheckApp')),
  'interview-coach': lazy(() => import('./InterviewCoachApp')),
  'daily-pause': lazy(() => import('./DailyPauseApp')),
  'brain-check': lazy(() => import('./BrainCheckApp')),
  // --- END SERVICE APPS ---
};

export function resolveAppComponent(slug) {
  return APP_REGISTRY[slug] || PlaceholderApp;
}
