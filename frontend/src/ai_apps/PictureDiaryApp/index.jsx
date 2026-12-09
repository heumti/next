import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Calendar,
  CheckCircle2,
  CloudSun,
  Eye,
  EyeOff,
  FlaskConical,
  FolderOpen,
  Image as ImageIcon,
  KeyRound,
  Layers,
  Loader2,
  Lock,
  Plus,
  Save,
  Search,
  Sparkles,
  Unlock,
} from 'lucide-react';
import { callPictureDiary } from './api';

function countNonEmptyLines(text) {
  return (text || '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .filter((ln) => ln.trim().length > 0).length;
}

function splitParagraphsClient(text) {
  const raw = (text || '').replace(/\r\n/g, '\n').trim();
  if (!raw) return [];
  const blankParts = raw
    .split(/\n\s*\n+/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (blankParts.length >= 2) return blankParts;
  return raw
    .split('\n')
    .map((ln) => ln.trim())
    .filter(Boolean);
}

function detectActiveParagraphIndex(text, caretPos) {
  const paras = splitParagraphsClient(text);
  if (paras.length <= 1) return 0;
  const before = (text || '').slice(0, Math.max(0, caretPos ?? text.length));
  const beforeParas = splitParagraphsClient(before);
  return Math.max(0, Math.min(paras.length - 1, beforeParas.length - 1));
}

export default function PictureDiaryApp({ service }) {
  const slug = service.slug;

  const [loadingInit, setLoadingInit] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [noticeMsg, setNoticeMsg] = useState('');

  // Auto-filled date & weather + diary draft
  const [entryId, setEntryId] = useState(null);
  const [entryDate, setEntryDate] = useState('');
  const [weather, setWeather] = useState('');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [savedDiary, setSavedDiary] = useState(null);

  // Local directory & user password (used to derive symmetric key via SHA-256)
  const [storageDirInput, setStorageDirInput] = useState('');
  const [storageDir, setStorageDir] = useState('');
  const [storageConfigured, setStorageConfigured] = useState(false);
  const [savingDir, setSavingDir] = useState(false);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // AI model info
  const [modelInfo, setModelInfo] = useState({
    provider: 'openai',
    model: '',
    embedding_provider: 'openai',
    embedding_model: 'text-embedding-3-small',
    image_provider: 'openai',
    image_model: 'gpt-image-2.5-flare',
  });

  // Left sidebar: real-time cosine similarity results + YYYY/MM saved archive
  const [leftTab, setLeftTab] = useState('similar'); // 'similar' | 'archive'
  const [similarDiaries, setSimilarDiaries] = useState([]);
  const [searchingSimilar, setSearchingSimilar] = useState(false);
  const [lastEmbedMeta, setLastEmbedMeta] = useState({
    paragraphCount: 0,
    dims: 0,
    model: '',
    triggerReason: '',
  });
  const [entries, setEntries] = useState([]);
  const [savingDiary, setSavingDiary] = useState(false);
  const [seedingTestDiaries, setSeedingTestDiaries] = useState(false);
  const [readingEntryId, setReadingEntryId] = useState(null);
  const [viewedPastDiary, setViewedPastDiary] = useState(null);

  // Refs for debounced idle + 2-line / new-line live paragraph embedding trigger
  const lastEmbeddedTextRef = useRef('');
  const lastLineCountRef = useRef(0);
  const activeParagraphIdxRef = useRef(0);
  const debounceTimerRef = useRef(null);
  const searchSeqRef = useRef(0);
  const passwordRef = useRef('');
  const storageDirRef = useRef('');
  const entryIdRef = useRef(null);

  useEffect(() => {
    passwordRef.current = password;
  }, [password]);

  useEffect(() => {
    storageDirRef.current = storageDir;
  }, [storageDir]);

  useEffect(() => {
    entryIdRef.current = entryId;
  }, [entryId]);

  const applyModelInfo = useCallback((res) => {
    if (!res) return;
    setModelInfo((prev) => ({
      provider: res.provider || prev.provider,
      model: res.model || prev.model,
      embedding_provider: res.embedding_provider || prev.embedding_provider,
      embedding_model: res.embedding_model || prev.embedding_model,
      image_provider: res.image_provider || prev.image_provider,
      image_model: res.image_model || prev.image_model,
    }));
  }, []);

  const fetchInit = useCallback(async () => {
    setLoadingInit(true);
    setErrorMsg('');
    try {
      const res = await callPictureDiary(slug, 'init', {
        password: passwordRef.current || undefined,
      });
      if (res) {
        setEntryDate(res.today_date || new Date().toISOString().slice(0, 10));
        setWeather(res.weather_text || '맑음');
        setStorageDir(res.storage_dir || '');
        setStorageDirInput(res.storage_dir || '');
        setStorageConfigured(Boolean(res.storage_configured));
        setEntries(res.entries || []);
        applyModelInfo(res);
      }
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || '그림일기 초기 정보를 불러오지 못했습니다.');
    } finally {
      setLoadingInit(false);
    }
  }, [slug, applyModelInfo]);

  useEffect(() => {
    fetchInit();
  }, [fetchInit]);

  // Refresh active model info when Header Model 설정 changes
  useEffect(() => {
    const onSettingsUpdated = () => {
      callPictureDiary(slug, 'list_diaries', {
        password: passwordRef.current || undefined,
      })
        .then((res) => {
          if (res) {
            applyModelInfo(res);
            setEntries(res.entries || []);
          }
        })
        .catch(() => {});
    };
    window.addEventListener('ai-settings-updated', onSettingsUpdated);
    return () => window.removeEventListener('ai-settings-updated', onSettingsUpdated);
  }, [slug, applyModelInfo]);

  const runSimilarSearch = useCallback(
    async (textToEmbed, reasonLabel = '자동 분석') => {
      const cleaned = (textToEmbed || '').trim();
      if (!cleaned) {
        setSimilarDiaries([]);
        return;
      }
      const seq = ++searchSeqRef.current;
      setSearchingSimilar(true);
      try {
        const res = await callPictureDiary(slug, 'search_similar', {
          content: cleaned,
          active_paragraph_index: activeParagraphIdxRef.current,
          password: passwordRef.current || undefined,
          storage_dir: storageDirRef.current || undefined,
          exclude_entry_id: entryIdRef.current || undefined,
        });
        if (seq !== searchSeqRef.current) return;
        lastEmbeddedTextRef.current = cleaned;
        applyModelInfo(res);
        setSimilarDiaries(res?.similar_diaries || []);
        setLastEmbedMeta({
          paragraphCount: res?.query_paragraph_count || 0,
          dims: res?.embedding_dims || 0,
          model: res?.embedding_model || modelInfo.embedding_model,
          triggerReason: reasonLabel,
        });
      } catch {
        // Non-blocking background similarity lookup
      } finally {
        if (seq === searchSeqRef.current) {
          setSearchingSimilar(false);
        }
      }
    },
    [slug, applyModelInfo, modelInfo.embedding_model]
  );

  // Trigger per-paragraph embedding & cosine similarity lookup:
  // 1) Immediately (150ms) when content reaches >= 2 lines or adds a new line/paragraph
  // 2) After idle pause (~1100ms) whenever content has been modified
  useEffect(() => {
    if (debounceTimerRef.current) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    const trimmed = content.trim();
    const curLines = countNonEmptyLines(content);

    if (!trimmed) {
      lastLineCountRef.current = 0;
      lastEmbeddedTextRef.current = '';
      setSimilarDiaries([]);
      return undefined;
    }

    const lineAddedToTwoPlus = curLines >= 2 && curLines > lastLineCountRef.current;
    lastLineCountRef.current = curLines;

    if (trimmed === lastEmbeddedTextRef.current) {
      return undefined;
    }

    const delayMs = lineAddedToTwoPlus ? 180 : 1100;
    const reason = lineAddedToTwoPlus ? `${curLines}줄 문단 추가 감지` : '입력 멈춤 · 내용 수정 감지';

    debounceTimerRef.current = window.setTimeout(() => {
      runSimilarSearch(trimmed, reason);
    }, delayMs);

    return () => {
      if (debounceTimerRef.current) {
        window.clearTimeout(debounceTimerRef.current);
      }
    };
  }, [content, runSimilarSearch]);

  const handleSetStorageDir = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setNoticeMsg('');
    setSavingDir(true);
    try {
      const res = await callPictureDiary(slug, 'set_storage_dir', {
        storage_dir: storageDirInput.trim(),
        password: password || undefined,
      });
      setStorageDir(res?.storage_dir || '');
      setStorageDirInput(res?.storage_dir || '');
      setStorageConfigured(Boolean(res?.storage_configured));
      setEntries(res?.entries || []);
      applyModelInfo(res);
      setNoticeMsg(
        res?.storage_configured
          ? `로컬 저장 위치가 설정되었습니다: ${res.storage_dir} (년/월별 디렉터리 자동 생성)`
          : '로컬 저장 위치가 해제되었습니다. 위치를 다시 설정해야 저장할 수 있습니다.'
      );
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || '로컬 저장 위치를 설정하지 못했습니다.');
    } finally {
      setSavingDir(false);
    }
  };

  const handleUnlockList = async () => {
    if (!password.trim()) {
      setErrorMsg('복호화할 사용자 암호를 입력해 주세요.');
      return;
    }
    setErrorMsg('');
    try {
      const res = await callPictureDiary(slug, 'list_diaries', {
        password,
        storage_dir: storageDir || undefined,
      });
      setEntries(res?.entries || []);
      if (content.trim()) {
        runSimilarSearch(content.trim(), '암호 적용 재검색');
      }
      setNoticeMsg('입력한 사용자 암호로 저장된 일기 목록을 복호화했습니다.');
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || '일기 목록을 불러오지 못했습니다.');
    }
  };

  const handleSaveDiary = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setNoticeMsg('');

    if (!storageConfigured || !storageDir.trim()) {
      setErrorMsg('로컬 저장 위치(디렉터리)를 먼저 설정하지 않으면 그림일기를 저장할 수 없습니다.');
      return;
    }
    if (!password.trim()) {
      setErrorMsg('일기 암호화에 사용할 사용자 암호를 입력해 주세요.');
      return;
    }
    if (!content.trim()) {
      setErrorMsg('일기 내용을 입력해 주세요.');
      return;
    }

    setSavingDiary(true);
    try {
      const res = await callPictureDiary(slug, 'save_diary', {
        entry_id: entryId || undefined,
        entry_date: entryDate,
        weather,
        title: title.trim(),
        content,
        password,
        storage_dir: storageDir,
      });
      applyModelInfo(res);
      if (res?.diary) {
        setEntryId(res.diary.entry_id);
        setSavedDiary(res.diary);
        setViewedPastDiary(null);
        setNoticeMsg(
          `암호화 저장 및 AI 그림 생성 완료! (${res.diary.relative_dir} · 문단 임베딩 ${res.diary.paragraph_count}개 평문 저장)`
        );
      }
      if (Array.isArray(res?.entries)) {
        setEntries(res.entries);
      }
      // Refresh related diaries excluding the newly saved entry itself
      if (content.trim()) {
        entryIdRef.current = res?.diary?.entry_id || null;
        runSimilarSearch(content.trim(), '저장 후 연관 일기 갱신');
      }
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || '그림일기 저장 중 오류가 발생했습니다.');
    } finally {
      setSavingDiary(false);
    }
  };

  const handleOpenPastDiary = async (targetEntryId) => {
    if (!password.trim()) {
      setErrorMsg('과거 일기를 복호화해 보려면 상단에 사용자 암호를 입력해 주세요.');
      return;
    }
    setErrorMsg('');
    setReadingEntryId(targetEntryId);
    try {
      const res = await callPictureDiary(slug, 'read_diary', {
        entry_id: targetEntryId,
        password,
        storage_dir: storageDir || undefined,
      });
      if (res?.diary) {
        setViewedPastDiary(res.diary);
      }
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || '일기를 복호화할 수 없습니다. 암호를 확인해 주세요.');
    } finally {
      setReadingEntryId(null);
    }
  };

  const handleStartNewDiary = () => {
    setEntryId(null);
    setTitle('');
    setContent('');
    setSavedDiary(null);
    setViewedPastDiary(null);
    setSimilarDiaries([]);
    lastEmbeddedTextRef.current = '';
    lastLineCountRef.current = 0;
    setNoticeMsg('');
    setErrorMsg('');
  };

  const handleSeedTestDiaries = async () => {
    setErrorMsg('');
    setNoticeMsg('');
    if (!storageConfigured || !storageDir.trim()) {
      setErrorMsg('로컬 저장 위치(디렉터리)를 먼저 설정해야 Test 일기를 작성할 수 있습니다.');
      return;
    }
    if (!password.trim()) {
      setErrorMsg('Test 일기 암호화에 사용할 사용자 암호를 먼저 입력해 주세요.');
      return;
    }
    setSeedingTestDiaries(true);
    try {
      const res = await callPictureDiary(slug, 'seed_test_diaries', {
        password,
        storage_dir: storageDir,
      });
      applyModelInfo(res);
      if (Array.isArray(res?.entries)) {
        setEntries(res.entries);
      }
      const titles = (res?.seeded_titles || []).join(' · ');
      setNoticeMsg(
        `코사인 유사도 검증용 Test 일기 ${res?.created_count || 5}건(${titles})이 암호화 저장 및 문단별 임베딩 완료되었습니다.`
      );
      if (content.trim()) {
        runSimilarSearch(content.trim(), 'Test 일기 시드 후 재검색');
      }
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || 'Test 일기 작성 중 오류가 발생했습니다.');
    } finally {
      setSeedingTestDiaries(false);
    }
  };

  const currentParagraphs = useMemo(() => splitParagraphsClient(content), [content]);
  const currentLineCount = useMemo(() => countNonEmptyLines(content), [content]);

  // Group archive entries by YYYY년 MM월
  const groupedEntries = useMemo(() => {
    const groups = new Map();
    entries.forEach((item) => {
      const key = `${item.year}년 ${item.month}월`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(item);
    });
    return Array.from(groups.entries());
  }, [entries]);

  const activeIllustrationDiary = viewedPastDiary || savedDiary;

  return (
    <div className="space-y-4" data-testid="picture-diary-app">
      {/* 1. 상단 헤더 & 로컬 암호화 저장소 설정 바 */}
      <div className="rounded-2xl bg-white border border-slate-200 shadow-sm p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <img
              src="/service-icons/app-09.svg"
              alt="AI 그림일기"
              className="w-12 h-12 rounded-xl object-cover ring-1 ring-amber-200 shadow-xs shrink-0"
            />
            <div>
              <h1
                data-testid="picture-diary-title"
                className="text-lg sm:text-xl font-bold text-slate-900"
              >
                AI 그림일기
              </h1>
              <p className="text-xs text-slate-500">
                날짜·날씨 자동 입력 · 문단별 임베딩 기반 유사 과거 일기 추천 · 년/월별 로컬 대칭키 암호화 &amp; AI 그림 생성
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono">
            <span
              data-testid="diary-embedding-model-badge"
              className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-emerald-800 font-semibold"
            >
              <Layers className="w-3 h-3" aria-hidden="true" />
              <span>
                Embed: {(modelInfo.embedding_provider || 'openai').toUpperCase()} · {modelInfo.embedding_model}
              </span>
            </span>
            <span
              data-testid="diary-image-model-badge"
              className="inline-flex items-center gap-1 rounded-full bg-violet-50 border border-violet-200 px-2.5 py-1 text-violet-800 font-semibold"
            >
              <ImageIcon className="w-3 h-3" aria-hidden="true" />
              <span>
                Image: {(modelInfo.image_provider || 'openai').toUpperCase()} · {modelInfo.image_model}
              </span>
            </span>
          </div>
        </div>

        {/* 로컬 저장 위치 + 사용자 암호 (SHA-256 해시 대칭키) 설정 영역 */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 pt-3 border-t border-slate-100">
          <form onSubmit={handleSetStorageDir} className="lg:col-span-7 flex flex-wrap sm:flex-nowrap items-end gap-2">
            <div className="flex-1 min-w-[200px]">
              <label
                htmlFor="diary-storage-dir-input"
                className="flex items-center gap-1.5 text-xs font-bold text-slate-700 mb-1"
              >
                <FolderOpen className="w-3.5 h-3.5 text-amber-600" aria-hidden="true" />
                <span>로컬 저장 디렉터리 (필수 · YYYY/MM 폴더 자동 생성)</span>
              </label>
              <input
                id="diary-storage-dir-input"
                type="text"
                data-testid="diary-storage-dir-input"
                value={storageDirInput}
                onChange={(e) => setStorageDirInput(e.target.value)}
                placeholder="예: D:\my_picture_diary 또는 ./local_diary"
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-mono text-slate-800 focus:border-amber-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-200"
              />
            </div>
            <button
              type="submit"
              disabled={savingDir}
              data-testid="diary-set-dir-btn"
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-60 transition-colors shrink-0"
            >
              {savingDir ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>저장 위치 설정</span>
            </button>
          </form>

          <div className="lg:col-span-5 flex flex-wrap sm:flex-nowrap items-end gap-2">
            <div className="flex-1 min-w-[160px]">
              <label
                htmlFor="diary-password-input"
                className="flex items-center gap-1.5 text-xs font-bold text-slate-700 mb-1"
              >
                <KeyRound className="w-3.5 h-3.5 text-indigo-600" aria-hidden="true" />
                <span>사용자 암호 (해시 대칭키 암·복호화)</span>
              </label>
              <div className="relative">
                <input
                  id="diary-password-input"
                  type={showPassword ? 'text' : 'password'}
                  data-testid="diary-password-input"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="일기 암·복호화 암호 입력"
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 pl-3 pr-9 py-2 text-xs text-slate-800 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-200"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? '암호 숨기기' : '암호 보기'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>
            <button
              type="button"
              onClick={handleUnlockList}
              data-testid="diary-unlock-btn"
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-300 bg-indigo-50 px-3 py-2 text-xs font-bold text-indigo-800 hover:bg-indigo-100 transition-colors shrink-0"
            >
              <Unlock className="w-3.5 h-3.5" aria-hidden="true" />
              <span>암호 적용</span>
            </button>
          </div>
        </div>

        {/* 로컬 저장 위치 미설정 경고 */}
        {!loadingInit && !storageConfigured && (
          <div
            data-testid="diary-no-storage-warning"
            className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 flex items-center gap-2"
          >
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" aria-hidden="true" />
            <span>
              <strong>로컬 저장 위치가 설정되지 않았습니다.</strong> 로컬 디렉터리를 설정하지 않으면 그림일기를 저장할 수 없습니다.
            </span>
          </div>
        )}

        {storageConfigured && (
          <div
            data-testid="diary-storage-configured-badge"
            className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2 text-xs text-emerald-900 flex flex-wrap items-center justify-between gap-2"
          >
            <span className="inline-flex items-center gap-1.5 font-mono truncate">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
              <span>저장 경로: {storageDir}</span>
            </span>
            <span className="text-[11px] text-emerald-700">
              일기·그림: <code className="font-mono">YYYY/MM/*.diary.enc</code> (암호화) · 임베딩: <code className="font-mono">*.embeddings.json</code> (평문)
            </span>
          </div>
        )}

        {noticeMsg && (
          <div
            data-testid="diary-notice-banner"
            className="rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs text-indigo-900"
          >
            {noticeMsg}
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            data-testid="diary-error-banner"
            className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-700"
          >
            {errorMsg}
          </div>
        )}
      </div>

      {loadingInit ? (
        <div className="rounded-2xl bg-white border border-slate-200 p-12 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
          <span>오늘의 날짜와 날씨를 불러오는 중...</span>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* 2. 왼쪽(4칸): 작성 중인 내용과 코사인 유사도가 가장 높은 과거 일기 실시간 표시 + 년/월 보관함 */}
          <aside
            data-testid="diary-similar-panel"
            className="lg:col-span-4 rounded-2xl bg-white border border-slate-200 shadow-sm p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5 w-full">
                <button
                  type="button"
                  onClick={() => setLeftTab('similar')}
                  data-testid="diary-tab-similar"
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold transition-colors ${
                    leftTab === 'similar'
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>연관 일기 ({similarDiaries.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setLeftTab('archive')}
                  data-testid="diary-tab-archive"
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold transition-colors ${
                    leftTab === 'archive'
                      ? 'bg-amber-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>저장 일기 ({entries.length})</span>
                </button>
              </div>
            </div>

            {leftTab === 'similar' ? (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span className="inline-flex items-center gap-1 font-semibold text-slate-700">
                    {searchingSimilar ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600" aria-hidden="true" />
                    ) : (
                      <Search className="w-3.5 h-3.5 text-indigo-600" aria-hidden="true" />
                    )}
                    <span>
                      {searchingSimilar
                        ? '문단 임베딩 · 유사 일기 탐색 중...'
                        : '코사인 유사도 기반 연관 과거 일기'}
                    </span>
                  </span>
                  {lastEmbedMeta.paragraphCount > 0 && (
                    <span
                      data-testid="diary-embed-status"
                      className="font-mono text-[10px] text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-full"
                    >
                      문단 {lastEmbedMeta.paragraphCount} · {lastEmbedMeta.dims}d
                    </span>
                  )}
                </div>

                {similarDiaries.length === 0 ? (
                  <div
                    data-testid="diary-similar-empty"
                    className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-4 text-center space-y-1.5"
                  >
                    <p className="text-xs font-semibold text-slate-600">
                      아직 표시할 유사한 과거 일기가 없습니다.
                    </p>
                    <p className="text-[11px] text-slate-500 leading-relaxed">
                      일기를 입력하다 잠시 멈추거나 2줄 이상 문단을 추가하면, 문단별 임베딩 벡터로 과거 일기 전체를 검색해 가장 관련 높은 순으로 이곳에 표시합니다.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2 max-h-[620px] overflow-y-auto pr-1">
                    {similarDiaries.map((item, idx) => (
                      <button
                        key={item.entry_id}
                        type="button"
                        onClick={() => handleOpenPastDiary(item.entry_id)}
                        data-testid={`diary-similar-card-${item.entry_id}`}
                        className={`w-full text-left rounded-xl border p-3 transition-all hover:shadow-sm ${
                          idx === 0
                            ? 'border-indigo-300 bg-indigo-50/60 hover:bg-indigo-50'
                            : 'border-slate-200 bg-slate-50/50 hover:bg-slate-100/70'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className="text-[11px] font-mono font-bold text-slate-700">
                            {item.entry_date}
                          </span>
                          <span
                            data-testid={`diary-similar-score-${idx}`}
                            className="rounded-full bg-indigo-600 text-white px-2 py-0.5 text-[10px] font-mono font-bold"
                          >
                            유사도 {item.similarity_percent.toFixed(1)}%
                          </span>
                        </div>
                        <div className="flex items-start gap-2.5">
                          {item.image_url && !item.locked && (
                            <img
                              src={item.image_url}
                              alt={item.title}
                              className="w-12 h-12 rounded-lg object-cover border border-slate-200 shrink-0"
                            />
                          )}
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="text-xs font-bold text-slate-900 truncate flex items-center gap-1">
                              {item.locked && <Lock className="w-3 h-3 text-amber-600 shrink-0" />}
                              <span className="truncate">{item.title}</span>
                            </div>
                            <div className="text-[10px] text-slate-500 truncate">
                              {item.weather} · 문단 {item.paragraph_count}개
                            </div>
                            {item.matched_excerpt ? (
                              <p className="text-[11px] text-slate-600 line-clamp-2 leading-snug">
                                “{item.matched_excerpt}”
                              </p>
                            ) : (
                              <p className="text-[11px] text-amber-700">
                                상단에 암호를 입력하면 내용을 복호화해 볼 수 있습니다.
                              </p>
                            )}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3 max-h-[620px] overflow-y-auto pr-1" data-testid="diary-archive-list">
                {groupedEntries.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-4 text-center text-xs text-slate-500">
                    저장된 그림일기가 아직 없습니다.
                  </div>
                ) : (
                  groupedEntries.map(([ymLabel, ymEntries]) => (
                    <div key={ymLabel} className="space-y-1.5">
                      <div className="text-[11px] font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1 flex items-center justify-between">
                        <span>📁 {ymLabel}</span>
                        <span className="font-mono">{ymEntries.length}건</span>
                      </div>
                      {ymEntries.map((item) => (
                        <button
                          key={item.entry_id}
                          type="button"
                          onClick={() => handleOpenPastDiary(item.entry_id)}
                          data-testid={`diary-archive-item-${item.entry_id}`}
                          className="w-full text-left rounded-xl border border-slate-200 bg-slate-50/60 hover:bg-amber-50/60 hover:border-amber-300 p-2.5 transition-colors flex items-start gap-2.5"
                        >
                          {item.image_url && !item.locked ? (
                            <img
                              src={item.image_url}
                              alt={item.title}
                              className="w-11 h-11 rounded-lg object-cover border border-slate-200 shrink-0"
                            />
                          ) : (
                            <span className="w-11 h-11 rounded-lg bg-slate-200/70 flex items-center justify-center text-slate-500 shrink-0">
                              <Lock className="w-4 h-4" />
                            </span>
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-xs font-bold text-slate-900 truncate">{item.title}</span>
                              <span className="text-[10px] font-mono text-slate-500 shrink-0">
                                {item.entry_date}
                              </span>
                            </div>
                            <div className="text-[10px] text-slate-500 truncate mt-0.5">
                              {item.weather} · 벡터 {item.paragraph_count}개
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  ))
                )}
              </div>
            )}
          </aside>

          {/* 3. 오른쪽(8칸): 그림일기 작성장 + AI 생성 그림 캔버스 + 과거 일기 열람 */}
          <div className="lg:col-span-8 space-y-4">
            {/* 과거 일기 선택 열람 카드 */}
            {viewedPastDiary && (
              <div
                data-testid="diary-past-viewer"
                className="rounded-2xl bg-amber-50/60 border-2 border-amber-300 shadow-sm p-5 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-amber-200">
                  <div>
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-200/80 text-amber-950 px-2.5 py-0.5 text-[11px] font-bold">
                      <Unlock className="w-3 h-3" aria-hidden="true" />
                      <span>복호화된 과거 그림일기 · {viewedPastDiary.relative_dir}</span>
                    </span>
                    <h2 className="text-base font-bold text-slate-900 mt-1">
                      {viewedPastDiary.entry_date} · {viewedPastDiary.title}
                    </h2>
                    <p className="text-xs text-slate-600">{viewedPastDiary.weather}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setViewedPastDiary(null)}
                    data-testid="diary-close-viewer-btn"
                    className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-100"
                  >
                    작성 화면으로 돌아가기
                  </button>
                </div>

                {viewedPastDiary.image_url && (
                  <div className="rounded-xl overflow-hidden border border-amber-200 bg-white">
                    <img
                      src={viewedPastDiary.image_url}
                      alt={viewedPastDiary.title}
                      data-testid="diary-past-image"
                      className="w-full max-h-[380px] object-contain bg-slate-950/5"
                    />
                  </div>
                )}

                <div
                  data-testid="diary-past-content"
                  className="rounded-xl bg-white border border-amber-200/80 p-4 text-sm text-slate-800 whitespace-pre-wrap leading-relaxed"
                >
                  {viewedPastDiary.content}
                </div>

                <div className="text-[11px] font-mono text-slate-500 flex flex-wrap gap-3">
                  <span>문단 임베딩: {viewedPastDiary.paragraph_count}개 ({viewedPastDiary.embedding_dims}d · {viewedPastDiary.embedding_model})</span>
                  <span>암호화 파일: {viewedPastDiary.encrypted_file_path}</span>
                </div>
              </div>
            )}

            {/* 그림일기 작성 폼 */}
            <form
              onSubmit={handleSaveDiary}
              className="rounded-2xl bg-white border border-slate-200 shadow-sm p-5 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="inline-flex items-center gap-1.5 rounded-xl bg-amber-50 border border-amber-200 px-3 py-1.5">
                    <Calendar className="w-4 h-4 text-amber-700" aria-hidden="true" />
                    <input
                      type="date"
                      data-testid="diary-date-input"
                      value={entryDate}
                      onChange={(e) => setEntryDate(e.target.value)}
                      className="bg-transparent text-xs font-mono font-bold text-amber-950 focus:outline-none"
                    />
                  </div>

                  <div className="inline-flex items-center gap-1.5 rounded-xl bg-sky-50 border border-sky-200 px-3 py-1.5 min-w-[200px]">
                    <CloudSun className="w-4 h-4 text-sky-600 shrink-0" aria-hidden="true" />
                    <input
                      type="text"
                      data-testid="diary-weather-input"
                      value={weather}
                      onChange={(e) => setWeather(e.target.value)}
                      placeholder="오늘 날씨"
                      className="bg-transparent text-xs font-semibold text-sky-950 focus:outline-none w-full"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={seedingTestDiaries || !storageConfigured}
                    onClick={handleSeedTestDiaries}
                    data-testid="diary-seed-test-btn"
                    title="부산여행·제주도 여행·제주도에서 자동차 사고·여행 중 병원 방문·감기로 병원 방문 5건 자동 생성"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                  >
                    {seedingTestDiaries ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <FlaskConical className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>{seedingTestDiaries ? 'Test 일기 생성 중...' : 'Test 일기 작성'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleStartNewDiary}
                    data-testid="diary-new-btn"
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>새 일기</span>
                  </button>
                </div>
              </div>

              {/* 제목 입력 */}
              <div>
                <input
                  type="text"
                  data-testid="diary-title-input"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="오늘 그림일기의 제목을 입력해 주세요 (비워두면 첫 문장으로 자동 설정)"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-bold text-slate-900 placeholder:font-normal placeholder:text-slate-400 focus:border-amber-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-200"
                />
              </div>

              {/* 그림일기 상단 삽화 영역 */}
              <div
                data-testid="diary-illustration-box"
                className="rounded-2xl border-2 border-amber-200/80 bg-gradient-to-br from-amber-50/70 via-white to-sky-50/60 overflow-hidden"
              >
                {activeIllustrationDiary?.image_url ? (
                  <div className="space-y-2 p-3">
                    <img
                      src={activeIllustrationDiary.image_url}
                      alt={activeIllustrationDiary.title || 'AI 그림일기 삽화'}
                      data-testid="diary-illustration-img"
                      className="w-full max-h-[380px] object-contain rounded-xl border border-amber-200 bg-white mx-auto"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-slate-600">
                      <span className="font-mono">
                        그림 모델: {activeIllustrationDiary.image_model} · 저장 폴더: {activeIllustrationDiary.relative_dir}
                      </span>
                      <span className="font-mono text-emerald-700 font-semibold">
                        문단 임베딩 {activeIllustrationDiary.paragraph_count}개 저장 완료
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="p-8 text-center space-y-2">
                    <span className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-amber-100 text-amber-700">
                      <ImageIcon className="w-6 h-6" aria-hidden="true" />
                    </span>
                    <p className="text-xs font-bold text-slate-700">
                      일기를 저장하면 내용과 날씨에 맞는 그림을 AI가 자동으로 그려줍니다
                    </p>
                    <p className="text-[11px] text-slate-500">
                      그림과 일기 본문은 사용자 암호 해시 대칭키로 암호화되어 로컬 <code className="font-mono">YYYY/MM</code> 폴더에 보관됩니다.
                    </p>
                  </div>
                )}
              </div>

              {/* 일기 본문 입력 (문단별 실시간 임베딩 트리거) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="diary-content-input" className="font-bold text-slate-800">
                    오늘의 일기 내용
                  </label>
                  <span className="text-[11px] font-mono text-slate-500">
                    줄 {currentLineCount} · 문단 {currentParagraphs.length}개
                  </span>
                </div>
                <textarea
                  id="diary-content-input"
                  data-testid="diary-content-input"
                  rows={8}
                  value={content}
                  onChange={(e) => {
                    const val = e.target.value;
                    activeParagraphIdxRef.current = detectActiveParagraphIndex(val, e.target.selectionStart);
                    setContent(val);
                  }}
                  onClick={(e) => {
                    activeParagraphIdxRef.current = detectActiveParagraphIndex(content, e.target.selectionStart);
                  }}
                  onKeyUp={(e) => {
                    activeParagraphIdxRef.current = detectActiveParagraphIndex(content, e.target.selectionStart);
                  }}
                  placeholder={
                    '오늘 있었던 일과 감정을 자유롭게 적어보세요.\n' +
                    '줄바꿈이나 빈 줄로 문단을 나누어 쓰면 각 문단마다 임베딩 벡터를 계산해 왼쪽에 유사한 과거 일기를 자동으로 찾아 보여줍니다.'
                  }
                  className="w-full rounded-xl border border-slate-300 bg-amber-50/20 px-4 py-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-200 leading-relaxed resize-y"
                />
              </div>

              {/* 저장 액션 바 */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
                <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                  <span>
                    {readingEntryId
                      ? '과거 일기 복호화 중...'
                      : '저장 시 일기+그림 암호화 (.diary.enc) 및 문단별 벡터 평문 저장 (.embeddings.json)'}
                  </span>
                </div>

                <button
                  type="submit"
                  disabled={savingDiary || !storageConfigured}
                  data-testid="diary-save-btn"
                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors shadow-sm"
                >
                  {savingDiary ? (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Save className="w-4 h-4" aria-hidden="true" />
                  )}
                  <span>
                    {savingDiary ? 'AI 그림 생성 · 암호화 저장 중...' : '그림 생성 및 암호화 저장'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
