import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileUp,
  Image as ImageIcon,
  Layers,
  MapPin,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Wand2,
} from 'lucide-react';

const STAGE_STYLES = {
  0: {
    name: '원문 (0단계)',
    short: '원문',
    textClass: 'text-slate-900',
    inlineClass:
      'text-slate-900 bg-slate-100/90 decoration-slate-300 rounded px-1 py-0.5',
    badgeClass: 'bg-slate-100 text-slate-800 border-slate-300',
    dotClass: 'bg-slate-800',
    cardClass: 'border-slate-200 bg-slate-50/70',
  },
  1: {
    name: '1단계 확장 (시공간·배경)',
    short: '1단계',
    textClass: 'text-blue-700',
    inlineClass:
      'text-blue-700 bg-blue-50/95 rounded px-1 py-0.5 font-medium',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
    dotClass: 'bg-blue-600',
    cardClass: 'border-blue-200 bg-blue-50/40',
  },
  2: {
    name: '2단계 확장 (인물·감정·대사)',
    short: '2단계',
    textClass: 'text-emerald-700',
    inlineClass:
      'text-emerald-700 bg-emerald-50/95 rounded px-1 py-0.5 font-medium',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    dotClass: 'bg-emerald-600',
    cardClass: 'border-emerald-200 bg-emerald-50/40',
  },
  3: {
    name: '3단계 확장 (전개·전환·여운)',
    short: '3단계',
    textClass: 'text-purple-700',
    inlineClass:
      'text-purple-700 bg-purple-50/95 rounded px-1 py-0.5 font-medium',
    badgeClass: 'bg-purple-50 text-purple-700 border-purple-200',
    dotClass: 'bg-purple-600',
    cardClass: 'border-purple-200 bg-purple-50/40',
  },
};

