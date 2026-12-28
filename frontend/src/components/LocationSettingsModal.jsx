import { useCallback, useEffect, useState } from 'react';
import { Crosshair, Loader2, MapPin, Search, X } from 'lucide-react';
import apiClient from '../api/client';

export const WEATHER_CITY_STORAGE_KEY = 'ai_portal_weather_city';
const DEFAULT_CITY = '수원';
const QUICK_CITIES = ['수원', '서울', '부산', '제주'];

export function getSavedWeatherCity() {
  try {
    const saved = localStorage.getItem(WEATHER_CITY_STORAGE_KEY);
    return saved && saved.trim() ? saved.trim() : null;
  } catch {
    return null;
  }
}

export function setSavedWeatherCity(city) {
  try {
    if (city && city.trim()) {
      localStorage.setItem(WEATHER_CITY_STORAGE_KEY, city.trim());
    } else {
      localStorage.removeItem(WEATHER_CITY_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export default function LocationSettingsModal({ isOpen, onClose, onLocationLoaded }) {
  const [manualCity, setManualCity] = useState(() => getSavedWeatherCity());
  const [activeCity, setActiveCity] = useState(() => getSavedWeatherCity() || DEFAULT_CITY);
  const [cityInput, setCityInput] = useState(() => getSavedWeatherCity() || DEFAULT_CITY);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const applyLocation = useCallback(
    async (city = null, forceRefresh = false, closeAfter = false) => {
      const explicitCity = city && city.trim() ? city.trim() : null;
      setSaving(true);
      setErrorMsg('');
      try {
        const params = {};
        if (explicitCity) params.city = explicitCity;
        if (forceRefresh) params.refresh = true;
        const res = await apiClient.get('/api/weather/today', {
          params: Object.keys(params).length > 0 ? params : undefined,
        });
        const resolvedCity = res.data?.resolved_location || res.data?.city || explicitCity || DEFAULT_CITY;
        setManualCity(explicitCity);
        setSavedWeatherCity(explicitCity);
        setActiveCity(resolvedCity);
        setCityInput(resolvedCity);
        onLocationLoaded?.({ city: resolvedCity, manualCity: explicitCity });
        window.dispatchEvent(
          new CustomEvent('weather-location-changed', {
            detail: { city: resolvedCity, manualCity: explicitCity },
          })
        );
        if (closeAfter) onClose();
      } catch (err) {
        const fallbackCity = explicitCity || DEFAULT_CITY;
        setErrorMsg(
          err.response?.data?.detail || `${fallbackCity} 위치 정보를 확인하지 못했습니다.`
        );
      } finally {
        setSaving(false);
      }
    },
    [onClose, onLocationLoaded]
  );

  // Sync initial resolved city on mount so the header badge shows current location
  useEffect(() => {
    const saved = getSavedWeatherCity();
    if (saved) {
      onLocationLoaded?.({ city: saved, manualCity: saved });
      return;
    }
    let alive = true;
    // Share a single in-flight request across React StrictMode double mounts / rapid navigations
    if (!window.__NEXT_INFLIGHT_WEATHER_PROMISE__) {
      window.__NEXT_INFLIGHT_WEATHER_PROMISE__ = apiClient
        .get('/api/weather/today')
        .finally(() => {
          setTimeout(() => {
            window.__NEXT_INFLIGHT_WEATHER_PROMISE__ = null;
          }, 1500);
        });
    }
    window.__NEXT_INFLIGHT_WEATHER_PROMISE__
      .then((res) => {
        if (!alive) return;
        const resolved = res.data?.resolved_location || res.data?.city || DEFAULT_CITY;
        setActiveCity(resolved);
        setCityInput(resolved);
        onLocationLoaded?.({ city: resolved, manualCity: null });
      })
      .catch(() => {
        if (!alive) return;
        onLocationLoaded?.({ city: DEFAULT_CITY, manualCity: null });
      });
    return () => {
      alive = false;
    };
  }, [onLocationLoaded]);

  useEffect(() => {
    if (!isOpen) return undefined;
    setErrorMsg('');
    setCityInput(manualCity || activeCity || DEFAULT_CITY);
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose, manualCity, activeCity]);

  if (!isOpen) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    const trimmed = cityInput.trim();
    if (!trimmed || saving) return;
    applyLocation(trimmed, false, true);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="weather-location-dialog-heading"
        data-testid="weather-location-dialog"
        className="w-full max-w-sm rounded-2xl bg-white border border-slate-200 shadow-xl p-5 space-y-4"
      >
        <div className="flex items-center justify-between">
          <h3
            id="weather-location-dialog-heading"
            className="text-base font-bold text-slate-900 flex items-center gap-1.5"
          >
            <MapPin className="w-4 h-4 text-sky-600" aria-hidden="true" />
            <span>위치 설정</span>
          </h3>
          <button
            type="button"
            onClick={onClose}
            data-testid="weather-location-close-btn"
            aria-label="닫기"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <p className="text-xs text-slate-600">
          현재 설정된 위치:{' '}
          <strong className="text-slate-900" data-testid="weather-city-label">
            {activeCity}
          </strong>
          {manualCity ? ' (수동 설정)' : ' (자동 감지)'}
        </p>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            disabled={saving}
            onClick={() => applyLocation(null, true, true)}
            data-testid="weather-auto-ip-btn"
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
              manualCity === null
                ? 'bg-emerald-600 text-white'
                : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
            }`}
          >
            <Crosshair className="w-3 h-3" aria-hidden="true" />
            <span>현재 위치로 복원</span>
          </button>
          {QUICK_CITIES.map((c) => (
            <button
              key={c}
              type="button"
              disabled={saving}
              onClick={() => applyLocation(c, false, true)}
              data-testid={`weather-quick-city-${c}`}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                manualCity === c
                  ? 'bg-sky-600 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {c}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="flex items-center gap-2">
          <input
            type="text"
            value={cityInput}
            onChange={(e) => setCityInput(e.target.value)}
            placeholder="지역명 (예: 수원)"
            aria-label="날씨 조회 지역 입력"
            data-testid="weather-city-input"
            className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-200"
          />
          <button
            type="submit"
            disabled={saving || !cityInput.trim()}
            data-testid="weather-search-btn"
            className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {saving ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Search className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>변경</span>
          </button>
        </form>

        {errorMsg && (
          <p role="alert" className="text-xs text-rose-700">
            {errorMsg}
          </p>
        )}
      </div>
    </div>
  );
}
