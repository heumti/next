import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AlertTriangle, FolderCog, KeyRound, Sliders, X } from 'lucide-react';
import apiClient from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useDataDirectory } from '../context/DataDirectoryContext';
import AssistantChatbot from '../components/AssistantChatbot';
import Header from '../components/Header';
import HomeWidgets from '../components/HomeWidgets';
import LoginNoticeModal from '../components/LoginNoticeModal';
import RecommendBanner from '../components/RecommendBanner';
import ServiceIconCard from '../components/ServiceIconCard';
import { markServiceVisitedForSession } from '../utils/assistantChatStorage';

const LOCAL_FOLDER_REQUIRED_SLUGS = new Set(['app-09', 'app-10']);

const DEFAULT_CATEGORIES = ['그림', '게임', '주식', '일상생활', '역량강화', 'Tools'];

const CATEGORY_STYLE = {
  그림: {
    badge: 'bg-violet-50 text-violet-700 border-violet-200',
    dot: 'bg-violet-500',
    activeTab: 'bg-violet-600 text-white border-violet-600',
  },
  게임: {
    badge: 'bg-rose-50 text-rose-700 border-rose-200',
    dot: 'bg-rose-500',
    activeTab: 'bg-rose-600 text-white border-rose-600',
  },
  주식: {
    badge: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    dot: 'bg-emerald-500',
    activeTab: 'bg-emerald-600 text-white border-emerald-600',
  },
  일상생활: {
    badge: 'bg-amber-50 text-amber-800 border-amber-200',
    dot: 'bg-amber-500',
    activeTab: 'bg-amber-600 text-white border-amber-600',
  },
  역량강화: {
    badge: 'bg-sky-50 text-sky-800 border-sky-200',
    dot: 'bg-sky-500',
    activeTab: 'bg-sky-600 text-white border-sky-600',
  },
  Tools: {
    badge: 'bg-teal-50 text-teal-800 border-teal-200',
    dot: 'bg-teal-500',
    activeTab: 'bg-teal-600 text-white border-teal-600',
  },
  기타: {
    badge: 'bg-slate-100 text-slate-700 border-slate-200',
    dot: 'bg-slate-500',
    activeTab: 'bg-slate-800 text-white border-slate-800',
  },
};

const API_KEY_BLOCKED_SLUGS = new Set(['app-01', 'app-02', 'app-09']);
const MISSING_KEY_ISSUE_CODES = new Set([
  'missing_openai_key',
  'missing_nvidia_key',
  'missing_custom_api_key',
  'missing_custom_base_url',
]);

function isApiKeyBlockedWarning(warning) {
  if (!warning?.service?.slug || !API_KEY_BLOCKED_SLUGS.has(warning.service.slug)) {
    return false;
  }
  return (warning.issues || []).some((issue) => MISSING_KEY_ISSUE_CODES.has(issue.code));
}

