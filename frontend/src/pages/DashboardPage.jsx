import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import apiClient from '../api/client';
import { useAuth } from '../context/AuthContext';
import AssistantChatbot from '../components/AssistantChatbot';
import Header from '../components/Header';
import RecommendBanner from '../components/RecommendBanner';
import ServiceIconCard from '../components/ServiceIconCard';
import TodayNewsSection from '../components/TodayNewsSection';
import TodayWeatherBanner from '../components/TodayWeatherBanner';
import { markServiceVisitedForSession } from '../utils/assistantChatStorage';

export default function DashboardPage() {
  const { token } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const justLoggedIn = Boolean(location.state?.justLoggedIn);
  const returnedFromService = Boolean(location.state?.returnedFromService);
  const [dashboard, setDashboard] = useState({
    personal_top3: [],
    global_top3: [],
    all_services: [],
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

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
  }, [fetchDashboard]);

  const handleSelectService = async (service) => {
    markServiceVisitedForSession(token);
    try {
      const res = await apiClient.post('/api/usage/start', {
        service_id: service.id,
      });
      const sessionId = res.data?.session_id;
      const target = sessionId
        ? `${service.route_path}?session=${sessionId}`
        : service.route_path;
      navigate(target);
    } catch {
      navigate(service.route_path);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <Header />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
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
            AI 서비스 목록을 불러오는 중...
          </div>
        ) : (
          <>
            <TodayWeatherBanner justLoggedIn={justLoggedIn} />

            <AssistantChatbot returnedFromService={returnedFromService} />

            <RecommendBanner
              personalTop3={dashboard.personal_top3}
              globalTop3={dashboard.global_top3}
              onSelectService={handleSelectService}
            />

            <TodayNewsSection />

            <hr className="border-slate-200 my-8" />

            <section
              data-testid="all-services-section"
              aria-labelledby="all-services-heading"
            >
              <div className="flex items-center justify-between mb-4">
                <h2
                  id="all-services-heading"
                  className="text-lg font-bold text-slate-900"
                >
                  전체 AI 서비스 (All Services)
                </h2>
                <span className="text-xs text-slate-500">
                  총 {dashboard.all_services.length}개 서비스
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-x-8 gap-y-8 justify-items-center">
                {dashboard.all_services.map((service) => (
                  <ServiceIconCard
                    key={service.id}
                    service={service}
                    onClick={handleSelectService}
                  />
                ))}
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
