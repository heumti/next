import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookMarked,
  CheckCircle2,
  Image as ImageIcon,
  Languages,
  Lightbulb,
  Loader2,
  MapPin,
  MessageSquare,
  Plus,
  RefreshCw,
  Send,
  Sparkles,
  Wand2,
} from 'lucide-react';
import { callEnglishStudy } from './api';
import { useAuth } from '../../context/AuthContext';

export default function EnglishStudyApp({ service }) {
  const slug = service.slug;
  const { user } = useAuth();
  const learnerName = (user?.name || user?.username || '').trim();

  const [loadingInit, setLoadingInit] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [noticeMsg, setNoticeMsg] = useState('');

  const [modelInfo, setModelInfo] = useState({
    provider: 'openai',
    model: '',
    image_provider: 'openai',
    image_model: '',
  });
  const [locations, setLocations] = useState([]);
  const [difficulties, setDifficulties] = useState([
    { id: 'beginner', label_ko: '초급 (쉬운 표현)' },
    { id: 'intermediate', label_ko: '중급 (실전 회화)' },
    { id: 'advanced', label_ko: '고급 (원어민 표현)' },
  ]);

  // Setup state
  const [mode, setMode] = useState('setup'); // 'setup' | 'chat'
  const [selectedLocationId, setSelectedLocationId] = useState('airport');
  const [customLocationName, setCustomLocationName] = useState('');
  const [extraSituationsByLoc, setExtraSituationsByLoc] = useState({});
  const [selectedSituationId, setSelectedSituationId] = useState('airport_1');
  const [difficulty, setDifficulty] = useState('intermediate');

  // AI situation generation & manual situation input
  const [aiHint, setAiHint] = useState('');
  const [generatingSituations, setGeneratingSituations] = useState(false);
  const [customSituationInput, setCustomSituationInput] = useState('');
  const [customPartnerRole, setCustomPartnerRole] = useState('');

  // Active conversation state
  const [activeSession, setActiveSession] = useState(null); // { location, situation, difficulty }
  const [startingChat, setStartingChat] = useState(false);
  const [sceneImageUrl, setSceneImageUrl] = useState('');
  const [sceneIsAiGenerated, setSceneIsAiGenerated] = useState(false);
  const [generatingScene, setGeneratingScene] = useState(false);
  const [sceneFallbackNotice, setSceneFallbackNotice] = useState('');
  const [messages, setMessages] = useState([]);
  const [recommendedExpressions, setRecommendedExpressions] = useState([]);
  const [showExpressions, setShowExpressions] = useState(false);
  const [draftMessage, setDraftMessage] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);
  const [visibleTranslations, setVisibleTranslations] = useState({});
  const [translatingIds, setTranslatingIds] = useState({});
  const [openFeedbackIds, setOpenFeedbackIds] = useState({});

  const messagesEndRef = useRef(null);

  const applyModelInfo = useCallback((res) => {
    if (!res) return;
    setModelInfo((prev) => ({
      provider: res.provider || prev.provider,
      model: res.model || prev.model,
      image_provider: res.image_provider || prev.image_provider,
      image_model: res.image_model || prev.image_model,
    }));
  }, []);

  const fetchInit = useCallback(async () => {
    setLoadingInit(true);
    setErrorMsg('');
    try {
      const res = await callEnglishStudy(slug, 'init');
      if (res) {
        applyModelInfo(res);
        const locs = Array.isArray(res.locations) ? res.locations : [];
        setLocations(locs);
        if (Array.isArray(res.difficulties) && res.difficulties.length > 0) {
          setDifficulties(res.difficulties);
        }
        if (locs.length > 0) {
          setSelectedLocationId(locs[0].id);
          setSelectedSituationId(locs[0].situations?.[0]?.id || '');
        }
      }
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || '영어 공부 설정 정보를 불러오지 못했습니다.');
    } finally {
      setLoadingInit(false);
    }
  }, [slug, applyModelInfo]);

  useEffect(() => {
    fetchInit();
  }, [fetchInit]);

  useEffect(() => {
    const onSettingsUpdated = () => {
      callEnglishStudy(slug, 'init')
        .then((res) => {
          if (res) applyModelInfo(res);
        })
        .catch(() => {});
    };
    window.addEventListener('ai-settings-updated', onSettingsUpdated);
    return () => window.removeEventListener('ai-settings-updated', onSettingsUpdated);
  }, [slug, applyModelInfo]);

  const currentLocation = useMemo(() => {
    return locations.find((l) => l.id === selectedLocationId) || locations[0] || null;
  }, [locations, selectedLocationId]);

  const availableSituations = useMemo(() => {
    if (!currentLocation) return [];
    const base = Array.isArray(currentLocation.situations) ? currentLocation.situations : [];
    const extras = extraSituationsByLoc[currentLocation.id] || [];
    return [...base, ...extras];
  }, [currentLocation, extraSituationsByLoc]);

  const selectedSituation = useMemo(() => {
    return (
      availableSituations.find((s) => s.id === selectedSituationId) ||
      availableSituations[0] ||
      null
    );
  }, [availableSituations, selectedSituationId]);

  const handleSelectLocation = (loc) => {
    setSelectedLocationId(loc.id);
    setErrorMsg('');
    setNoticeMsg('');
    const extras = extraSituationsByLoc[loc.id] || [];
    const first = loc.situations?.[0] || extras[0] || null;
    setSelectedSituationId(first?.id || '');
  };

  const handleGenerateSituations = async () => {
    if (!currentLocation) return;
    if (currentLocation.id === 'custom' && !customLocationName.trim()) {
      setErrorMsg('사용자 지정 장소 이름을 먼저 입력해 주세요. (예: 카페, 병원, 쇼핑몰)');
      return;
    }
    setErrorMsg('');
    setNoticeMsg('');
    setGeneratingSituations(true);
    try {
      const existingTitles = availableSituations.map((s) => s.title_ko);
      const res = await callEnglishStudy(slug, 'generate_situations', {
        location_id: currentLocation.id,
        custom_location_name:
          currentLocation.id === 'custom' ? customLocationName.trim() : undefined,
        existing_titles: existingTitles,
        user_hint: aiHint.trim() || undefined,
      });
      applyModelInfo(res);
      const added = Array.isArray(res?.situations) ? res.situations : [];
      if (added.length > 0) {
        setExtraSituationsByLoc((prev) => ({
          ...prev,
          [currentLocation.id]: [...(prev[currentLocation.id] || []), ...added],
        }));
        setSelectedSituationId(added[0].id);
        setAiHint('');
        setNoticeMsg(
          `'${res.location_name_ko || currentLocation.name_ko}'에 어울리는 AI 상황 ${added.length}개를 추가했습니다.`
        );
      }
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || 'AI 추가 상황을 생성하지 못했습니다.');
    } finally {
      setGeneratingSituations(false);
    }
  };

  const handleAddCustomSituation = (e) => {
    e.preventDefault();
    if (!currentLocation) return;
    const raw = customSituationInput.trim();
    if (!raw) {
      setErrorMsg('직접 설정할 상황 내용을 입력해 주세요.');
      return;
    }
    setErrorMsg('');
    const customId = `user_${Date.now()}`;
    const newSit = {
      id: customId,
      title_ko: raw,
      title_en: raw,
      partner_role:
        customPartnerRole.trim() ||
        currentLocation.default_partner_role ||
        'Conversation Partner',
      description_ko: '사용자가 직접 설정한 실전 영어 대화 상황입니다.',
      is_custom_situation: true,
    };
    setExtraSituationsByLoc((prev) => ({
      ...prev,
      [currentLocation.id]: [...(prev[currentLocation.id] || []), newSit],
    }));
    setSelectedSituationId(customId);
    setCustomSituationInput('');
    setCustomPartnerRole('');
    setNoticeMsg(`직접 입력한 상황 '${raw}'이(가) 선택되었습니다.`);
  };

  const requestAiSceneImage = useCallback(
    async (locObj, sitObj) => {
      if (!locObj || !sitObj) return;
      setGeneratingScene(true);
      setSceneFallbackNotice('');
      try {
        const imgRes = await callEnglishStudy(slug, 'generate_scene_image', {
          location: locObj,
          situation: sitObj,
        });
        applyModelInfo(imgRes);
        if (imgRes?.image_url) {
          setSceneImageUrl(imgRes.image_url);
          setSceneIsAiGenerated(true);
        }
        if (imgRes?.fallback_notice) {
          setSceneFallbackNotice(imgRes.fallback_notice);
        }
      } catch (err) {
        setSceneFallbackNotice(
          err.response?.data?.detail || 'AI 장면 그림을 생성하지 못했습니다.'
        );
      } finally {
        setGeneratingScene(false);
      }
    },
    [slug, applyModelInfo]
  );

  const startConversation = async (locOverride = null, sitOverride = null, diffOverride = null) => {
    const loc = locOverride || currentLocation;
    const sit = sitOverride || selectedSituation;
    const diff = diffOverride || difficulty;
    if (!loc || !sit) {
      setErrorMsg('대화할 장소와 상황을 선택해 주세요.');
      return;
    }
    if (loc.id === 'custom' && !customLocationName.trim() && !locOverride) {
      setErrorMsg('사용자 지정 장소 이름을 입력해 주세요. (예: 카페, 병원, 쇼핑몰)');
      return;
    }

    setErrorMsg('');
    setNoticeMsg('');
    setStartingChat(true);
    try {
      const res = await callEnglishStudy(slug, 'start_conversation', {
        location_id: loc.id,
        custom_location_name:
          loc.id === 'custom' ? (customLocationName.trim() || loc.name_ko) : undefined,
        location_name_ko: loc.id === 'custom' ? customLocationName.trim() || loc.name_ko : loc.name_ko,
        location_name_en: loc.id === 'custom' ? customLocationName.trim() || loc.name_en : loc.name_en,
        situation: sit,
        difficulty: diff,
        learner_name: learnerName || undefined,
      });
      applyModelInfo(res);
      const nextSession = {
        location: res.location,
        situation: res.situation,
        difficulty: res.difficulty || diff,
      };
      setActiveSession(nextSession);
      setMessages(res?.opening_message ? [res.opening_message] : []);
      setRecommendedExpressions(res?.recommended_expressions || []);
      setVisibleTranslations({});
      setOpenFeedbackIds({});
      setShowExpressions(false);
      setDraftMessage('');
      setSceneFallbackNotice('');
      setMode('chat');

      if (res?.requires_ai_scene_image || !res?.preset_scene_url) {
        setSceneImageUrl('');
        setSceneIsAiGenerated(false);
        requestAiSceneImage(res.location, res.situation);
      } else {
        setSceneImageUrl(res.preset_scene_url);
        setSceneIsAiGenerated(false);
      }
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || '영어 대화를 시작하지 못했습니다.');
    } finally {
      setStartingChat(false);
    }
  };

  const handleSendMessage = async (e) => {
    e.preventDefault();
    const trimmed = draftMessage.trim();
    if (!trimmed || !activeSession || sendingMsg) return;

    setErrorMsg('');
    setSendingMsg(true);
    try {
      const historyPayload = messages.slice(-12).map((m) => ({
        role: m.role,
        text: m.text,
      }));
      const res = await callEnglishStudy(slug, 'send_message', {
        location: activeSession.location,
        situation: activeSession.situation,
        difficulty: activeSession.difficulty,
        history: historyPayload,
        message: trimmed,
        learner_name: learnerName || undefined,
      });
      applyModelInfo(res);
      setMessages((prev) => {
        const next = [...prev];
        if (res?.user_message) next.push(res.user_message);
        if (res?.assistant_message) next.push(res.assistant_message);
        return next;
      });
      if (Array.isArray(res?.recommended_expressions)) {
        setRecommendedExpressions(res.recommended_expressions);
      }
      setDraftMessage('');
      setTimeout(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 60);
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || '메시지를 전송하지 못했습니다.');
    } finally {
      setSendingMsg(false);
    }
  };

  const handleToggleTranslate = async (msg) => {
    if (!msg?.message_id) return;
    const mid = msg.message_id;
    if (visibleTranslations[mid]) {
      setVisibleTranslations((prev) => ({ ...prev, [mid]: false }));
      return;
    }
    if (msg.korean_translation) {
      setVisibleTranslations((prev) => ({ ...prev, [mid]: true }));
      return;
    }
    setTranslatingIds((prev) => ({ ...prev, [mid]: true }));
    try {
      const res = await callEnglishStudy(slug, 'translate_message', { text: msg.text });
      if (res?.korean_translation) {
        setMessages((prev) =>
          prev.map((item) =>
            item.message_id === mid
              ? { ...item, korean_translation: res.korean_translation }
              : item
          )
        );
        setVisibleTranslations((prev) => ({ ...prev, [mid]: true }));
      }
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || '한국어 번역에 실패했습니다.');
    } finally {
      setTranslatingIds((prev) => ({ ...prev, [mid]: false }));
    }
  };

  return (
    <div className="space-y-5 text-base" data-testid="english-study-app">
      {/* 상단 헤더 */}
      <div className="rounded-2xl bg-white border border-slate-200 shadow-sm p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3.5">
            <img
              src="/service-icons/app-11.svg"
              alt="영어 공부"
              className="w-14 h-14 rounded-xl object-cover ring-1 ring-blue-200 shadow-xs shrink-0"
            />
            <div>
              <h1
                data-testid="english-study-title"
                className="text-2xl sm:text-3xl font-bold text-slate-900"
              >
                영어 공부
              </h1>
              <p className="text-sm text-slate-600 mt-0.5">
                장소와 상황을 선택해 실전 영어 대화를 연습하고, 어색한 표현은 자연스러운 영어 예시문으로 바로 교정받으세요.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm font-mono">
            <span
              data-testid="english-model-badge"
              className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 border border-blue-200 px-3 py-1 text-blue-800 font-semibold"
            >
              <Languages className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                Chat: {(modelInfo.provider || 'openai').toUpperCase()} · {modelInfo.model}
              </span>
            </span>
            {modelInfo.image_model && (
              <span
                data-testid="english-image-model-badge"
                className="inline-flex items-center gap-1.5 rounded-full bg-violet-50 border border-violet-200 px-3 py-1 text-violet-800 font-semibold"
              >
                <ImageIcon className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  Image: {(modelInfo.image_provider || 'openai').toUpperCase()} ·{' '}
                  {modelInfo.image_model}
                </span>
              </span>
            )}
          </div>
        </div>

        {errorMsg && (
          <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
            {errorMsg}
          </div>
        )}
        {noticeMsg && (
          <div className="mt-4 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm font-medium text-blue-900">
            {noticeMsg}
          </div>
        )}
      </div>

      {loadingInit ? (
        <div className="rounded-2xl bg-white border border-slate-200 p-12 text-center text-base text-slate-500">
          <Loader2 className="w-7 h-7 animate-spin mx-auto mb-2.5 text-blue-600" />
          영어 공부 장소와 상황을 준비하고 있습니다...
        </div>
      ) : mode === 'setup' ? (
        <div className="space-y-5" data-testid="english-setup-view">
          {/* 1단계: 장소 선택 (13개 장소) */}
          <div className="rounded-2xl bg-white border border-slate-200 shadow-sm p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg sm:text-xl font-bold text-slate-900 inline-flex items-center gap-2">
                <MapPin className="w-5 h-5 text-blue-600" aria-hidden="true" />
                <span>1. 영어로 대화할 장소 선택</span>
              </h2>
              <span className="text-xs sm:text-sm text-slate-500">
                총 {locations.length}개 장소 (사용자 지정 포함)
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2.5">
              {locations.map((loc) => {
                const selected = loc.id === selectedLocationId;
                return (
                  <button
                    key={loc.id}
                    type="button"
                    onClick={() => handleSelectLocation(loc)}
                    data-testid={`english-location-${loc.id}`}
                    className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-3 text-left transition-all ${
                      selected
                        ? 'border-blue-600 bg-blue-600 text-white shadow-sm ring-2 ring-blue-200'
                        : 'border-slate-200 bg-slate-50/70 text-slate-800 hover:border-blue-300 hover:bg-blue-50/60'
                    }`}
                  >
                    <span className="text-xl shrink-0" aria-hidden="true">
                      {loc.emoji}
                    </span>
                    <div className="min-w-0">
                      <div className="text-sm sm:text-base font-bold truncate">{loc.name_ko}</div>
                      <div
                        className={`text-xs truncate ${
                          selected ? 'text-blue-100' : 'text-slate-500'
                        }`}
                      >
                        {loc.name_en}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {selectedLocationId === 'custom' && (
              <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-4 space-y-2">
                <label
                  htmlFor="english-custom-location-input"
                  className="block text-sm font-bold text-blue-950"
                >
                  원하는 장소 이름을 직접 입력해 주세요
                </label>
                <input
                  id="english-custom-location-input"
                  type="text"
                  data-testid="english-custom-location-input"
                  value={customLocationName}
                  onChange={(e) => setCustomLocationName(e.target.value)}
                  placeholder="예: 스타벅스 카페, 현지 병원, 백화점, 도서관, 헬스장..."
                  className="w-full rounded-xl border border-blue-300 bg-white px-4 py-2.5 text-sm sm:text-base text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200"
                />
              </div>
            )}
          </div>

          {/* 2단계: 상황 선택 (기본 5개 + AI 추가 선정 + 사용자 직접 입력) */}
          {currentLocation && (
            <div className="rounded-2xl bg-white border border-slate-200 shadow-sm p-5 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg sm:text-xl font-bold text-slate-900 inline-flex items-center gap-2">
                  <MessageSquare className="w-5 h-5 text-blue-600" aria-hidden="true" />
                  <span>
                    2.{' '}
                    {currentLocation.id === 'custom' && customLocationName.trim()
                      ? customLocationName.trim()
                      : currentLocation.name_ko}{' '}
                    상황 선택
                  </span>
                </h2>
                <span className="text-xs sm:text-sm text-slate-500">
                  기본 6개 상황 (데이트 포함) · AI 추가 선정 · 직접 입력 가능
                </span>
              </div>

              {/* 상황 카드 목록 */}
              <div
                className="grid grid-cols-1 md:grid-cols-2 gap-3"
                data-testid="english-situation-list"
              >
                {availableSituations.map((sit, idx) => {
                  const selected = selectedSituation?.id === sit.id;
                  return (
                    <button
                      key={sit.id}
                      type="button"
                      onClick={() => setSelectedSituationId(sit.id)}
                      data-testid={`english-situation-${sit.id}`}
                      className={`text-left rounded-xl border p-4 space-y-1.5 transition-all ${
                        selected
                          ? 'border-blue-600 bg-blue-50/80 ring-2 ring-blue-200'
                          : 'border-slate-200 bg-white hover:border-blue-300 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-sm sm:text-base font-bold text-slate-900 leading-snug">
                          {idx + 1}. {sit.title_ko}
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          {sit.is_ai_generated && (
                            <span className="rounded-full bg-violet-100 border border-violet-200 px-2 py-0.5 text-xs font-bold text-violet-800">
                              AI 추천
                            </span>
                          )}
                          {sit.is_custom_situation && (
                            <span className="rounded-full bg-emerald-100 border border-emerald-200 px-2 py-0.5 text-xs font-bold text-emerald-800">
                              직접 입력
                            </span>
                          )}
                        </div>
                      </div>
                      {sit.title_en && sit.title_en !== sit.title_ko && (
                        <p className="text-xs sm:text-sm font-medium text-blue-700">
                          {sit.title_en}
                        </p>
                      )}
                      {sit.description_ko && (
                        <p className="text-xs sm:text-sm text-slate-600 leading-snug">
                          {sit.description_ko}
                        </p>
                      )}
                      <p className="text-xs text-slate-500 pt-0.5">
                        대화 상대: <strong className="text-slate-700">{sit.partner_role}</strong>
                      </p>
                    </button>
                  );
                })}
              </div>

              {/* AI 추가 상황 선정 + 사용자 직접 상황 입력 */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                {/* AI 추가 상황 선정 */}
                <div className="rounded-xl border border-violet-200 bg-violet-50/40 p-4 space-y-2.5">
                  <div className="flex items-center gap-1.5 text-sm font-bold text-violet-950">
                    <Wand2 className="w-4 h-4 text-violet-600" aria-hidden="true" />
                    <span>AI로 새로운 상황 추가 선정</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={aiHint}
                      onChange={(e) => setAiHint(e.target.value)}
                      data-testid="english-ai-hint-input"
                      placeholder="원하는 키워드 (선택, 예: 비상 상황, 할인, 알레르기)"
                      className="flex-1 min-w-[180px] rounded-xl border border-violet-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-violet-500 focus:outline-none focus:ring-2 focus:ring-violet-200"
                    />
                    <button
                      type="button"
                      onClick={handleGenerateSituations}
                      disabled={generatingSituations}
                      data-testid="english-generate-situations-btn"
                      className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-4 py-2 text-sm font-bold text-white hover:bg-violet-700 disabled:opacity-50 shrink-0"
                    >
                      {generatingSituations ? (
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <Sparkles className="w-4 h-4" aria-hidden="true" />
                      )}
                      <span>{generatingSituations ? '상황 생성 중...' : 'AI 추가 상황 생성'}</span>
                    </button>
                  </div>
                </div>

                {/* 사용자 직접 상황 입력 */}
                <form
                  onSubmit={handleAddCustomSituation}
                  className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-2.5"
                >
                  <div className="flex items-center gap-1.5 text-sm font-bold text-emerald-950">
                    <Plus className="w-4 h-4 text-emerald-600" aria-hidden="true" />
                    <span>사용자가 직접 상황 입력하기</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={customSituationInput}
                      onChange={(e) => setCustomSituationInput(e.target.value)}
                      data-testid="english-custom-situation-input"
                      placeholder="예: 와이파이 비밀번호 물어보고 충전기 빌리기"
                      className="flex-1 min-w-[180px] rounded-xl border border-emerald-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
                    />
                    <button
                      type="submit"
                      data-testid="english-add-custom-situation-btn"
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-700 shrink-0"
                    >
                      <Plus className="w-4 h-4" aria-hidden="true" />
                      <span>상황 추가</span>
                    </button>
                  </div>
                </form>
              </div>

              {/* 난이도 선택 + 대화 시작 버튼 */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold text-slate-700">회화 난이도:</span>
                  {difficulties.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => setDifficulty(d.id)}
                      data-testid={`english-difficulty-${d.id}`}
                      className={`rounded-full border px-3.5 py-1.5 text-sm font-bold transition-colors ${
                        difficulty === d.id
                          ? 'border-blue-600 bg-blue-600 text-white'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-blue-50'
                      }`}
                    >
                      {d.label_ko}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => startConversation()}
                  disabled={startingChat || !selectedSituation}
                  data-testid="english-start-chat-btn"
                  className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-6 py-3 text-base font-bold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50 transition-colors"
                >
                  {startingChat ? (
                    <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
                  ) : (
                    <MessageSquare className="w-5 h-5" aria-hidden="true" />
                  )}
                  <span>{startingChat ? '대화 준비 중...' : '이 상황으로 영어 대화 시작'}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        /* 실전 영어 회화 화면 */
        <div className="space-y-4" data-testid="english-chat-view">
          {/* 상단 장소·상황 맞춤 장면 그림 배너 */}
          <div
            data-testid="english-scene-banner"
            className="rounded-2xl bg-slate-900 border border-slate-200 shadow-sm overflow-hidden"
          >
            <div className="relative h-[448px] sm:h-[576px] w-full bg-gradient-to-br from-sky-900 via-blue-800 to-indigo-900">
              {generatingScene ? (
                <div
                  data-testid="english-scene-loading"
                  className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 text-white bg-slate-900/60"
                >
                  <Loader2 className="w-8 h-8 animate-spin text-sky-300" aria-hidden="true" />
                  <p className="text-sm sm:text-base font-bold">
                    AI가 &apos;{activeSession?.location?.name_ko}&apos; 상황에 맞는 그림을 그리고
                    있습니다...
                  </p>
                  <p className="text-xs text-sky-200 font-mono">
                    {(modelInfo.image_provider || 'openai').toUpperCase()} · {modelInfo.image_model}
                  </p>
                </div>
              ) : sceneImageUrl ? (
                <img
                  src={sceneImageUrl}
                  alt={`${activeSession?.location?.name_ko || ''} — ${activeSession?.situation?.title_ko || ''}`}
                  data-testid="english-scene-image"
                  className="w-full h-full object-cover object-[center_25%]"
                />
              ) : (
                <div className="absolute inset-0 flex items-center justify-center text-sky-100 text-sm">
                  장면 그림을 준비하고 있습니다...
                </div>
              )}

              {/* 상단 우측: AI 맞춤 그림 생성/재생성 버튼 */}
              <div className="absolute top-3 right-3 flex flex-wrap items-center gap-2">
                {sceneIsAiGenerated && (
                  <span
                    data-testid="english-scene-ai-badge"
                    className="inline-flex items-center gap-1 rounded-full bg-violet-600/90 backdrop-blur-xs px-3 py-1 text-xs font-bold text-white shadow-sm"
                  >
                    <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>AI 생성 장면</span>
                  </span>
                )}
                <button
                  type="button"
                  onClick={() =>
                    requestAiSceneImage(activeSession?.location, activeSession?.situation)
                  }
                  disabled={generatingScene}
                  data-testid="english-generate-scene-btn"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white/90 hover:bg-white backdrop-blur-xs px-3 py-1.5 text-xs sm:text-sm font-bold text-slate-800 shadow-sm disabled:opacity-50 transition-colors"
                >
                  <Wand2 className="w-3.5 h-3.5 text-violet-600" aria-hidden="true" />
                  <span>{sceneIsAiGenerated ? 'AI 그림 다시 그리기' : 'AI 맞춤 그림 그리기'}</span>
                </button>
              </div>

              {/* 하단 오버레이: 현재 장소·상황 캡션 */}
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/85 via-slate-950/45 to-transparent px-5 py-4 flex flex-wrap items-end justify-between gap-3">
                <div className="space-y-1 min-w-0 flex-1 text-white">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xl" aria-hidden="true">
                      {activeSession?.location?.emoji || '🌍'}
                    </span>
                    <span
                      data-testid="english-active-location"
                      className="rounded-full bg-blue-500/90 px-3 py-0.5 text-sm font-bold text-white"
                    >
                      {activeSession?.location?.name_ko} ({activeSession?.location?.name_en})
                    </span>
                    <span className="rounded-full bg-white/20 backdrop-blur-xs px-2.5 py-0.5 text-xs font-semibold text-white">
                      상대 역할: {activeSession?.situation?.partner_role}
                    </span>
                    <span className="rounded-full bg-indigo-500/80 px-2.5 py-0.5 text-xs font-semibold text-white">
                      {difficulties.find((d) => d.id === activeSession?.difficulty)?.label_ko ||
                        activeSession?.difficulty}
                    </span>
                  </div>
                  <h2
                    data-testid="english-active-situation"
                    className="text-lg sm:text-xl font-bold text-white leading-snug drop-shadow-xs"
                  >
                    {activeSession?.situation?.title_ko}
                  </h2>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      startConversation(
                        activeSession?.location,
                        activeSession?.situation,
                        activeSession?.difficulty
                      )
                    }
                    disabled={startingChat}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white/90 hover:bg-white px-3.5 py-2 text-sm font-semibold text-slate-800 shadow-xs"
                  >
                    <RefreshCw
                      className={`w-4 h-4 ${startingChat ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    <span>처음부터 다시</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('setup')}
                    data-testid="english-change-scenario-btn"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900/90 hover:bg-slate-950 border border-white/25 px-4 py-2 text-sm font-bold text-white shadow-xs"
                  >
                    <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                    <span>장소·상황 변경</span>
                  </button>
                </div>
              </div>
            </div>
            {sceneFallbackNotice && (
              <div className="bg-amber-50 border-t border-amber-200 px-4 py-2 text-xs text-amber-800">
                {sceneFallbackNotice}
              </div>
            )}
          </div>

          {/* 풀와이드 대화창 (대화 글자 1.5배 확대) */}
          <div className="rounded-2xl bg-white border border-slate-200 shadow-sm overflow-hidden flex flex-col min-h-[620px]">
            <div
              data-testid="english-messages-list"
              className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5 bg-slate-50/50 max-h-[580px]"
            >
              {messages.map((msg, idx) => {
                const isUser = msg.role === 'user';
                const showKo = Boolean(visibleTranslations[msg.message_id]);
                const isTranslating = Boolean(translatingIds[msg.message_id]);
                const fb = msg.feedback;

                return (
                  <div key={msg.message_id || idx} className="space-y-2.5">
                    <div className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
                      <div
                        className={`max-w-[88%] rounded-2xl px-5 py-4 text-[22px] sm:text-[24px] leading-relaxed shadow-xs space-y-2.5 ${
                          isUser
                            ? 'bg-blue-600 text-white rounded-br-sm'
                            : 'bg-white border border-slate-200 text-slate-900 rounded-bl-sm'
                        }`}
                      >
                        {!isUser && (
                          <span className="block text-sm font-bold text-blue-700">
                            {activeSession?.situation?.partner_role || 'English Partner'}
                          </span>
                        )}
                        <div className="whitespace-pre-wrap">{msg.text}</div>

                        {!isUser && (
                          <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleToggleTranslate(msg)}
                              disabled={isTranslating}
                              data-testid={`english-translate-btn-${msg.message_id}`}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-sm font-bold text-blue-800 hover:bg-blue-100 disabled:opacity-50"
                            >
                              {isTranslating ? (
                                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                              ) : (
                                <Languages className="w-4 h-4" aria-hidden="true" />
                              )}
                              <span>{showKo ? '한국어 번역 숨기기' : '한국어 번역'}</span>
                            </button>
                          </div>
                        )}

                        {!isUser && showKo && msg.korean_translation && (
                          <div
                            data-testid={`english-ko-translation-${msg.message_id}`}
                            className="rounded-xl border border-blue-200 bg-blue-50/70 p-3.5 text-[18px] sm:text-[20px] text-slate-800 whitespace-pre-wrap leading-relaxed"
                          >
                            <span className="block text-xs font-bold text-blue-800 mb-1">
                              한국어 번역
                            </span>
                            {msg.korean_translation}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* 사용자 영어 문장 피드백: 기본은 아이콘만 표시, 클릭 시 설명·예시문·추천 표현 열림 */}
                    {isUser && fb && (() => {
                      const fbKey = msg.message_id || `msg_${idx}`;
                      const isFbOpen = Boolean(openFeedbackIds[fbKey]);
                      const toggleFb = () =>
                        setOpenFeedbackIds((prev) => ({ ...prev, [fbKey]: !prev[fbKey] }));

                      return (
                        <div className="flex flex-col items-end gap-2">
                          <button
                            type="button"
                            onClick={toggleFb}
                            data-testid={
                              fb.is_natural
                                ? `english-natural-icon-${idx}`
                                : `english-correction-icon-${idx}`
                            }
                            aria-expanded={isFbOpen}
                            aria-label={
                              fb.is_natural
                                ? '자연스러운 표현 코멘트 및 추천 표현 보기'
                                : '교정 설명 및 자연스러운 영어 예시문 보기'
                            }
                            title={
                              fb.is_natural
                                ? '자연스러운 표현 코멘트 및 추천 표현 보기'
                                : '교정 설명 및 자연스러운 영어 예시문 보기'
                            }
                            className={`relative inline-flex items-center justify-center w-10 h-10 rounded-full border shadow-xs transition-all ${
                              fb.is_natural
                                ? isFbOpen
                                  ? 'border-emerald-500 bg-emerald-600 text-white ring-2 ring-emerald-200'
                                  : 'border-emerald-300 bg-emerald-50 text-emerald-600 hover:bg-emerald-100'
                                : isFbOpen
                                  ? 'border-amber-500 bg-amber-500 text-white ring-2 ring-amber-200'
                                  : 'border-amber-300 bg-amber-50 text-amber-600 hover:bg-amber-100'
                            }`}
                          >
                            {fb.is_natural ? (
                              <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
                            ) : (
                              <Lightbulb className="w-5 h-5" aria-hidden="true" />
                            )}
                            {!isFbOpen && !fb.is_natural && (
                              <span
                                className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-amber-500 ring-2 ring-white"
                                aria-hidden="true"
                              />
                            )}
                          </button>

                          {isFbOpen &&
                            (fb.is_natural ? (
                              <div
                                data-testid={`english-natural-badge-${idx}`}
                                className="w-full max-w-[88%] rounded-2xl border border-emerald-200 bg-emerald-50/90 p-4 space-y-2 shadow-xs"
                              >
                                <div className="inline-flex items-center gap-2 text-sm sm:text-base font-bold text-emerald-900">
                                  <CheckCircle2
                                    className="w-5 h-5 text-emerald-600 shrink-0"
                                    aria-hidden="true"
                                  />
                                  <span>{fb.praise_ko || '자연스러운 영어 표현이에요!'}</span>
                                </div>
                                {Array.isArray(fb.alternative_expressions) &&
                                  fb.alternative_expressions.length > 0 && (
                                    <div className="pt-1.5 border-t border-emerald-200/80 space-y-1.5">
                                      <span className="block text-xs font-bold text-emerald-800">
                                        같은 뜻의 다른 추천 표현
                                      </span>
                                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                        {fb.alternative_expressions.map((alt, aIdx) => (
                                          <div
                                            key={aIdx}
                                            className="rounded-xl bg-white border border-emerald-200 px-3.5 py-2 space-y-0.5"
                                          >
                                            <div className="flex items-center justify-between gap-2">
                                              <span className="text-sm sm:text-base font-bold text-slate-900">
                                                “{alt.en}”
                                              </span>
                                              {alt.nuance && (
                                                <span className="shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                                                  {alt.nuance}
                                                </span>
                                              )}
                                            </div>
                                            {alt.ko && (
                                              <p className="text-xs sm:text-sm text-slate-600">
                                                {alt.ko}
                                              </p>
                                            )}
                                          </div>
                                        ))}
                                      </div>
                                    </div>
                                  )}
                              </div>
                            ) : (
                              <div
                                data-testid={`english-correction-card-${idx}`}
                                className="w-full max-w-[88%] rounded-2xl border border-amber-300 bg-amber-50/90 p-4 sm:p-5 space-y-2.5 shadow-xs"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="inline-flex items-center gap-1.5 text-sm sm:text-base font-bold text-amber-950">
                                    <Lightbulb
                                      className="w-5 h-5 text-amber-600"
                                      aria-hidden="true"
                                    />
                                    <span>자연스러운 영어 예시문</span>
                                  </span>
                                  {fb.detected_issue_ko && (
                                    <span className="rounded-full bg-white border border-amber-200 px-3 py-0.5 text-xs font-bold text-amber-800">
                                      {fb.detected_issue_ko}
                                    </span>
                                  )}
                                </div>

                                {Array.isArray(fb.natural_examples) &&
                                  fb.natural_examples.length > 0 && (
                                    <ul className="space-y-2">
                                      {fb.natural_examples.map((ex, eIdx) => (
                                        <li
                                          key={eIdx}
                                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white border border-amber-200 px-4 py-2.5 text-[18px] sm:text-[20px] font-semibold text-slate-900"
                                        >
                                          <span>“{ex}”</span>
                                          <button
                                            type="button"
                                            onClick={() => setDraftMessage(ex)}
                                            className="rounded-lg bg-amber-100 hover:bg-amber-200 px-3 py-1 text-xs sm:text-sm font-bold text-amber-900 shrink-0"
                                          >
                                            입력창에 넣기
                                          </button>
                                        </li>
                                      ))}
                                    </ul>
                                  )}

                                {fb.explanation_ko && (
                                  <p className="text-sm sm:text-base text-amber-950 leading-relaxed">
                                    {fb.explanation_ko}
                                  </p>
                                )}
                              </div>
                            ))}
                        </div>
                      );
                    })()}
                  </div>
                );
              })}

              {sendingMsg && (
                <div className="flex items-center gap-2 text-base text-slate-500 pl-2">
                  <Loader2 className="w-5 h-5 animate-spin text-blue-600" aria-hidden="true" />
                  <span>상대방이 답변하고 문장을 살펴보고 있습니다...</span>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* 대화 중 추천 표현(아이콘 클릭 시 표시) + 입력창 */}
            <form
              onSubmit={handleSendMessage}
              className="border-t border-slate-200 bg-white p-4 sm:p-5 space-y-3.5"
            >
              {recommendedExpressions.length > 0 && showExpressions && (
                <div
                  className="grid grid-cols-1 md:grid-cols-2 gap-2.5"
                  data-testid="english-recommended-expressions-panel"
                >
                  {recommendedExpressions.map((expr, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setDraftMessage(expr.en)}
                      data-testid={`english-recommended-expr-${idx}`}
                      className="text-left rounded-xl border border-indigo-100 bg-indigo-50/45 hover:border-indigo-300 hover:bg-indigo-50 px-4 py-2.5 space-y-1 transition-colors"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-base font-bold text-slate-900 leading-snug">
                          {expr.en}
                        </span>
                        {expr.nuance && (
                          <span className="shrink-0 rounded-full bg-white border border-indigo-200 px-2 py-0.5 text-xs font-bold text-indigo-700">
                            {expr.nuance}
                          </span>
                        )}
                      </div>
                      {expr.ko && (
                        <p className="text-xs sm:text-sm text-slate-600">{expr.ko}</p>
                      )}
                    </button>
                  ))}
                </div>
              )}

              <div className="flex items-end gap-3">
                {recommendedExpressions.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowExpressions((v) => !v)}
                    data-testid="english-expressions-toggle-btn"
                    aria-expanded={showExpressions}
                    aria-label="추천 표현 보기"
                    title="추천 표현 보기"
                    className={`relative inline-flex items-center justify-center w-12 h-12 rounded-xl border transition-all shrink-0 ${
                      showExpressions
                        ? 'border-indigo-500 bg-indigo-600 text-white ring-2 ring-indigo-200'
                        : 'border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
                    }`}
                  >
                    <BookMarked className="w-6 h-6" aria-hidden="true" />
                    <span
                      className={`absolute -top-1.5 -right-1.5 min-w-[20px] h-5 px-1 rounded-full text-[11px] font-bold flex items-center justify-center shadow-xs ${
                        showExpressions
                          ? 'bg-white text-indigo-700'
                          : 'bg-indigo-600 text-white'
                      }`}
                    >
                      {recommendedExpressions.length}
                    </span>
                  </button>
                )}
                <textarea
                  rows={2}
                  data-testid="english-chat-input"
                  value={draftMessage}
                  onChange={(e) => setDraftMessage(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSendMessage(e);
                    }
                  }}
                  placeholder="영어로 자유롭게 말해 보세요! 어색한 문장이면 자연스러운 예시문을 따로 알려드립니다... (Enter 전송)"
                  className="flex-1 rounded-xl border border-slate-300 bg-slate-50 px-4 py-3 text-[20px] sm:text-[22px] text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-200 resize-none"
                />
                <button
                  type="submit"
                  disabled={sendingMsg || !draftMessage.trim()}
                  data-testid="english-chat-send-btn"
                  className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-6 py-4 text-base font-bold text-white hover:bg-blue-700 disabled:opacity-50 shrink-0"
                >
                  {sendingMsg ? (
                    <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Send className="w-5 h-5" aria-hidden="true" />
                  )}
                  <span>전송</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
