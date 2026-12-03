import { lazy } from 'react';
import PlaceholderApp from './PlaceholderApp';

// Register per-service lazy chunks here without touching core files:
export const APP_REGISTRY = {
  'app-01': lazy(() => import('./StoryTreeApp')),
};

export function resolveAppComponent(slug) {
  return APP_REGISTRY[slug] || PlaceholderApp;
}
