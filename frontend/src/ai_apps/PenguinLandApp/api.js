import apiClient from '../../api/client';

const run = (slug, body) =>
  apiClient.post(`/api/ai-apps/${slug}/run`, body).then((res) => res.data.result);

export const loadProgress = (slug) => run(slug, { action: 'init' });

export const reportStageClear = (slug, stage, score) =>
  run(slug, { action: 'stage_clear', stage, score });

export const reportScore = (slug, score, stage, incrementPlay = false) =>
  run(slug, {
    action: 'save_score',
    score,
    stage,
    increment_play: incrementPlay,
  });

export const saveLcdSetting = (slug, lcdFilter) =>
  run(slug, { action: 'save_settings', lcd_filter: Boolean(lcdFilter) });

export const requestAiStage = (slug, params) =>
  run(slug, { action: 'generate_ai_stage', ...params });

export const resetProgress = (slug) => run(slug, { action: 'reset_progress' });