export default function AutoStoryStageView({
  project,
  autoExpansion,
  busy,
  onRunAutoExpand,
  onRegenerateImage,
  onApplyToBase,
}) {
  const relFileRef = useRef(null);
  const [locationInfo, setLocationInfo] = useState(
    autoExpansion?.location_info || ''
  );
  const [timeInfo, setTimeInfo] = useState(autoExpansion?.time_info || '');
  const [relatedInfo, setRelatedInfo] = useState(
    autoExpansion?.related_info || ''
  );
  const [targetStages, setTargetStages] = useState(
    autoExpansion?.target_stages || 3
  );
  const [customImagePrompt, setCustomImagePrompt] = useState('');
  const [displayMode, setDisplayMode] = useState('flow');
  const [appliedBanner, setAppliedBanner] = useState('');

  useEffect(() => {
    setLocationInfo(autoExpansion?.location_info || '');
    setTimeInfo(autoExpansion?.time_info || '');
    setRelatedInfo(autoExpansion?.related_info || '');
    setTargetStages(autoExpansion?.target_stages || 3);
    setAppliedBanner('');
  }, [project.project_id, autoExpansion?.expansion_id]);

  const handleUploadRelatedTxt = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const text = String(ev.target?.result || '').trim();
      if (text) {
        setRelatedInfo((prev) => (prev ? `${prev}\n${text}` : text));
      }
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setAppliedBanner('');
    await onRunAutoExpand({
      location_info: locationInfo.trim(),
      time_info: timeInfo.trim(),
      related_info: relatedInfo.trim(),
      target_stages: Number(targetStages),
      generate_image: true,
    });
  };

  const handleRegenImage = async () => {
    await onRegenerateImage({
      expansion_id: autoExpansion?.expansion_id,
      custom_image_prompt: customImagePrompt.trim() || undefined,
    });
    setCustomImagePrompt('');
  };

  const handleApply = async () => {
    await onApplyToBase(autoExpansion?.expansion_id);
    setAppliedBanner(
      '3단계 확장 스토리 전체가 왼쪽 기본 문서에 반영되었습니다.'
    );
  };

  const stagedSentences = autoExpansion?.staged_sentences || [];

  return (
    <div className="space-y-6" data-testid="auto-story-stage-view">
      {/* 1. 지역·시간·관련 정보 입력 및 자동 3단계 확장 실행 카드 */}
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl bg-white border border-slate-200 shadow-sm p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Layers className="w-4 h-4 text-violet-600" aria-hidden="true" />
              <span>자동 3단계 스토리 확장 &amp; 삽화 생성 · {project.title}</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              지역 정보·시간 정보·관련 정보 텍스트를 입력하면 중복·유사 문장을 자동 제거하며 3단계까지 확장하고 글에 맞는 그림을 그립니다.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <label
              htmlFor="auto-target-stages"
              className="text-xs font-medium text-slate-600"
            >
              자동 확장 단계:
            </label>
            <select
              id="auto-target-stages"
              value={targetStages}
              onChange={(e) => setTargetStages(Number(e.target.value))}
              data-testid="auto-target-stages-select"
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:border-violet-500 focus:outline-none"
            >
              <option value={3}>3단계 자동 확장 (권장)</option>
              <option value={2}>2단계 자동 확장</option>
              <option value={1}>1단계 자동 확장</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="auto-location-input"
              className="flex items-center gap-1 text-xs font-semibold text-slate-700 mb-1"
            >
              <MapPin className="w-3.5 h-3.5 text-blue-600" aria-hidden="true" />
              <span>지역 정보</span>
            </label>
            <input
              id="auto-location-input"
              type="text"
              value={locationInfo}
              onChange={(e) => setLocationInfo(e.target.value)}
              placeholder="예: 1920년대 안개 낀 부산 영도 부두, 오래된 목조 창고"
              data-testid="auto-location-input"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-violet-500 focus:outline-none focus:ring-2 focus:ring-violet-200"
            />
          </div>

          <div>
            <label
              htmlFor="auto-time-input"
              className="flex items-center gap-1 text-xs font-semibold text-slate-700 mb-1"
            >
              <Clock className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
              <span>시간 정보</span>
            </label>
            <input
              id="auto-time-input"
              type="text"
              value={timeInfo}
              onChange={(e) => setTimeInfo(e.target.value)}
              placeholder="예: 가랑비가 내리는 깊은 자정, 마지막 배가 떠난 직후"
              data-testid="auto-time-input"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-violet-500 focus:outline-none focus:ring-2 focus:ring-violet-200"
            />
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between gap-2 mb-1">
            <label
              htmlFor="auto-related-info"
              className="text-xs font-semibold text-slate-700"
            >
              관련된 정보 텍스트 (인물, 사물 속성, 사건 배경 등)
            </label>
            <div>
              <input
                ref={relFileRef}
                type="file"
                accept=".txt,text/plain"
                onChange={handleUploadRelatedTxt}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => relFileRef.current?.click()}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100"
              >
                <FileUp className="w-3 h-3" aria-hidden="true" />
                <span>.txt 불러오기</span>
              </button>
            </div>
          </div>
          <textarea
            id="auto-related-info"
            rows={3}
            value={relatedInfo}
            onChange={(e) => setRelatedInfo(e.target.value)}
            placeholder="예: 해당 상자는 장난감 상자이고 크기가 크다. 안쪽 뚜껑에는 실종된 아버지가 남긴 지도가 붙어 있다."
            data-testid="auto-related-info-textarea"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 leading-relaxed focus:border-violet-500 focus:outline-none focus:ring-2 focus:ring-violet-200"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <div className="text-[11px] text-slate-500">
            그림 생성 흐름: <strong>AI 모델 영문 번역 → 이미지 생성</strong> (
            <strong>OPENAI → GPT-Image-2.6 Flare</strong> ·{' '}
            <strong>NVIDIA / 사용자 설정 → Qwen-Image</strong>)
          </div>
          <button
            type="submit"
            disabled={busy}
            data-testid="auto-expand-run-btn"
            className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50 transition-colors shadow-sm"
          >
            <Wand2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              {busy
                ? '3단계 자동 확장 및 삽화 생성 중...'
                : `자동 ${targetStages}단계 확장 + 그림 생성`}
            </span>
          </button>
        </div>
      </form>

      {/* 2. 삽화(그림) + 하단 단계별 색상 구분 스토리 본문 */}
      {autoExpansion && (
        <div className="rounded-2xl bg-white border border-slate-200 shadow-sm overflow-hidden">
          {/* 상단 삽화 영역 */}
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
                  {autoExpansion.image_model || 'GPT-Image-2.6 Flare'}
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
                  disabled={busy}
                  onClick={handleRegenImage}
                  data-testid="auto-regenerate-image-btn"
                  className="inline-flex items-center gap-1 rounded-lg bg-white/15 hover:bg-white/25 border border-white/20 px-2.5 py-1 text-[11px] font-semibold text-white disabled:opacity-50"
                >
                  <RefreshCw className="w-3 h-3" aria-hidden="true" />
                  <span>그림 다시 그리기</span>
                </button>
              </div>
            </div>

            {autoExpansion.image_url ? (
              <div className="flex justify-center">
                <img
                  src={autoExpansion.image_url}
                  alt={`${project.title} 스토리 삽화`}
                  data-testid="auto-story-image"
                  className="w-full max-w-3xl rounded-xl border border-white/15 shadow-lg object-cover max-h-[420px]"
                />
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

          {/* 하단: 그림 바로 아래 단계별 색상 구분 문장 표시 영역 */}
          <div
            data-testid="auto-story-colored-text"
            className="p-5 sm:p-6 space-y-5"
          >
            {/* 색상 범례 + 보기 전환 + 기본 문서 반영 */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
              <div
                data-testid="stage-color-legend"
                className="flex flex-wrap items-center gap-2"
              >
                {[0, 1, 2, 3].map((stageNum) => {
                  const st = STAGE_STYLES[stageNum];
                  const count = stagedSentences.filter(
                    (s) => s.stage === stageNum
                  ).length;
                  if (stageNum > (autoExpansion.target_stages || 3) && count === 0) {
                    return null;
                  }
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

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                  <button
                    type="button"
                    onClick={() => setDisplayMode('flow')}
                    data-testid="stage-display-flow-btn"
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                      displayMode === 'flow'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    이어 읽기
                  </button>
                  <button
                    type="button"
                    onClick={() => setDisplayMode('grouped')}
                    data-testid="stage-display-grouped-btn"
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                      displayMode === 'grouped'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    단계별 보기
                  </button>
                </div>

                <button
                  type="button"
                  disabled={busy || stagedSentences.length === 0}
                  onClick={handleApply}
                  data-testid="auto-apply-to-base-btn"
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  <Sparkles className="w-3 h-3" aria-hidden="true" />
                  <span>기본 문서에 반영</span>
                </button>
              </div>
            </div>

            {appliedBanner && (
              <div
                role="status"
                className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs text-emerald-800 flex items-center gap-2"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
                <span>{appliedBanner}</span>
              </div>
            )}

            {/* 본문 렌더링 */}
            {displayMode === 'flow' ? (
              <div
                data-testid="staged-story-flow"
                className="text-[15px] leading-8 space-y-3"
              >
                <p className="leading-8">
                  {stagedSentences.map((item, idx) => {
                    const st = STAGE_STYLES[item.stage] || STAGE_STYLES[0];
                    return (
                      <span
                        key={`${item.stage}-${idx}`}
                        data-testid={`staged-sentence-${idx}`}
                        data-stage={String(item.stage)}
                        title={item.stage_label || st.name}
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
            ) : (
              <div className="space-y-3" data-testid="staged-story-grouped">
                {[0, 1, 2, 3].map((stageNum) => {
                  const group = stagedSentences.filter(
                    (s) => s.stage === stageNum
                  );
                  if (group.length === 0) return null;
                  const st = STAGE_STYLES[stageNum] || STAGE_STYLES[0];
                  return (
                    <div
                      key={stageNum}
                      data-testid={`stage-group-${stageNum}`}
                      className={`rounded-xl border p-4 space-y-2 ${st.cardClass}`}
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${st.badgeClass}`}
                        >
                          <span
                            className={`w-2 h-2 rounded-full ${st.dotClass}`}
                            aria-hidden="true"
                          />
                          <span>{st.name}</span>
                        </span>
                      </div>
                      <div className={`space-y-1.5 text-sm leading-relaxed ${st.textClass}`}>
                        {group.map((item, gIdx) => (
                          <p
                            key={`${stageNum}-${gIdx}`}
                            data-stage={String(stageNum)}
                          >
                            {item.text}
                          </p>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
