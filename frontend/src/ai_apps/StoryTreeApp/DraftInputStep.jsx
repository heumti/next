import { useRef, useState } from 'react';
import {
  ArrowUpToLine,
  Clock,
  FileUp,
  Layers,
  MapPin,
  Plus,
  Scissors,
  Sparkles,
  Split,
  Trash2,
  Wand2,
} from 'lucide-react';
import { callStoryTree } from './api';

const SAMPLE_TITLE = '안개 낀 항구의 오래된 등대';
const SAMPLE_DRAFT = `비 내리는 밤, 민수는 할아버지가 남긴 낡은 열쇠 하나를 들고 폐쇄된 등대 앞에 섰다.

등대 문을 열자 먼지 쌓인 나선형 계단 끝에서 희미한 푸른 빛이 흘러내리고 있었다.

꼭대기 방에 도착한 민수는 멈춰 선 줄 알았던 등대 렌즈 옆에서 날짜가 내일로 적힌 항해 일지를 발견했다.`;

export default function DraftInputStep({ slug, onProjectCreated, onCancel, hasExistingProjects }) {
  const fileInputRef = useRef(null);
  const [title, setTitle] = useState('');
  const [sourceText, setSourceText] = useState('');
  const [locationInfo, setLocationInfo] = useState('');
  const [timeInfo, setTimeInfo] = useState('');
  const [relatedInfo, setRelatedInfo] = useState('');
  const [splitMode, setSplitMode] = useState('auto');
  const [segments, setSegments] = useState([]);
  const [splitting, setSplitting] = useState(false);
  const [creating, setCreating] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const content = String(ev.target?.result || '');
      setSourceText(content);
      if (!title.trim()) {
        setTitle(file.name.replace(/\.[^.]+$/, ''));
      }
      setSegments([]);
      setErrorMsg('');
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const handleLoadSample = () => {
    setTitle(SAMPLE_TITLE);
    setSourceText(SAMPLE_DRAFT);
    setSegments([]);
    setErrorMsg('');
  };

  const handleSplit = async () => {
    if (!sourceText.trim()) {
      setErrorMsg('분리할 초안 텍스트를 입력하거나 .txt 파일을 불러와 주세요.');
      return;
    }
    setSplitting(true);
    setErrorMsg('');
    try {
      const result = await callStoryTree(slug, 'split_text', {
        text: sourceText,
        mode: splitMode,
      });
      const list = (result.segments || []).map((seg, idx) => ({
        tempId: `${Date.now()}-${idx}`,
        title: seg.title,
        story_text: seg.story_text,
      }));
      setSegments(list);
      if (!title.trim() && list.length > 0) {
        setTitle(list[0].title.slice(0, 36));
      }
    } catch (err) {
      setErrorMsg(
        err.response?.data?.detail || '텍스트 분리 중 오류가 발생했습니다.'
      );
    } finally {
      setSplitting(false);
    }
  };

  const updateSegment = (index, field, value) => {
    setSegments((prev) =>
      prev.map((seg, i) => (i === index ? { ...seg, [field]: value } : seg))
    );
  };

  const mergeWithPrevious = (index) => {
    if (index <= 0) return;
    setSegments((prev) => {
      const mergedText = `${prev[index - 1].story_text.trim()}\n${prev[index].story_text.trim()}`;
      const next = [...prev];
      next[index - 1] = {
        ...next[index - 1],
        story_text: mergedText,
      };
      next.splice(index, 1);
      return next;
    });
  };

  const splitSegmentInHalf = (index) => {
    setSegments((prev) => {
      const target = prev[index];
      const text = target.story_text.trim();
      if (text.length < 4) return prev;

      let partA = '';
      let partB = '';
      const lines = text.split('\n').filter((l) => l.trim());
      if (lines.length >= 2) {
        const midLine = Math.ceil(lines.length / 2);
        partA = lines.slice(0, midLine).join('\n').trim();
        partB = lines.slice(midLine).join('\n').trim();
      } else {
        const sentences = text.split(/(?<=[.!?。])\s+/).filter(Boolean);
        if (sentences.length >= 2) {
          const midSent = Math.ceil(sentences.length / 2);
          partA = sentences.slice(0, midSent).join(' ').trim();
          partB = sentences.slice(midSent).join(' ').trim();
        } else {
          const mid = Math.floor(text.length / 2);
          partA = text.slice(0, mid).trim();
          partB = text.slice(mid).trim();
        }
      }

      if (!partA || !partB) return prev;
      const next = [...prev];
      next.splice(
        index,
        1,
        {
          tempId: `${Date.now()}-a-${index}`,
          title: partA.slice(0, 32),
          story_text: partA,
        },
        {
          tempId: `${Date.now()}-b-${index}`,
          title: partB.slice(0, 32),
          story_text: partB,
        }
      );
      return next;
    });
  };

  const removeSegment = (index) => {
    setSegments((prev) => prev.filter((_, i) => i !== index));
  };

  const addEmptySegment = () => {
    setSegments((prev) => [
      ...prev,
      {
        tempId: `${Date.now()}-new`,
        title: `장면 ${prev.length + 1}`,
        story_text: '',
      },
    ]);
  };

  const handleCreate = async (autoExpand) => {
    const validSegments = segments
      .map((s) => ({
        title: s.title.trim() || undefined,
        story_text: s.story_text.trim(),
      }))
      .filter((s) => s.story_text.length > 0);

    if (validSegments.length === 0) {
      setErrorMsg('최소 1개 이상의 유효한 줄거리 노드가 필요합니다.');
      return;
    }

    setCreating(true);
    setErrorMsg('');
    try {
      const projectTitle =
        title.trim() || validSegments[0].title || '새 AI 스토리 프로젝트';
      const result = await callStoryTree(slug, 'create_project', {
        title: projectTitle,
        source_text: sourceText.trim() || validSegments.map((s) => s.story_text).join('\n\n'),
        segments: validSegments,
        auto_expand: autoExpand,
      });
      onProjectCreated(result);
    } catch (err) {
      const detail = err.response?.data?.detail;
      setErrorMsg(
        typeof detail === 'string'
          ? detail
          : '트리 생성 중 오류가 발생했습니다.'
      );
    } finally {
      setCreating(false);
    }
  };

  const handleQuickAutoExpand3Stages = async () => {
    if (!sourceText.trim()) {
      setErrorMsg('자동 확장할 초안 텍스트를 입력해 주세요.');
      return;
    }
    setCreating(true);
    setErrorMsg('');
    try {
      const projectTitle =
        title.trim() || sourceText.trim().slice(0, 32) || '새 AI 스토리';
      const created = await callStoryTree(slug, 'create_project', {
        title: projectTitle,
        source_text: sourceText.trim(),
        segments: [
          {
            title: projectTitle,
            story_text: sourceText.trim(),
          },
        ],
        auto_expand: false,
      });
      const autoRes = await callStoryTree(slug, 'auto_expand_story', {
        project_id: created.project.project_id,
        location_info: locationInfo.trim(),
        time_info: timeInfo.trim(),
        related_info: relatedInfo.trim(),
        target_stages: 3,
        generate_image: true,
      });
      onProjectCreated(autoRes, 'auto-story');
    } catch (err) {
      const detail = err.response?.data?.detail;
      setErrorMsg(
        typeof detail === 'string'
          ? detail
          : '3단계 자동 확장 및 삽화 생성 중 오류가 발생했습니다.'
      );
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-6" data-testid="story-draft-step">
      <div className="rounded-2xl bg-white border border-slate-200 shadow-sm p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              1단계. 텍스트 문서 입력 및 내용별 자동 분리
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              `.txt` 파일을 불러오거나 초안을 직접 작성한 뒤, 문단·사건 단위로 분리하여 1차 줄거리 노드를 구성하세요.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,text/plain"
              onChange={handleFileUpload}
              data-testid="story-file-input"
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              data-testid="story-upload-btn"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <FileUp className="w-3.5 h-3.5" aria-hidden="true" />
              <span>.txt 파일 불러오기</span>
            </button>
            <button
              type="button"
              onClick={handleLoadSample}
              data-testid="story-sample-btn"
              className="inline-flex items-center gap-1.5 rounded-lg border border-violet-200 bg-violet-50 px-3 py-1.5 text-xs font-medium text-violet-700 hover:bg-violet-100"
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>샘플 초안 채우기</span>
            </button>
            {hasExistingProjects && (
              <button
                type="button"
                onClick={onCancel}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                편집기로 돌아가기
              </button>
            )}
          </div>
        </div>

        <div className="space-y-4">
          <div>
            <label
              htmlFor="story-project-title"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              스토리 제목
            </label>
            <input
              id="story-project-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="예: 안개 낀 항구의 오래된 등대"
              data-testid="story-title-input"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-violet-500 focus:outline-none focus:ring-2 focus:ring-violet-200"
            />
          </div>

          <div>
            <label
              htmlFor="story-draft-textarea"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              줄거리 / 시놉시스 초안
            </label>
            <textarea
              id="story-draft-textarea"
              rows={6}
              value={sourceText}
              onChange={(e) => setSourceText(e.target.value)}
              placeholder="이야기의 초안이나 시놉시스를 입력하세요. 빈 줄로 문단을 나누면 더욱 정확하게 분리됩니다."
              data-testid="story-source-textarea"
              className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900 leading-relaxed focus:border-violet-500 focus:outline-none focus:ring-2 focus:ring-violet-200"
            />
          </div>

          {/* 지역·시간·관련 정보 입력 (자동 3단계 확장 + 삽화용) */}
          <div className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-4 space-y-3">
            <div className="text-xs font-bold text-indigo-900 flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-indigo-600" aria-hidden="true" />
              <span>(선택) 지역·시간·관련 정보로 바로 3단계 자동 확장 + 삽화 생성</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              <div>
                <label
                  htmlFor="draft-location-input"
                  className="flex items-center gap-1 text-[11px] font-semibold text-slate-700 mb-1"
                >
                  <MapPin className="w-3 h-3 text-blue-600" aria-hidden="true" />
                  <span>지역 정보</span>
                </label>
                <input
                  id="draft-location-input"
                  type="text"
                  value={locationInfo}
                  onChange={(e) => setLocationInfo(e.target.value)}
                  placeholder="예: 1920년대 안개 낀 부산 영도 부두"
                  data-testid="draft-location-input"
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="draft-time-input"
                  className="flex items-center gap-1 text-[11px] font-semibold text-slate-700 mb-1"
                >
                  <Clock className="w-3 h-3 text-emerald-600" aria-hidden="true" />
                  <span>시간 정보</span>
                </label>
                <input
                  id="draft-time-input"
                  type="text"
                  value={timeInfo}
                  onChange={(e) => setTimeInfo(e.target.value)}
                  placeholder="예: 비가 내리는 깊은 자정"
                  data-testid="draft-time-input"
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>
            <div>
              <label
                htmlFor="draft-related-info"
                className="block text-[11px] font-semibold text-slate-700 mb-1"
              >
                관련 정보 텍스트
              </label>
              <textarea
                id="draft-related-info"
                rows={2}
                value={relatedInfo}
                onChange={(e) => setRelatedInfo(e.target.value)}
                placeholder="예: 해당 상자는 장난감 상자이고 크기가 크다. 인물 설정·소품·배경 단서를 자유롭게 입력하세요."
                data-testid="draft-related-info-textarea"
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                disabled={creating || splitting}
                onClick={handleQuickAutoExpand3Stages}
                data-testid="story-quick-auto-expand-btn"
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 transition-colors"
              >
                <Wand2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {creating
                    ? '3단계 자동 확장 및 삽화 생성 중...'
                    : '✨ 3단계 자동 확장 + 삽화 바로 생성'}
                </span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <label htmlFor="split-mode-select" className="text-xs font-medium text-slate-600">
                분리 기준:
              </label>
              <select
                id="split-mode-select"
                value={splitMode}
                onChange={(e) => setSplitMode(e.target.value)}
                data-testid="story-split-mode"
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-violet-500 focus:outline-none"
              >
                <option value="auto">자동 흐름 분리 (권장)</option>
                <option value="paragraph">문단 단위 분리</option>
                <option value="sentence">문장 단위 분리</option>
                <option value="ai">AI 의미 단위 분리</option>
              </select>
            </div>

            <button
              type="button"
              disabled={splitting}
              onClick={handleSplit}
              data-testid="story-split-btn"
              className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-700 disabled:opacity-50 transition-colors"
            >
              <Split className="w-4 h-4" aria-hidden="true" />
              <span>{splitting ? '분리 중...' : '내용별 자동 분리'}</span>
            </button>
          </div>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
          >
            {errorMsg}
          </div>
        )}
      </div>

      {segments.length > 0 && (
        <div
          className="rounded-2xl bg-white border border-slate-200 shadow-sm p-6"
          data-testid="story-segments-preview"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                분리 결과 확인 및 병합/분할 조정 ({segments.length}개 기준 노드)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                트리 생성 전에 각 1차 줄거리 노드를 직접 다듬거나 병합·분할할 수 있습니다.
              </p>
            </div>
            <button
              type="button"
              onClick={addEmptySegment}
              data-testid="story-add-segment-btn"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>기준 노드 추가</span>
            </button>
          </div>

          <div className="space-y-3">
            {segments.map((seg, idx) => (
              <div
                key={seg.tempId}
                data-testid={`story-segment-item-${idx}`}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                    <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-violet-100 text-violet-700 text-xs font-bold shrink-0">
                      {idx + 1}
                    </span>
                    <input
                      type="text"
                      value={seg.title}
                      onChange={(e) => updateSegment(idx, 'title', e.target.value)}
                      placeholder="노드 한 줄 요약"
                      className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800 focus:border-violet-500 focus:outline-none"
                    />
                  </div>
                  <div className="flex items-center gap-1.5">
                    {idx > 0 && (
                      <button
                        type="button"
                        onClick={() => mergeWithPrevious(idx)}
                        data-testid={`segment-merge-btn-${idx}`}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                      >
                        <ArrowUpToLine className="w-3 h-3" aria-hidden="true" />
                        <span>윗 항목과 병합</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => splitSegmentInHalf(idx)}
                      data-testid={`segment-split-btn-${idx}`}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                    >
                      <Scissors className="w-3 h-3" aria-hidden="true" />
                      <span>둘로 분할</span>
                    </button>
                    {segments.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeSegment(idx)}
                        data-testid={`segment-remove-btn-${idx}`}
                        className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-white px-2 py-1 text-[11px] font-medium text-red-600 hover:bg-red-50"
                      >
                        <Trash2 className="w-3 h-3" aria-hidden="true" />
                        <span>제거</span>
                      </button>
                    )}
                  </div>
                </div>
                <textarea
                  rows={2}
                  value={seg.story_text}
                  onChange={(e) => updateSegment(idx, 'story_text', e.target.value)}
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 leading-relaxed focus:border-violet-500 focus:outline-none"
                />
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2.5 mt-5 pt-4 border-t border-slate-200">
            <button
              type="button"
              disabled={creating}
              onClick={() => handleCreate(false)}
              data-testid="story-create-tree-btn"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <span>초기 트리만 생성</span>
            </button>
            <button
              type="button"
              disabled={creating}
              onClick={() => handleCreate(true)}
              data-testid="story-create-and-expand-btn"
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 transition-colors"
            >
              <Wand2 className="w-4 h-4" aria-hidden="true" />
              <span>{creating ? '생성 중...' : '트리 생성 + 1차 AI 일괄 확장'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
