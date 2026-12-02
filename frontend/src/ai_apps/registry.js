import PlaceholderApp from './PlaceholderApp';

// Register per-service lazy chunks here without touching core files:
// Example:
// 'doc-summary': lazy(() => import('./SummaryApp')),
export const APP_REGISTRY = {};

export function resolveAppComponent(slug) {
  return APP_REGISTRY[slug] || PlaceholderApp;
}
