import { useCallback, useEffect, useState } from 'react';
import {
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  Crosshair,
  Droplets,
  MapPin,
  RefreshCw,
  Search,
  Sun,
  Thermometer,
  Umbrella,
  Wind,
} from 'lucide-react';
import apiClient from '../api/client';
import { useAuth } from '../context/AuthContext';

const DEFAULT_CITY = '수원';
const QUICK_CITIES = ['수원', '서울', '부산', '제주'];

function WeatherIcon({ iconKey }) {
  switch (iconKey) {
    case 'clear':
      return <Sun className="w-7 h-7 text-amber-500" aria-hidden="true" />;
    case 'cloudy':
      return <Cloud className="w-7 h-7 text-slate-500" aria-hidden="true" />;
    case 'fog':
      return <CloudFog className="w-7 h-7 text-slate-400" aria-hidden="true" />;
    case 'rain':
      return <CloudRain className="w-7 h-7 text-sky-600" aria-hidden="true" />;
    case 'snow':
      return <CloudSnow className="w-7 h-7 text-cyan-500" aria-hidden="true" />;
    case 'thunder':
      return (
        <CloudLightning className="w-7 h-7 text-indigo-600" aria-hidden="true" />
      );
    default:
      return <CloudSun className="w-7 h-7 text-sky-500" aria-hidden="true" />;
  }
}

function getLocationSourceBadge(locationSource) {
  if (locationSource === 'ip') {
    return {
      label: 'IP 기반 자동 감지',
      className: 'bg-emerald-50 border-emerald-200 text-emerald-700',
    };
  }
  if (locationSource === 'manual') {
    return {
      label: '직접 선택',
      className: 'bg-sky-50 border-sky-200 text-sky-700',
    };
  }
  return {
    label: '기본 지역 (수원)',
    className: 'bg-slate-100 border-slate-200 text-slate-600',
  };
}

