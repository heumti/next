import { useRef, useState } from 'react';
import {
  Clock,
  FileUp,
  Layers,
  Loader2,
  MapPin,
  Sparkles,
  Wand2,
} from 'lucide-react';
import AiGenerationProgress from './AiGenerationProgress';
import { callStoryTree } from './api';

const SAMPLE_DRAFTS = [
  {
    id: 'lighthouse',
    genre: '미스터리',
    title: '안개 낀 항구의 오래된 등대',
    draft: `비 내리는 밤, 민수는 할아버지가 남긴 낡은 열쇠 하나를 들고 폐쇄된 등대 앞에 섰다.

등대 문을 열자 먼지 쌓인 나선형 계단 끝에서 희미한 푸른 빛이 흘러내리고 있었다.

꼭대기 방에 도착한 민수는 멈춰 선 줄 알았던 등대 렌즈 옆에서 날짜가 내일로 적힌 항해 일지를 발견했다.`,
    locationInfo: '안개 낀 동해안 외딴 항구와 폐쇄된 석조 등대',
    timeInfo: '가랑비가 내리는 깊은 자정',
    relatedInfo: '낡은 황동 열쇠에는 할아버지의 이니셜과 비밀 좌표가 새겨져 있다.',
  },
  {
    id: 'bakery',
    genre: '따뜻한 동화',
    title: '구름 위 빵집의 시나몬 향기',
    draft: `바람이 부드럽게 불던 오후, 다람쥐 제빵사 토리는 하늘에 떠 있는 작은 빵집의 문을 활짝 열었다.

화덕에서 갓 구워진 시나몬 롤의 달콤한 향기가 구름 사이로 퍼지자, 길 잃은 아기 구름이 창가로 다가왔다.

토리는 따뜻한 우유 한 잔과 별 모양 빵을 건네며 아기 구름의 집을 함께 찾아 나서기로 했다.`,
    locationInfo: '구름 언덕 위 붉은 지붕의 작은 목조 빵집',
    timeInfo: '황금빛 노을이 번지는 늦은 오후',
    relatedInfo: '화덕 속에는 작은 소원을 들어주는 반짝이는 불씨가 타오르고 있으며, 아기 구름들이 단골 손님이다.',
  },
  {
    id: 'clocktower',
    genre: 'SF · 모험',
    title: '거꾸로 도는 시계탑의 비밀 열차',
    draft: `도시의 모든 시계가 동시에 멈춘 밤, 견습 정비공 서연은 중앙 시계탑 지하에서 숨겨진 열차 승강장을 발견했다.

은빛 철로 위에 서 있는 기관차 앞에서는 황동 안경을 쓴 로봇 올빼미가 오래된 회중시계를 점검하고 있었다.

열차가 기적을 울리며 출발하자 시계탑의 거대한 톱니바퀴가 거꾸로 돌기 시작했고, 창밖으로 잊혀진 어제의 하늘이 펼쳐졌다.`,
    locationInfo: '황동 톱니바퀴로 움직이는 공중 도시의 중앙 시계탑 지하 승강장',
    timeInfo: '푸른 달빛이 비치는 자정 직전',
    relatedInfo: '은색 회중시계는 하루에 한 번 시간을 5분 되돌릴 수 있으며, 로봇 올빼미가 열차의 유일한 기관사다.',
  },
];

