import { Suspense, useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import apiClient from '../api/client';
import Header from '../components/Header';
import ServiceErrorBoundary from '../components/ServiceErrorBoundary';
import { resolveAppComponent } from '../ai_apps/registry';
import { useUsageTracker } from '../hooks/useUsageTracker';

function ServiceMount({ slug, initialService }) {
  const matchedInitial =
    initialService && initialService.slug === slug ? initialService : null;
  const [service, setService] = useState(matchedInitial);
  const [loadError, setLoadError] = useState(null);

  useEffect(() => {
    if (matchedInitial) {
      setService(matchedInitial);
      setLoadError(null);
      return undefined;
    }
    let active = true;
    setService(null);
    setLoadError(null);
    apiClient
      .get(`/api/services/${slug}`)
      .then((res) => {
        if (active) setService(res.data);
      })
      .catch((err) => {
        if (active) {
          setLoadError(
            new Error(
              err.response?.data?.detail || `AI 서비스(${slug})를 불러올 수 없습니다.`
            )
          );
        }
      });

    return () => {
      active = false;
    };
  }, [slug, matchedInitial]);

  if (loadError) {
    throw loadError;
  }

  if (!service) {
    return (
      <div className="rounded-2xl bg-white border border-slate-200 p-8 text-center text-sm text-slate-500">
        서비스 환경을 준비하는 중...
      </div>
    );
  }

  const AppComponent = resolveAppComponent(slug);

  return (
    <Suspense
      fallback={
        <div className="rounded-2xl bg-white border border-slate-200 p-8 text-center text-sm text-slate-500">
          컴포넌트를 로드하는 중...
        </div>
      }
    >
      <AppComponent service={service} />
    </Suspense>
  );
}

export default function AppWorkspacePage() {
  const { slug } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const initialService = location.state?.service || null;

  const initialSessionId = searchParams.get('session');
  const { endSession } = useUsageTracker({
    slug,
    initialSessionId,
  });

  const handleReturnDashboard = async () => {
    await endSession();
    navigate('/');
  };

  const isTerminalPopup = slug === 'app-19' && searchParams.get('mode') === 'terminal';

  if (isTerminalPopup) {
    return (
      <div className="min-h-screen bg-slate-100 p-3 sm:p-4" data-testid="app-workspace-app-19-popup">
        <ServiceErrorBoundary slug={slug} onReset={() => window.close()}>
          <ServiceMount slug={slug} initialService={initialService} />
        </ServiceErrorBoundary>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50" data-testid={`app-workspace-${slug}`}>
      <Header />

      <div
        className={`${
          slug === 'app-01' ||
          slug === 'app-02' ||
          slug === 'app-05' ||
          slug === 'app-07' ||
          slug === 'app-08' ||
          slug === 'app-09' ||
          slug === 'app-10' ||
          slug === 'app-11' ||
          slug === 'app-13' ||
          slug === 'app-14' ||
          slug === 'app-15' ||
          slug === 'app-16' ||
          slug === 'app-17' ||
          slug === 'app-18' ||
          slug === 'app-19' ||
          slug === 'app-20' ||
          slug === 'next-pickit' ||
          slug === 'next-greenways' ||
          slug === 'next-careermate' ||
          slug === 'next-buddytrip'
            ? 'max-w-7xl px-3 sm:px-4 lg:px-5'
            : 'max-w-5xl px-4 sm:px-6 lg:px-8'
        } mx-auto py-4 sm:py-6`}
      >
        <ServiceErrorBoundary
          key={slug}
          slug={slug}
          onReturnDashboard={handleReturnDashboard}
        >
          <ServiceMount slug={slug} initialService={initialService} />
        </ServiceErrorBoundary>
      </div>
    </div>
  );
}
