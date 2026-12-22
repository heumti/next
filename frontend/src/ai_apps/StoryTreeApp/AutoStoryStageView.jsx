import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileDown,
  FileText,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import AiGenerationProgress from './AiGenerationProgress';

function sanitizeFileName(raw) {
  const cleaned = (raw || 'ai_storybook')
    .replace(/[\\/:*?"<>|]+/g, '_')
    .replace(/\s+/g, '_')
    .slice(0, 60);
  return cleaned || 'ai_storybook';
}

function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const STAGE_EXPORT_COLORS = {
  0: { text: '#0f172a', bg: '#f1f5f9', label: '원문' },
  1: { text: '#1d4ed8', bg: '#eff6ff', label: '글 확장' },
};

const STAGE_STYLES = {
  0: {
    name: '원문',
    short: '원문',
    textClass: 'text-slate-900',
    inlineClass:
      'text-slate-900 bg-slate-100/90 decoration-slate-300 rounded px-1 py-0.5',
    badgeClass: 'bg-slate-100 text-slate-800 border-slate-300',
    dotClass: 'bg-slate-800',
    cardClass: 'border-slate-200 bg-slate-50/70',
  },
  1: {
    name: '글 확장',
    short: '글 확장',
    textClass: 'text-blue-700',
    inlineClass:
      'text-blue-700 bg-blue-50/95 rounded px-1 py-0.5 font-medium',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
    dotClass: 'bg-blue-600',
    cardClass: 'border-blue-200 bg-blue-50/40',
  },
};

function normalizeDisplayStage(stage) {
  return Number(stage) === 0 ? 0 : 1;
}

export function exportStorybookHtml(project, autoExpansion, baseSentences = []) {
  const title = project?.title || 'AI 스토리북';
  const baseName = sanitizeFileName(title);
  const filename = `${baseName}_스토리북.html`;
  const stagedSentences = autoExpansion?.staged_sentences || [];

  let bodyHtml = '';
  if (stagedSentences.length > 0) {
    const spansHtml = stagedSentences
      .map((s) => {
        const key = normalizeDisplayStage(s.stage);
        const st = STAGE_EXPORT_COLORS[key];
        return `<span style="color:${st.text};background:${st.bg};padding:2px 6px;border-radius:6px;margin-right:4px;display:inline;"><sup style="font-size:10px;opacity:0.7;margin-right:2px;">[${st.label}]</sup>${escapeHtml(s.text)}</span>`;
      })
      .join(' ');
    const legendHtml = [0, 1]
      .map((num) => {
        const st = STAGE_EXPORT_COLORS[num];
        return `<span style="display:inline-block;padding:3px 10px;border-radius:999px;font-size:12px;font-weight:600;color:${st.text};background:${st.bg};margin-right:6px;margin-bottom:6px;">${st.label}</span>`;
      })
      .join('');
    bodyHtml = `<div style="margin:18px 0 14px;">${legendHtml}</div><article style="font-size:16px;line-height:2.05;">${spansHtml}</article>`;
  } else {
    const fallbackText =
      (baseSentences.length > 0 ? baseSentences.join(' ') : project?.source_text) || '';
    bodyHtml = `<article style="font-size:16px;line-height:2.05;white-space:pre-wrap;">${escapeHtml(fallbackText)}</article>`;
  }

  const imgHtml = autoExpansion?.image_url
    ? `<div style="margin:20px 0;text-align:center;"><img src="${escapeHtml(autoExpansion.image_url)}" alt="${escapeHtml(title)}" style="max-width:100%;border-radius:14px;box-shadow:0 8px 24px rgba(15,23,42,0.18);" /></div>`
    : '';

  const metaParts = [
    autoExpansion?.location_info ? `지역: ${escapeHtml(autoExpansion.location_info)}` : '',
    autoExpansion?.time_info ? `시간: ${escapeHtml(autoExpansion.time_info)}` : '',
    autoExpansion?.related_info ? `관련 정보: ${escapeHtml(autoExpansion.related_info)}` : '',
  ].filter(Boolean);

  const htmlDoc = `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${escapeHtml(title)} - AI 스토리북</title>
</head>
<body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Noto Sans KR',sans-serif;background:#f8fafc;color:#0f172a;margin:0;padding:32px 16px;">
  <main style="max-width:860px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:20px;padding:32px;box-shadow:0 4px 16px rgba(15,23,42,0.06);">
    <h1 style="margin:0 0 8px;font-size:26px;">${escapeHtml(title)}</h1>
    ${metaParts.length ? `<p style="margin:0 0 16px;font-size:13px;color:#475569;">${metaParts.join(' · ')}</p>` : ''}
    ${bodyHtml}
    ${imgHtml}
  </main>
</body>
</html>`;

  const blob = new Blob([htmlDoc], { type: 'text/html;charset=utf-8' });
  triggerBlobDownload(blob, filename);
  return filename;
}

export default function AutoStoryStageView({
  project,
  autoExpansion,
  busy,
  busyLabel = '',
  imageGenerating = false,
  imageErrorMsg = '',
  onRegenerateImage,
  onApplyToBase,
  onCompleteAndReset,
}) {
  const [customImagePrompt, setCustomImagePrompt] = useState('');
  const [saveStatus, setSaveStatus] = useState('');

  useEffect(() => {
    setSaveStatus('');
  }, [project.project_id, autoExpansion?.expansion_id]);

  const handleRegenImage = async () => {
    await onRegenerateImage({
      expansion_id: autoExpansion?.expansion_id,
      custom_image_prompt: customImagePrompt.trim() || undefined,
    });
    setCustomImagePrompt('');
  };

  const stagedSentences = autoExpansion?.staged_sentences || [];

  const handleDownloadText = () => {
    if (!autoExpansion) return;
    const baseName = sanitizeFileName(project.title);
    const filename = `${baseName}_스토리.txt`;
    const metaLines = [
      `제목: ${project.title}`,
      autoExpansion.location_info ? `지역 정보: ${autoExpansion.location_info}` : '',
      autoExpansion.time_info ? `시간 정보: ${autoExpansion.time_info}` : '',
      autoExpansion.related_info ? `관련 정보: ${autoExpansion.related_info}` : '',
      autoExpansion.image_model
        ? `삽화 모델: ${(autoExpansion.image_provider || 'openai').toUpperCase()} · ${autoExpansion.image_model}`
        : '',
    ].filter(Boolean);

    const fullNarrative = stagedSentences.map((s) => s.text).join(' ');
    const byStageLines = stagedSentences.map((s) => {
      const label = STAGE_EXPORT_COLORS[normalizeDisplayStage(s.stage)].label;
      return `[${label}] ${s.text}`;
    });

    const content = [
      ...metaLines,
      '',
      '=== 전체 스토리 ===',
      fullNarrative,
      '',
      '=== 원문 / 글 확장 내역 ===',
      ...byStageLines,
    ].join('\n');

    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    triggerBlobDownload(blob, filename);
    setSaveStatus(`'${filename}' 글 파일이 저장되었습니다.`);
  };

  const handleDownloadImage = async () => {
    if (!autoExpansion?.image_url) return;
    const baseName = sanitizeFileName(project.title);
    const imgUrl = autoExpansion.image_url;

    try {
      if (imgUrl.startsWith('data:image/')) {
        const mimeMatch = imgUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.*)$/s);
        if (mimeMatch) {
          const mime = mimeMatch[1];
          const b64 = mimeMatch[2];
          const ext = mime.includes('svg')
            ? 'svg'
            : mime.includes('jpeg') || mime.includes('jpg')
            ? 'jpg'
            : mime.includes('webp')
            ? 'webp'
            : 'png';
          const binary = atob(b64);
          const bytes = new Uint8Array(binary.length);
          for (let i = 0; i < binary.length; i += 1) {
            bytes[i] = binary.charCodeAt(i);
          }
          const filename = `${baseName}_삽화.${ext}`;
          triggerBlobDownload(new Blob([bytes], { type: mime }), filename);
          setSaveStatus(`'${filename}' 그림 파일이 저장되었습니다.`);
          return;
        }
      }

      const res = await fetch(imgUrl);
      const blob = await res.blob();
      const ext = blob.type.includes('svg')
        ? 'svg'
        : blob.type.includes('jpeg')
        ? 'jpg'
        : 'png';
      const filename = `${baseName}_삽화.${ext}`;
      triggerBlobDownload(blob, filename);
      setSaveStatus(`'${filename}' 그림 파일이 저장되었습니다.`);
    } catch {
      const a = document.createElement('a');
      a.href = imgUrl;
      a.download = `${baseName}_삽화.png`;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setSaveStatus('삽화 이미지 저장을 시작했습니다.');
    }
  };

  const handleDownloadStorybookHtml = () => {
    if (!autoExpansion) return;
    const filename = exportStorybookHtml(project, autoExpansion);
    setSaveStatus(`'${filename}' 그림+글 통합 스토리북 파일이 저장되었습니다.`);
  };

  const handleCompleteAndReset = async () => {
    if (!autoExpansion) return;
    handleDownloadStorybookHtml();
    const saved = await onApplyToBase(autoExpansion.expansion_id);
    if (saved !== false && onCompleteAndReset) {
      onCompleteAndReset(project.title);
    }
  };

  return (
    <div className="space-y-6" data-testid="auto-story-stage-view">
      {busy && (
        <AiGenerationProgress
          title={busyLabel || 'AI 작업을 처리하는 중입니다...'}
          description="요청이 완료되면 화면에 바로 반영됩니다."
        />
      )}

      {/* 확장된 스토리 본문(상단) + AI 스토리 삽화(하단) + 저장 바 */}
      {autoExpansion && (
        <div className="rounded-2xl bg-white border border-slate-200 shadow-sm overflow-hidden">
          {/* 상단: 단계별 색상 구분 확장 스토리 본문 */}
          <div
            data-testid="auto-story-colored-text"
            className="p-5 sm:p-6 space-y-5 border-b border-slate-200"
          >
            {/* 색상 범례 + 보기 전환 + 기본 문서 반영 */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
              <div
                data-testid="stage-color-legend"
                className="flex flex-wrap items-center gap-2"
              >
                {[0, 1].map((stageNum) => {
                  const st = STAGE_STYLES[stageNum];
                  const count = stagedSentences.filter(
                    (s) => normalizeDisplayStage(s.stage) === stageNum
                  ).length;
                  return (
                    <span
                      key={stageNum}
                      data-testid={`stage-legend-${stageNum}`}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${st.badgeClass}`}
                    >
                      <span
                        className={`w-2 h-2 rounded-full ${st.dotClass}`}
                        aria-hidden="true"
                      />
                      <span>
                        {st.name} ({count})
                      </span>
                    </span>
                  );
                })}
              </div>
            </div>

            {/* 본문 렌더링 */}
            <div
              data-testid="staged-story-flow"
              className="text-[15px] leading-8 space-y-3"
            >
              <p className="leading-8">
                {stagedSentences.map((item, idx) => {
                  const st = STAGE_STYLES[normalizeDisplayStage(item.stage)];
                  return (
                    <span
                      key={`${item.stage}-${idx}`}
                      data-testid={`staged-sentence-${idx}`}
                      data-stage={String(item.stage)}
                      title={st.name}
                      className={`${st.inlineClass} mr-1.5 inline`}
                    >
                      <sup className="text-[10px] font-bold opacity-70 mr-0.5 select-none">
                        [{st.short}]
                      </sup>
                      {item.text}
                    </span>
                  );
                })}
              </p>
            </div>
          </div>

          {/* 하단 삽화 영역 */}
          <div
            data-testid="auto-story-illustration"
            className="bg-slate-950 p-4 sm:p-6 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-white/10 border border-white/20 px-2.5 py-1 text-[11px] font-semibold text-white">
                  <ImageIcon className="w-3.5 h-3.5 text-sky-300" aria-hidden="true" />
                  <span>AI 스토리 삽화</span>
                </span>
                <span
                  data-testid="auto-story-image-model"
                  className="inline-flex items-center gap-1 rounded-full bg-indigo-500/20 border border-indigo-400/40 px-2.5 py-1 text-[11px] font-mono font-semibold text-indigo-100"
                >
                  {(autoExpansion.image_provider || 'openai').toUpperCase()} ·{' '}
                  {autoExpansion.image_model || 'gpt-image-2.5-flare'}
                </span>
                <span
                  data-testid="auto-story-dedup-badge"
                  className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 border border-emerald-400/40 px-2.5 py-1 text-[11px] font-semibold text-emerald-100"
                >
                  <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    중복·유사 문장 {autoExpansion.removed_duplicates_count || 0}건 제거됨
                  </span>
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={customImagePrompt}
                  onChange={(e) => setCustomImagePrompt(e.target.value)}
                  placeholder="(선택) 그림 스타일 추가 지시"
                  data-testid="auto-custom-image-prompt"
                  className="rounded-lg border border-white/20 bg-white/10 px-2.5 py-1 text-[11px] text-white placeholder:text-slate-400 focus:border-sky-400 focus:outline-none w-44 sm:w-56"
                />
                <button
                  type="button"
                  disabled={busy || imageGenerating}
                  onClick={handleRegenImage}
                  data-testid="auto-regenerate-image-btn"
                  className="inline-flex items-center gap-1 rounded-lg bg-white/15 hover:bg-white/25 border border-white/20 px-2.5 py-1 text-[11px] font-semibold text-white disabled:opacity-50"
                >
                  <RefreshCw
                    className={`w-3 h-3 ${imageGenerating ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  <span>{imageGenerating ? '그림 생성 중...' : '그림 다시 그리기'}</span>
                </button>
              </div>
            </div>

            {imageGenerating ? (
              <div
                data-testid="auto-story-image-loading"
                className="rounded-xl border border-sky-400/30 bg-slate-900/90 py-14 px-6 flex flex-col items-center justify-center gap-3 text-center"
              >
                <Loader2
                  className="w-8 h-8 text-sky-300 animate-spin"
                  aria-hidden="true"
                />
                <div className="text-sm font-semibold text-white">
                  AI가 스토리에 맞는 삽화를 생성하는 중입니다...
                </div>
                <p className="text-xs text-slate-300">
                  그림이 완성될 때까지 위의 확장된 스토리를 먼저 읽어보실 수 있습니다.
                </p>
              </div>
            ) : autoExpansion.image_url ? (
              <div className="space-y-3">
                <div className="flex justify-center">
                  <img
                    src={autoExpansion.image_url}
                    alt={`${project.title} 스토리 삽화`}
                    data-testid="auto-story-image"
                    className="w-full max-w-3xl rounded-xl border border-white/15 shadow-lg object-cover max-h-[420px]"
                  />
                </div>
                {imageErrorMsg && (
                  <div
                    role="alert"
                    data-testid="auto-story-image-error"
                    className="rounded-lg border border-rose-400/40 bg-rose-500/15 px-3 py-2 text-[11px] text-rose-100 flex items-start gap-2"
                  >
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-300" aria-hidden="true" />
                    <span>{imageErrorMsg}</span>
                  </div>
                )}
              </div>
            ) : imageErrorMsg ? (
              <div
                role="alert"
                data-testid="auto-story-image-error"
                className="rounded-xl border border-rose-400/40 bg-rose-500/10 py-10 px-6 flex flex-col items-center justify-center gap-2 text-center"
              >
                <AlertTriangle className="w-7 h-7 text-rose-300" aria-hidden="true" />
                <div className="text-sm font-semibold text-rose-100">
                  삽화 생성에 실패했습니다.
                </div>
                <p className="text-xs text-rose-200/90 max-w-xl">{imageErrorMsg}</p>
                <p className="text-[11px] text-slate-300 mt-1">
                  확장된 스토리는 위에서 정상적으로 확인할 수 있으며, 상단 [그림 다시 그리기]로 재시도할 수 있습니다.
                </p>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-slate-700 py-10 text-center text-xs text-slate-400">
                생성된 이미지가 없습니다. [그림 다시 그리기]를 눌러 삽화를 생성할 수 있습니다.
              </div>
            )}

            {autoExpansion.image_prompt && (
              <div
                data-testid="auto-story-english-prompt"
                className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-[11px] text-slate-300 leading-relaxed"
              >
                <span className="font-semibold text-sky-300 mr-1.5">
                  영문 번역 이미지 프롬프트:
                </span>
                <span className="font-mono">{autoExpansion.image_prompt}</span>
              </div>
            )}

            {autoExpansion.image_fallback_notice && (
              <div
                data-testid="auto-image-fallback-notice"
                className="rounded-lg border border-amber-400/40 bg-amber-500/15 px-3 py-2 text-[11px] text-amber-100 flex items-start gap-2"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-300" aria-hidden="true" />
                <span>{autoExpansion.image_fallback_notice}</span>
              </div>
            )}
          </div>

          {/* 완료 후 그림과 글 저장 바 */}
          <div
            data-testid="auto-story-save-bar"
            className="px-5 sm:px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3"
          >
            <div className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
              <Download className="w-4 h-4 text-violet-600" aria-hidden="true" />
              <span>생성 완료 · 그림과 글 저장</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={handleDownloadStorybookHtml}
                data-testid="save-story-html-btn"
                className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50 transition-colors shadow-xs"
              >
                <FileDown className="w-3.5 h-3.5" aria-hidden="true" />
                <span>그림 + 글 함께 저장 (.html)</span>
              </button>
              <button
                type="button"
                disabled={busy || !autoExpansion.image_url}
                onClick={handleDownloadImage}
                data-testid="save-story-image-btn"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 transition-colors"
              >
                <ImageIcon className="w-3.5 h-3.5 text-sky-600" aria-hidden="true" />
                <span>그림 저장</span>
              </button>
              <button
                type="button"
                disabled={busy || stagedSentences.length === 0}
                onClick={handleDownloadText}
                data-testid="save-story-text-btn"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 transition-colors"
              >
                <FileText className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                <span>글 저장 (.txt)</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleCompleteAndReset}
                data-testid="complete-and-reset-btn"
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 transition-colors shadow-xs"
              >
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>완료 (저장 후 초기화)</span>
              </button>
            </div>
          </div>

          {saveStatus && (
            <div
              role="status"
              data-testid="auto-save-status"
              className="mx-5 sm:mx-6 my-4 rounded-lg border border-violet-200 bg-violet-50 px-3.5 py-2 text-xs text-violet-900 flex items-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4 text-violet-600 shrink-0" aria-hidden="true" />
              <span>{saveStatus}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