export default function DashboardPage() {
  const { token } = useAuth();
  const dataDir = useDataDirectory();
  const navigate = useNavigate();
  const location = useLocation();
  const justLoggedIn = Boolean(location.state?.justLoggedIn);
  const returnedFromService = Boolean(location.state?.returnedFromService);
  const [dashboard, setDashboard] = useState({
    personal_top3: [],
    global_top3: [],
    all_services: [],
    category_order: DEFAULT_CATEGORIES,
  });
  const [readinessMap, setReadinessMap] = useState({});
  const [readinessLoaded, setReadinessLoaded] = useState(false);
  const [healthIssuesMap, setHealthIssuesMap] = useState({});
  const [healthChecks, setHealthChecks] = useState([]);
  const [healthLoaded, setHealthLoaded] = useState(false);
  const [announcements, setAnnouncements] = useState([]);
  const [announcementsLoaded, setAnnouncementsLoaded] = useState(false);
  const [loginNoticeOpen, setLoginNoticeOpen] = useState(false);
  const loginNoticeShownRef = useRef(false);
  const [prereqWarning, setPrereqWarning] = useState(null);
  // 비서 챗봇이 펼쳐져 있을 때만 그 오른쪽에 카드 칸을 둔다. 접으면 옆이 비므로 카드를 챗봇 아래로 내린다.
  const [assistantOpen, setAssistantOpen] = useState(true);
  const [selectedCategory, setSelectedCategory] = useState('전체');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchReadiness = useCallback(async () => {
    try {
      const res = await apiClient.get('/api/services/readiness');
      setReadinessMap(res.data?.services || {});
    } catch {
      // Do not block dashboard rendering if readiness check fails
    } finally {
      setReadinessLoaded(true);
    }
  }, []);

  const fetchHealthCheck = useCallback(async () => {
    try {
      const res = await apiClient.get('/api/services/health-check');
      setHealthIssuesMap(res.data?.issues_by_service || {});
      setHealthChecks(Array.isArray(res.data?.checks) ? res.data.checks : []);
    } catch {
      setHealthIssuesMap({});
      setHealthChecks([]);
    } finally {
      setHealthLoaded(true);
    }
  }, []);

  const fetchAnnouncements = useCallback(async () => {
    try {
      const res = await apiClient.get('/api/announcements/active');
      setAnnouncements(Array.isArray(res.data) ? res.data : []);
    } catch {
      setAnnouncements([]);
    } finally {
      setAnnouncementsLoaded(true);
    }
  }, []);

  const fetchDashboard = useCallback(async () => {
    setError('');
    try {
      const res = await apiClient.get('/api/services/dashboard');
      setDashboard(res.data);
    } catch (err) {
      setError(
        err.response?.data?.detail || '대시보드 데이터를 불러오지 못했습니다.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDashboard();
    fetchReadiness();
    fetchHealthCheck();
    fetchAnnouncements();
  }, [fetchDashboard, fetchReadiness, fetchHealthCheck, fetchAnnouncements]);

  const restrictedApps = useMemo(() => {
    const services = dashboard.all_services || [];
    const list = [];
    const dbCheck = healthChecks.find((c) => c.id === 'database');
    if (dbCheck && dbCheck.status === 'error') {
      list.push({
        slug: 'portal-database',
        name: dbCheck.name,
        reasons: [dbCheck.message],
        hints: ['env_config'],
      });
    }
    for (const svc of services) {
      const reasons = [];
      const hints = [];
      for (const issue of readinessMap[svc.slug] || []) {
        reasons.push(issue.title);
        if (issue.action_hint) hints.push(issue.action_hint);
      }
      for (const issue of healthIssuesMap[svc.slug] || []) {
        reasons.push(issue.title);
        if (issue.action_hint) hints.push(issue.action_hint);
      }
      if (LOCAL_FOLDER_REQUIRED_SLUGS.has(svc.slug)) {
        if (dataDir.status === 'unset') {
          reasons.push('내 PC 데이터 폴더 미설정 (상단 [설정] → [폴더 설정] 필요)');
          hints.push('folder_settings');
        } else if (dataDir.status === 'needs-permission') {
          reasons.push('내 PC 데이터 폴더 접근 권한 재허용 필요');
          hints.push('folder_settings');
        } else if (dataDir.status === 'unsupported') {
          reasons.push('현재 브라우저에서 로컬 폴더 저장 미지원');
          hints.push('folder_settings');
        }
      }
      if (reasons.length > 0) {
        list.push({ slug: svc.slug, name: svc.name, reasons, hints });
      }
    }
    return list;
  }, [dashboard.all_services, readinessMap, healthIssuesMap, healthChecks, dataDir.status]);

  useEffect(() => {
    if (!justLoggedIn || loginNoticeShownRef.current) return;
    if (
      loading ||
      !readinessLoaded ||
      !healthLoaded ||
      !announcementsLoaded ||
      dataDir.status === 'loading'
    ) {
      return;
    }
    loginNoticeShownRef.current = true;
    // Clear justLoggedIn from history state so browser reload does not re-open the login popup
    navigate(location.pathname, { replace: true, state: null });
    if (announcements.length > 0 || restrictedApps.length > 0) {
      setLoginNoticeOpen(true);
    }
  }, [
    justLoggedIn,
    loading,
    readinessLoaded,
    healthLoaded,
    announcementsLoaded,
    dataDir.status,
    announcements.length,
    restrictedApps.length,
    navigate,
    location.pathname,
  ]);

  useEffect(() => {
    const onSettingsUpdated = () => {
      fetchReadiness();
    };
    window.addEventListener('ai-settings-updated', onSettingsUpdated);
    return () => window.removeEventListener('ai-settings-updated', onSettingsUpdated);
  }, [fetchReadiness]);

  // query: 메인 카드가 서비스 안의 특정 화면을 바로 열고 싶을 때 주소에 붙일 값 (예: { tab: 'garden' })
  const proceedOpenService = async (service, query = {}) => {
    markServiceVisitedForSession(token);
    const params = new URLSearchParams(query);
    try {
      const res = await apiClient.post('/api/usage/start', {
        service_id: service.id,
      });
      const sessionId = res.data?.session_id;
      if (sessionId) params.set('session', sessionId);
    } catch {
      // 이용 기록을 시작하지 못해도 서비스는 열어 준다
    }
    const search = params.toString();
    navigate(search ? `${service.route_path}?${search}` : service.route_path);
  };

  const handleSelectService = async (service, query = {}) => {
    const issues = [...(readinessMap[service.slug] || [])];

    if (LOCAL_FOLDER_REQUIRED_SLUGS.has(service.slug)) {
      if (dataDir.status === 'unset') {
        issues.push({
          code: 'missing_local_folder',
          title: '내 PC 데이터 폴더가 설정되지 않았습니다',
          detail:
            '이 서비스는 서버가 아닌 내 PC 로컬 폴더에 데이터를 저장합니다. 상단 헤더의 [폴더 설정] 버튼에서 저장 폴더를 먼저 지정해 주세요.',
          action_hint: 'folder_settings',
        });
      } else if (dataDir.status === 'needs-permission') {
        issues.push({
          code: 'needs_local_folder_permission',
          title: '내 PC 데이터 폴더 접근 권한 허용이 필요합니다',
          detail:
            '브라우저가 재시작되어 폴더 접근 권한이 초기화되었습니다. 상단 헤더의 [폴더 설정]에서 접근 권한을 다시 허용해 주세요.',
          action_hint: 'folder_settings',
        });
      } else if (dataDir.status === 'unsupported') {
        issues.push({
          code: 'unsupported_local_folder',
          title: '현재 브라우저에서는 로컬 폴더 저장이 지원되지 않습니다',
          detail:
            'Chrome 또는 Edge 브라우저로 접속한 뒤 상단 헤더의 [폴더 설정]에서 폴더를 지정해 주세요.',
          action_hint: 'folder_settings',
        });
      }
    }

    if (issues.length > 0) {
      setPrereqWarning({ service, issues, query });
      return;
    }

    await proceedOpenService(service, query);
  };

  const categoryOrder = useMemo(() => {
    const baseOrder =
      Array.isArray(dashboard.category_order) && dashboard.category_order.length > 0
        ? dashboard.category_order.filter((c) => c !== '기타')
        : DEFAULT_CATEGORIES;
    const hasUncategorized = (dashboard.all_services || []).some((svc) => {
      const cats = Array.isArray(svc.categories) ? svc.categories : [];
      return !cats.some((cat) => cat !== '기타' && baseOrder.includes(cat));
    });
    return hasUncategorized ? [...baseOrder, '기타'] : baseOrder;
  }, [dashboard.category_order, dashboard.all_services]);

  // Group services by category; a single service can belong to multiple categories.
  // '기타' appears only when at least one service does not belong to any other category.
  const categorizedSections = useMemo(() => {
    const nonOtherCategories = categoryOrder.filter((c) => c !== '기타');
    return categoryOrder.map((category) => {
      const services = (dashboard.all_services || []).filter((svc) => {
        const cats =
          Array.isArray(svc.categories) && svc.categories.length > 0 ? svc.categories : ['기타'];
        if (category === '기타') {
          return !cats.some((c) => c !== '기타' && nonOtherCategories.includes(c));
        }
        return cats.includes(category);
      });
      return { category, services };
    });
  }, [categoryOrder, dashboard.all_services]);

  const visibleSections = useMemo(() => {
    if (selectedCategory === '전체') return categorizedSections;
    return categorizedSections.filter((sec) => sec.category === selectedCategory);
  }, [categorizedSections, selectedCategory]);

  // Ensure each service slug keeps a unique primary `service-icon-${slug}` testid on first appearance
  const renderedSections = useMemo(() => {
    const seenSlugs = new Set();
    return visibleSections.map((sec) => ({
      ...sec,
      items: sec.services.map((service) => {
        const isFirstOccurrence = !seenSlugs.has(service.slug);
        seenSlugs.add(service.slug);
        return {
          service,
          testId: isFirstOccurrence
            ? `service-icon-${service.slug}`
            : `service-icon-${service.slug}-${sec.category}`,
        };
      }),
    }));
  }, [visibleSections]);

  return (
    <div className="min-h-screen bg-slate-50">
      <Header />

      <main className="max-w-7xl mx-auto px-3 sm:px-4 lg:px-5 py-8">
        {error && (
          <div
            role="alert"
            className="mb-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {error}
          </div>
        )}

        {loading ? (
          <div className="py-20 text-center text-sm text-slate-500">
            서비스 목록을 불러오는 중...
          </div>
        ) : (
          <>
            {/* 넓은 화면(1280px 이상)에서만 두 칸. 카드가 없거나 숨으면 챗봇이 전체 폭을 쓴다(flex-1). */}
            <div className={assistantOpen ? 'xl:flex xl:gap-5' : ''}>
              <div className="min-w-0 flex-1">
                <AssistantChatbot
                  returnedFromService={returnedFromService}
                  onOpenChange={setAssistantOpen}
                />
              </div>
              <HomeWidgets
                services={dashboard.all_services}
                onOpen={handleSelectService}
                side={assistantOpen}
              />
            </div>

            <RecommendBanner
              personalTop3={dashboard.personal_top3}
              globalTop3={dashboard.global_top3}
              allServices={dashboard.all_services}
              onSelectService={handleSelectService}
            />

            <hr className="border-slate-200 my-8" />

            <section
              data-testid="all-services-section"
              aria-labelledby="all-services-heading"
              className="space-y-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2
                    id="all-services-heading"
                    className="text-lg font-bold text-slate-900"
                  >
                    전체 서비스 (All Services)
                  </h2>
                </div>
                <span className="text-xs text-slate-500">
                  총 {dashboard.all_services.length}개 서비스
                </span>
              </div>

              {/* 카테고리 필터 탭 */}
              <div
                data-testid="service-category-tabs"
                className="flex flex-wrap items-center gap-2"
                role="tablist"
                aria-label="서비스 카테고리"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={selectedCategory === '전체'}
                  data-testid="service-category-tab-전체"
                  onClick={() => setSelectedCategory('전체')}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-bold transition-colors ${
                    selectedCategory === '전체'
                      ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <span>전체</span>
                  <span className="font-mono opacity-80">({dashboard.all_services.length})</span>
                </button>
                {categorizedSections.map(({ category, services }) => {
                  const style = CATEGORY_STYLE[category] || CATEGORY_STYLE.기타;
                  const active = selectedCategory === category;
                  return (
                    <button
                      key={category}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      data-testid={`service-category-tab-${category}`}
                      onClick={() => setSelectedCategory(category)}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-bold transition-colors ${
                        active
                          ? `${style.activeTab} shadow-xs`
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <span
                        className={`w-2 h-2 rounded-full ${active ? 'bg-white/90' : style.dot}`}
                        aria-hidden="true"
                      />
                      <span>{category}</span>
                      <span className="font-mono opacity-80">({services.length})</span>
                    </button>
                  );
                })}
              </div>

              {/* 카테고리별 서비스 그룹 (한 줄에 최대 4개 아이콘, 2/3 좌우 여백) */}
              <div
                className={
                  renderedSections.length === 1
                    ? 'max-w-[600px]'
                    : 'grid grid-cols-1 xl:grid-cols-2 gap-4'
                }
              >
                {renderedSections.map(({ category, items }) => {
                  const style = CATEGORY_STYLE[category] || CATEGORY_STYLE.기타;
                  return (
                    <div
                      key={category}
                      data-testid={`service-category-section-${category}`}
                      className="rounded-2xl bg-white/80 border border-slate-200/90 px-3.5 py-4 shadow-xs space-y-3.5"
                    >
                      <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                        <div className="flex items-center gap-2">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${style.badge}`}
                          >
                            <span className={`w-2 h-2 rounded-full ${style.dot}`} aria-hidden="true" />
                            <span>{category}</span>
                          </span>
                          <span className="text-xs text-slate-500 font-medium">
                            {items.length}개 서비스
                          </span>
                        </div>
                      </div>

                      {items.length === 0 ? (
                        <div className="py-6 text-center text-xs text-slate-400">
                          해당 카테고리에 등록된 서비스가 없습니다.
                        </div>
                      ) : (
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-3 sm:gap-x-4 gap-y-4 w-fit max-w-full">
                          {items.map(({ service, testId }) => (
                            <ServiceIconCard
                              key={`${category}-${service.id}`}
                              service={service}
                              category={category}
                              testId={testId}
                              onClick={handleSelectService}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          </>
        )}
      </main>

      {/* 서비스 실행 전 누락 설정 경고 모달 */}
      {prereqWarning && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="서비스 실행 전 설정 확인"
          data-testid="service-prereq-modal"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPrereqWarning(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="w-full max-w-lg rounded-2xl bg-white border border-amber-200 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between gap-3 px-5 py-4 bg-amber-50 border-b border-amber-200">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-amber-500 text-white inline-flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <h2 className="text-base font-bold text-slate-900 truncate">
                    {prereqWarning.service.name} 실행 전 설정 필요
                  </h2>
                  <p className="text-xs text-amber-900/80">
                    아래 설정이 누락되어 일부 또는 전체 기능이 정상 동작하지 않을 수 있습니다.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPrereqWarning(null)}
                aria-label="닫기"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-white hover:text-slate-800"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5 space-y-3 max-h-[60vh] overflow-y-auto">
              {prereqWarning.issues.map((issue) => (
                <div
                  key={issue.code}
                  data-testid={`prereq-issue-${issue.code}`}
                  className="rounded-xl border border-rose-200 bg-rose-50/60 p-3.5 space-y-1"
                >
                  <div className="flex items-center gap-1.5 text-sm font-bold text-rose-900">
                    {issue.action_hint === 'folder_settings' ? (
                      <FolderCog className="w-4 h-4 text-rose-600 shrink-0" aria-hidden="true" />
                    ) : issue.action_hint === 'model_settings' ? (
                      <Sliders className="w-4 h-4 text-rose-600 shrink-0" aria-hidden="true" />
                    ) : (
                      <KeyRound className="w-4 h-4 text-rose-600 shrink-0" aria-hidden="true" />
                    )}
                    <span>{issue.title}</span>
                  </div>
                  <p className="text-xs text-slate-700 leading-relaxed pl-5.5">
                    {issue.detail}
                  </p>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 px-5 py-3.5 bg-slate-50 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setPrereqWarning(null)}
                data-testid="prereq-close-btn"
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
              >
                {isApiKeyBlockedWarning(prereqWarning)
                  ? 'Main 화면으로 돌아가기'
                  : '닫고 설정 먼저 업데이트'}
              </button>
              {!isApiKeyBlockedWarning(prereqWarning) && (
                <button
                  type="button"
                  onClick={async () => {
                    const { service: targetSvc, query } = prereqWarning;
                    setPrereqWarning(null);
                    await proceedOpenService(targetSvc, query);
                  }}
                  data-testid="prereq-proceed-btn"
                  className="rounded-xl bg-amber-600 hover:bg-amber-700 px-4 py-2 text-xs font-bold text-white shadow-xs"
                >
                  그래도 열기
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <LoginNoticeModal
        isOpen={loginNoticeOpen}
        onClose={() => setLoginNoticeOpen(false)}
        announcements={announcements}
        restrictedApps={restrictedApps}
      />
    </div>
  );
}