export default function TodayWeatherBanner({ justLoggedIn = false }) {
  const { user } = useAuth();
  // null = auto-detect from client IP (with automatic fallback to 수원 on backend)
  const [manualCity, setManualCity] = useState(null);
  const [activeCity, setActiveCity] = useState(DEFAULT_CITY);
  const [cityInput, setCityInput] = useState('');
  const [weather, setWeather] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadWeather = useCallback(async (city = null, forceRefresh = false) => {
    const explicitCity = city && city.trim() ? city.trim() : null;
    setManualCity(explicitCity);

    if (forceRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    try {
      const params = {};
      if (explicitCity) params.city = explicitCity;
      if (forceRefresh) params.refresh = true;

      const res = await apiClient.get('/api/weather/today', {
        params: Object.keys(params).length > 0 ? params : undefined,
      });
      setWeather(res.data);
      const resolvedCity = res.data.city || explicitCity || DEFAULT_CITY;
      setActiveCity(resolvedCity);
      setCityInput(resolvedCity);
    } catch (err) {
      const fallbackCity = explicitCity || DEFAULT_CITY;
      setWeather({
        city: fallbackCity,
        resolved_location: fallbackCity,
        condition: '조회 실패',
        icon_key: 'cloudy',
        advice: '잠시 후 새로고침을 눌러 다시 확인해 주세요.',
        summary: `${fallbackCity}의 오늘 날씨 정보를 불러오지 못했습니다.`,
        location_source: explicitCity ? 'manual' : 'default_fallback',
        error:
          err.response?.data?.detail ||
          `${fallbackCity}의 실시간 날씨를 불러오지 못했습니다.`,
      });
      setActiveCity(fallbackCity);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  // On login / initial mount: omit `city` so backend auto-detects from IP (fallback: 수원)
  useEffect(() => {
    loadWeather(null, false);
  }, [loadWeather]);

  const handleCitySearch = (e) => {
    e.preventDefault();
    const trimmed = cityInput.trim();
    if (!trimmed) return;
    loadWeather(trimmed, false);
  };

  const sourceBadge = weather
    ? getLocationSourceBadge(weather.location_source)
    : null;

  return (
    <section
      data-testid="today-weather-banner"
      aria-labelledby="today-weather-heading"
      className="mb-6 rounded-2xl bg-gradient-to-r from-sky-50 via-white to-indigo-50 border border-sky-200/80 shadow-sm p-4 sm:p-5"
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        {/* 왼쪽: 날씨 요약 및 상세 수치 */}
        <div className="flex items-start sm:items-center gap-3.5 min-w-0">
          <div className="w-12 h-12 rounded-2xl bg-white border border-sky-100 shadow-xs flex items-center justify-center shrink-0">
            <WeatherIcon iconKey={weather?.icon_key} />
          </div>

          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="today-weather-heading"
                className="text-sm font-bold text-slate-900 flex items-center gap-1.5"
              >
                <MapPin className="w-3.5 h-3.5 text-sky-600" aria-hidden="true" />
                <span data-testid="weather-city-label">
                  {weather?.resolved_location || activeCity}
                </span>
                <span className="text-slate-400 font-normal">·</span>
                <span>오늘의 날씨</span>
              </h2>
              {justLoggedIn && user?.name && (
                <span
                  data-testid="weather-login-welcome"
                  className="inline-flex items-center rounded-full bg-indigo-100 text-indigo-700 px-2.5 py-0.5 text-[11px] font-semibold"
                >
                  {user.name}님 환영합니다
                </span>
              )}
              {sourceBadge && !loading && (
                <span
                  data-testid="weather-location-source"
                  data-location-source={weather?.location_source || 'default_fallback'}
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${sourceBadge.className}`}
                >
                  {sourceBadge.label}
                </span>
              )}
              {weather?.source && !weather?.error && (
                <span
                  data-testid="weather-cache-badge"
                  className="rounded-full bg-white/80 border border-slate-200 px-2 py-0.5 text-[10px] font-medium text-slate-500"
                >
                  {weather.cached
                    ? `로컬 DB 캐시${weather.hour_slot ? ` (${weather.hour_slot.slice(-2)}시 기준)` : ''}`
                    : `인터넷 실시간 (${weather.source})`}
                </span>
              )}
            </div>

            {loading ? (
              <p className="text-xs text-slate-500">
                접속 IP 기반으로 현재 지역을 확인하고 오늘의 날씨를 조회하는 중...
              </p>
            ) : weather?.error ? (
              <p
                role="status"
                data-testid="weather-error"
                className="text-xs text-amber-800"
              >
                {weather.error}
              </p>
            ) : (
              <>
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span
                    data-testid="weather-temperature"
                    className="text-xl font-extrabold text-slate-900 tabular-nums"
                  >
                    {weather?.temperature_c != null
                      ? `${weather.temperature_c.toFixed(1)}°C`
                      : '--°C'}
                  </span>
                  <span
                    data-testid="weather-condition"
                    className="text-sm font-semibold text-sky-800"
                  >
                    {weather?.condition}
                  </span>

                  <div className="flex flex-wrap items-center gap-2.5 text-xs text-slate-600 tabular-nums">
                    {weather?.temp_min_c != null && weather?.temp_max_c != null && (
                      <span
                        data-testid="weather-minmax"
                        className="inline-flex items-center gap-1"
                      >
                        <Thermometer
                          className="w-3.5 h-3.5 text-rose-500"
                          aria-hidden="true"
                        />
                        <span>
                          최저 {weather.temp_min_c.toFixed(1)}° / 최고{' '}
                          {weather.temp_max_c.toFixed(1)}°
                        </span>
                      </span>
                    )}
                    {weather?.humidity_pct != null && (
                      <span
                        data-testid="weather-humidity"
                        className="inline-flex items-center gap-1"
                      >
                        <Droplets
                          className="w-3.5 h-3.5 text-sky-500"
                          aria-hidden="true"
                        />
                        <span>습도 {weather.humidity_pct}%</span>
                      </span>
                    )}
                    {weather?.precipitation_prob_pct != null && (
                      <span
                        data-testid="weather-precip"
                        className="inline-flex items-center gap-1"
                      >
                        <Umbrella
                          className="w-3.5 h-3.5 text-indigo-500"
                          aria-hidden="true"
                        />
                        <span>강수 {weather.precipitation_prob_pct}%</span>
                      </span>
                    )}
                    {weather?.wind_speed_kmh != null && (
                      <span className="hidden sm:inline-flex items-center gap-1">
                        <Wind
                          className="w-3.5 h-3.5 text-slate-400"
                          aria-hidden="true"
                        />
                        <span>바람 {weather.wind_speed_kmh}km/h</span>
                      </span>
                    )}
                  </div>
                </div>

                {weather?.advice && (
                  <p
                    data-testid="weather-advice"
                    className="text-xs text-slate-600"
                  >
                    {weather.advice}
                  </p>
                )}
              </>
            )}
          </div>
        </div>

        {/* 오른쪽: 내 IP 자동감지 + 빠른 지역 버튼 + 지역 검색 + 새로고침 */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={loading || refreshing}
              onClick={() => loadWeather(null, false)}
              data-testid="weather-auto-ip-btn"
              title="접속 IP 기반 현재 지역 자동 감지 (실패 시 수원)"
              className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition-colors ${
                manualCity === null
                  ? 'bg-emerald-600 text-white'
                  : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Crosshair className="w-3 h-3" aria-hidden="true" />
              <span>내 IP 위치</span>
            </button>
            {QUICK_CITIES.map((c) => (
              <button
                key={c}
                type="button"
                disabled={loading || refreshing}
                onClick={() => loadWeather(c, false)}
                data-testid={`weather-quick-city-${c}`}
                className={`rounded-lg px-2 py-1 text-[11px] font-semibold transition-colors ${
                  manualCity === c
                    ? 'bg-sky-600 text-white'
                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                {c}
              </button>
            ))}
          </div>

          <form onSubmit={handleCitySearch} className="flex items-center gap-1.5">
            <input
              type="text"
              value={cityInput}
              onChange={(e) => setCityInput(e.target.value)}
              placeholder="지역명 (예: 수원)"
              aria-label="날씨 조회 지역 입력"
              data-testid="weather-city-input"
              className="w-24 sm:w-28 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-200"
            />
            <button
              type="submit"
              disabled={loading || refreshing}
              data-testid="weather-search-btn"
              className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              <Search className="w-3 h-3" aria-hidden="true" />
              <span>조회</span>
            </button>
          </form>

          <button
            type="button"
            disabled={loading || refreshing}
            onClick={() => loadWeather(manualCity, true)}
            data-testid="weather-refresh-btn"
            title="오늘의 날씨 새로고침"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span className="hidden sm:inline">새로고침</span>
          </button>
        </div>
      </div>
    </section>
  );
}