export default function DraftInputStep({
  slug,
  onProjectCreated,
}) {
  const fileInputRef = useRef(null);
  const [title, setTitle] = useState('');
  const [sourceText, setSourceText] = useState('');
  const [locationInfo, setLocationInfo] = useState('');
  const [timeInfo, setTimeInfo] = useState('');
  const [relatedInfo, setRelatedInfo] = useState('');
  const [selectedSampleId, setSelectedSampleId] = useState('');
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
      setErrorMsg('');
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const handleLoadSample = () => {
    const candidates =
      SAMPLE_DRAFTS.length > 1 && selectedSampleId
        ? SAMPLE_DRAFTS.filter((s) => s.id !== selectedSampleId)
        : SAMPLE_DRAFTS;
    const sample = candidates[Math.floor(Math.random() * candidates.length)];
    setTitle(sample.title);
    setSourceText(sample.draft);
    setLocationInfo(sample.locationInfo);
    setTimeInfo(sample.timeInfo);
    setRelatedInfo(sample.relatedInfo);
    setSelectedSampleId(sample.id);
    setErrorMsg('');
  };

  const handleQuickAutoExpandAndIllustrate = async (e) => {
    e?.preventDefault?.();
    if (!sourceText.trim()) {
      setErrorMsg('자동 확장할 초안 텍스트를 입력하거나 .txt 파일을 불러와 주세요.');
      return;
    }
    setCreating(true);
    setErrorMsg('');
    try {
      const projectTitle =
        title.trim() || sourceText.trim().slice(0, 32) || '새 AI 스토리북';
      const paragraphs = sourceText
        .trim()
        .split(/\n{2,}/)
        .map((p) => p.trim())
        .filter(Boolean);
      const segments = (paragraphs.length > 0 ? paragraphs : [sourceText.trim()]).map(
        (text, idx) => ({
          title: paragraphs.length > 1 ? `장면 ${idx + 1}` : projectTitle,
          story_text: text,
        })
      );

      const created = await callStoryTree(slug, 'create_project', {
        title: projectTitle,
        source_text: sourceText.trim(),
        segments,
        auto_expand: false,
      });
      const autoRes = await callStoryTree(slug, 'auto_expand_story', {
        project_id: created.project.project_id,
        location_info: locationInfo.trim(),
        time_info: timeInfo.trim(),
        related_info: relatedInfo.trim(),
        target_stages: 1,
        generate_image: false,
      });
      onProjectCreated(autoRes, 'auto-story', { autoGenerateImage: true });
    } catch (err) {
      const detail = err.response?.data?.detail;
      setErrorMsg(
        typeof detail === 'string'
          ? detail
          : '자동 확장 생성 중 오류가 발생했습니다.'
      );
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-6" data-testid="story-draft-step">
      {creating && (
        <AiGenerationProgress
          title="AI가 글 확장을 진행하는 중입니다..."
          description="초안과 지역·시간·관련 정보를 분석해 중복 없이 이야기를 먼저 확장하고 있습니다. 완료되면 바로 글을 확인할 수 있으며 삽화 삽입은 이어서 진행됩니다."
          steps={['글 확장']}
        />
      )}

      <form
        onSubmit={handleQuickAutoExpandAndIllustrate}
        className="rounded-2xl bg-white border border-slate-200 shadow-sm p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              스토리 초안 입력 · 글 확장 / 삽화 삽입
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              초안 텍스트와 지역·시간·관련 정보를 입력하고 버튼을 누르면 AI가 글 확장과 삽화 삽입을 순서대로 진행합니다.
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
              disabled={creating}
              onClick={() => fileInputRef.current?.click()}
              data-testid="story-upload-btn"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <FileUp className="w-3.5 h-3.5" aria-hidden="true" />
              <span>.txt 파일 불러오기</span>
            </button>
            <button
              type="button"
              disabled={creating}
              onClick={handleLoadSample}
              data-testid="story-sample-btn"
              className="inline-flex items-center gap-1.5 rounded-lg border border-violet-200 bg-violet-50 px-3 py-1.5 text-xs font-medium text-violet-700 hover:bg-violet-100 disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>샘플 초안 채우기</span>
            </button>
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
              disabled={creating}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="예: 안개 낀 항구의 오래된 등대"
              data-testid="story-title-input"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-violet-500 focus:outline-none focus:ring-2 focus:ring-violet-200 disabled:bg-slate-50"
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
              rows={5}
              disabled={creating}
              value={sourceText}
              onChange={(e) => setSourceText(e.target.value)}
              placeholder="이야기의 짧은 줄거리나 초안을 입력하세요."
              data-testid="story-source-textarea"
              className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900 leading-relaxed focus:border-violet-500 focus:outline-none focus:ring-2 focus:ring-violet-200 disabled:bg-slate-50"
            />
          </div>

          {/* 지역·시간·관련 정보 입력 */}
          <div className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-indigo-900 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-indigo-600" aria-hidden="true" />
                <span>배경 및 관련 정보 (선택)</span>
              </div>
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
                  disabled={creating}
                  value={locationInfo}
                  onChange={(e) => setLocationInfo(e.target.value)}
                  placeholder="예: 1920년대 안개 낀 부산 영도 부두"
                  data-testid="draft-location-input"
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none disabled:bg-slate-50"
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
                  disabled={creating}
                  value={timeInfo}
                  onChange={(e) => setTimeInfo(e.target.value)}
                  placeholder="예: 비가 내리는 깊은 자정"
                  data-testid="draft-time-input"
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none disabled:bg-slate-50"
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
                disabled={creating}
                value={relatedInfo}
                onChange={(e) => setRelatedInfo(e.target.value)}
                placeholder="예: 해당 상자는 장난감 상자이고 크기가 크다. 인물 설정·소품·배경 단서를 자유롭게 입력하세요."
                data-testid="draft-related-info-textarea"
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none disabled:bg-slate-50"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
            <div className="text-[11px] text-slate-500">
              그림 생성: <strong>AI 모델 영문 번역 → 삽화 생성</strong> (OPENAI: gpt-image-2.5-flare · NVIDIA: FLUX.3 [klein] · Custom: Qwen-Image)
            </div>
            <button
              type="submit"
              disabled={creating}
              data-testid="story-quick-auto-expand-btn"
              className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-violet-700 disabled:opacity-60 transition-colors shadow-sm"
            >
              {creating ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <Wand2 className="w-4 h-4" aria-hidden="true" />
              )}
              <span>
                {creating
                  ? '글 확장 진행 중...'
                  : '글 확장 / 삽화 삽입'}
              </span>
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
      </form>
    </div>
  );
}
