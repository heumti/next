import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import apiClient from '../api/client';
import Header from '../components/Header';
import HomeWidgets from '../components/HomeWidgets';
import RecommendBanner from '../components/RecommendBanner';
import ServiceIconCard from '../components/ServiceIconCard';

export default function DashboardPage() {
  const navigate = useNavigate();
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

  // query: 메인 카드가 서비스 안의 특정 화면을 바로 열고 싶을 때 주소에 붙일 값 (예: { tab: 'garden' })
  const handleSelectService = async (service, query = {}) => {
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
            <HomeWidgets services={dashboard.all_services} onOpen={handleSelectService} />

            <RecommendBanner
              personalTop3={dashboard.personal_top3}
              globalTop3={dashboard.global_top3}
              onSelectService={handleSelectService}
            />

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

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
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
