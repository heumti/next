import { useCallback, useState } from 'react';
import apiClient from '../../api/client';
import { ServiceBadgeIcon } from '../../components/ServiceIconCard';
import ZodiacTab from './ZodiacTab';
import SajuTab from './SajuTab';
import WorkStyleTab from './WorkStyleTab';
import TarotTab from './TarotTab';

// 오늘의 쉼표 전용 UI. 이 폴더 밖의 다른 AI 앱, pages/, context/ 는 참조하지 않습니다.
const TABS = [
  { key: 'zodiac', label: '별자리 운세' },
  { key: 'saju', label: '사주 운세' },
  { key: 'tarot', label: '타로' },
  { key: 'test', label: '일하는 스타일' },
];

export default function DailyPauseApp({ service }) {
  const [tab, setTab] = useState('zodiac');
  const [fatalError, setFatalError] = useState(null);

  if (fatalError) {
    throw fatalError; // ServiceErrorBoundary가 이 앱 안에서만 격리 처리
  }

  // 네 탭이 같은 주소(/run)를 mode만 바꿔 부르므로, 호출과 오류 처리를 한곳에 모았습니다.
  // 4xx(입력 문제)는 { error }로 돌려 탭 안에 안내하고, 5xx·연결 실패는 던져서 오류 화면으로 넘깁니다.
  const run = useCallback(
    async (payload) => {
      try {
        const res = await apiClient.post(`/api/ai-apps/${service.slug}/run`, payload);
        return { result: res.data?.result ?? null };
      } catch (err) {
        const status = err.response?.status;
        if (!status || status >= 500) {
          setFatalError(new Error('서비스 오류'));
          return { result: null };
        }
        return { error: '입력값을 확인해 주세요.' };
      }
    },
    [service.slug]
  );

  return (
    <div className="rounded-2xl bg-white border border-slate-200 shadow-sm p-6 sm:p-8">
      <div className="flex items-start gap-4 mb-6">
        <ServiceBadgeIcon iconKey={service.icon_key} badgeColor={service.badge_color} />
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{service.name}</h1>
          <p className="text-sm text-slate-500 mt-1">{service.description}</p>
        </div>
      </div>

      <div role="tablist" className="flex gap-1 rounded-xl bg-slate-100 p-1 mb-6">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            data-testid={`daily-pause-tab-${t.key}`}
            onClick={() => setTab(t.key)}
            className={`flex-1 rounded-lg px-3 py-2 text-sm font-medium transition ${
              tab === t.key ? 'bg-white text-violet-700 shadow-sm' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* 탭을 바꿔도 입력·진행 중인 테스트가 사라지지 않도록, 지우지 않고 숨기기만 합니다. */}
      <div hidden={tab !== 'zodiac'}>
        <ZodiacTab run={run} />
      </div>
      <div hidden={tab !== 'saju'}>
        <SajuTab run={run} />
      </div>
      <div hidden={tab !== 'tarot'}>
        <TarotTab run={run} active={tab === 'tarot'} />
      </div>
      <div hidden={tab !== 'test'}>
        <WorkStyleTab run={run} active={tab === 'test'} />
      </div>
    </div>
  );
}
