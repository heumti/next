import { Globe, UserCheck } from 'lucide-react';
import { getServiceImageUrl } from './ServiceIconCard';

export function formatDurationShort(seconds) {
  const s = Math.max(0, Number(seconds) || 0);
  if (s < 60) return `${s}초`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return rem > 0 ? `${m}분 ${rem}초` : `${m}분`;
}

export default function RecommendBanner({ personalTop3, globalTop3, onSelectService }) {
  return (
    <section aria-label="추천 AI 서비스" className="mb-10">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-bold text-slate-900">
          추천 AI 서비스 <span className="text-sm font-normal text-slate-500">(클릭 빈도 및 연결시간 기반)</span>
        </h2>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Personal Top 3 */}
        <div
          data-testid="personal-top3-section"
          className="rounded-2xl bg-white border border-indigo-100 shadow-sm p-5"
        >
          <div className="flex items-center gap-2 mb-4">
            <UserCheck className="w-5 h-5 text-indigo-600" aria-hidden="true" />
            <h3 className="font-bold text-slate-900">나의 추천 Top 3 (개인별)</h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {personalTop3.slice(0, 3).map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectService(item)}
                data-testid={`personal-rec-item-${idx}`}
                data-slug={item.slug}
                className="group flex flex-col items-start gap-2.5 p-3 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-indigo-50/60 hover:border-indigo-300 text-left transition-colors"
              >
                <div className="w-full flex items-start justify-between gap-2">
                  <div className="w-12 h-12 rounded-xl overflow-hidden bg-slate-900 ring-1 ring-slate-200/80 shrink-0">
                    <img
                      src={getServiceImageUrl(item.slug)}
                      alt={item.name}
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                  </div>
                  {item.is_fallback ? (
                    <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-slate-200 text-slate-700">
                      기본 추천
                    </span>
                  ) : (
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700">
                      {idx + 1}위
                    </span>
                  )}
                </div>
                <div className="w-full">
                  <div className="font-semibold text-sm text-slate-900 truncate">
                    {item.name}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {item.my_clicks}회 · {formatDurationShort(item.my_duration_seconds)}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Global Top 3 */}
        <div
          data-testid="global-top3-section"
          className="rounded-2xl bg-white border border-emerald-100 shadow-sm p-5"
        >
          <div className="flex items-center gap-2 mb-4">
            <Globe className="w-5 h-5 text-emerald-600" aria-hidden="true" />
            <h3 className="font-bold text-slate-900">전체 인기 Top 3 (전체 사용자)</h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {globalTop3.slice(0, 3).map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectService(item)}
                data-testid={`global-rec-item-${idx}`}
                data-slug={item.slug}
                className="group flex flex-col items-start gap-2.5 p-3 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-emerald-50/60 hover:border-emerald-300 text-left transition-colors"
              >
                <div className="w-full flex items-start justify-between gap-2">
                  <div className="w-12 h-12 rounded-xl overflow-hidden bg-slate-900 ring-1 ring-slate-200/80 shrink-0">
                    <img
                      src={getServiceImageUrl(item.slug)}
                      alt={item.name}
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                  </div>
                  {item.is_fallback ? (
                    <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-slate-200 text-slate-700">
                      기본 추천
                    </span>
                  ) : (
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">
                      {idx + 1}위
                    </span>
                  )}
                </div>
                <div className="w-full">
                  <div className="font-semibold text-sm text-slate-900 truncate">
                    {item.name}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {item.total_clicks}회 · {formatDurationShort(item.total_duration_seconds)}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
