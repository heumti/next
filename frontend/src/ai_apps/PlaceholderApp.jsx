import { useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';
import apiClient from '../api/client';
import { ServiceBadgeIcon } from '../components/ServiceIconCard';

export default function PlaceholderApp({ service }) {
  const [statusMessage, setStatusMessage] = useState('서비스 슬롯 연결 확인 중...');
  const [fatalError, setFatalError] = useState(null);

  useEffect(() => {
    let active = true;
    setFatalError(null);
    apiClient
      .post(`/api/ai-apps/${service.slug}/run`, {})
      .then((res) => {
        if (active) {
          setStatusMessage(
            res.data?.message ||
              '이 AI 서비스는 연결 슬롯만 준비된 상태입니다. 추후 독립 모듈이 연결됩니다.'
          );
        }
      })
      .catch((err) => {
        if (!active) return;
        const status = err.response?.status;
        if (!status || status >= 500) {
          setFatalError(
            new Error(
              err.response?.data?.detail ||
                `서비스(${service.slug}) 게이트웨이 연결 오류`
            )
          );
        }
      });

    return () => {
      active = false;
    };
  }, [service.slug]);

  if (fatalError) {
    throw fatalError;
  }

  return (
    <div className="rounded-2xl bg-white border border-slate-200 shadow-sm p-8">
      <div className="flex items-start gap-4 mb-6">
        <ServiceBadgeIcon
          iconKey={service.icon_key}
          badgeColor={service.badge_color}
        />
        <div>
          <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700 mb-2">
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            AI App Placeholder Slot
          </span>
          <h1 className="text-2xl font-bold text-slate-900">{service.name}</h1>
          <p className="text-sm text-slate-500 mt-1">{service.description}</p>
        </div>
      </div>

      <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
        <p className="text-sm font-medium text-slate-700">{statusMessage}</p>
        <p className="text-xs text-slate-500 mt-2">
          서비스 슬러그: <code>{service.slug}</code> · 독립 격리 컨테이너에서 실행 중
        </p>
      </div>
    </div>
  );
}
