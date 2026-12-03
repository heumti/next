import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  KeyRound,
  Save,
  Server,
  Sliders,
} from 'lucide-react';
import apiClient from '../api/client';

const PROVIDER_LABELS = {
  openai: 'OPENAI API',
  nvidia: 'NVIDIA API',
  custom: '사용자 설정',
};

export default function AiModelSettingsPanel() {
  const [settings, setSettings] = useState(null);
  const [isOpen, setIsOpen] = useState(false);
  const [provider, setProvider] = useState('openai');
  const [model, setModel] = useState('');
  const [customBaseUrl, setCustomBaseUrl] = useState('');
  const [temperature, setTemperature] = useState(0.7);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [savedMsg, setSavedMsg] = useState('');

  const syncFormFromData = useCallback((data) => {
    setSettings(data);
    setProvider(data.provider);
    setModel(data.model);
    const customMeta = (data.providers || []).find((p) => p.id === 'custom');
    setCustomBaseUrl(
      data.custom_base_url || customMeta?.default_base_url || 'http://localhost:11434/v1'
    );
    setTemperature(typeof data.temperature === 'number' ? data.temperature : 0.7);
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiClient
      .get('/api/ai-settings/me')
      .then((res) => {
        if (active) syncFormFromData(res.data);
      })
      .catch((err) => {
        if (active) {
          setErrorMsg(
            err.response?.data?.detail || 'AI API 설정을 불러오지 못했습니다.'
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [syncFormFromData]);

  const providers = settings?.providers || [];

  const activeProviderMeta = useMemo(
    () => providers.find((p) => p.id === provider) || null,
    [providers, provider]
  );

  const savedProviderMeta = useMemo(
    () => providers.find((p) => p.id === settings?.provider) || null,
    [providers, settings?.provider]
  );

  const handleSelectProvider = (nextProviderId) => {
    setProvider(nextProviderId);
    setErrorMsg('');
    setSavedMsg('');
    const meta = providers.find((p) => p.id === nextProviderId);
    if (!meta) return;
    // If switching back to currently saved provider, restore saved model; else pick provider's default
    if (settings && settings.provider === nextProviderId) {
      setModel(settings.model);
    } else {
      setModel(meta.default_model);
    }
    if (nextProviderId === 'custom' && !customBaseUrl.trim()) {
      setCustomBaseUrl(meta.default_base_url);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSavedMsg('');

    if (!model.trim()) {
      setErrorMsg('사용할 모델명을 선택하거나 입력해 주세요.');
      return;
    }

    setSaving(true);
    try {
      const res = await apiClient.put('/api/ai-settings/me', {
        provider,
        model: model.trim(),
        custom_base_url: provider === 'custom' ? customBaseUrl.trim() : null,
        temperature: Number(temperature),
      });
      syncFormFromData(res.data);
      setSavedMsg(
        `${PROVIDER_LABELS[res.data.provider] || res.data.provider} · ${res.data.model} 설정이 저장되었습니다.`
      );
    } catch (err) {
      const detail = err.response?.data?.detail;
      setErrorMsg(
        typeof detail === 'string'
          ? detail
          : Array.isArray(detail) && detail[0]?.msg
          ? detail[0].msg
          : 'AI API 설정 저장 중 오류가 발생했습니다.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <section
      className="mb-8 rounded-2xl bg-white border border-slate-200 shadow-sm overflow-hidden"
      data-testid="ai-model-settings-bar"
      aria-label="AI API 및 모델 설정"
    >
      {/* 상단 요약 바 */}
      <div className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 bg-gradient-to-r from-slate-50 via-white to-indigo-50/40">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-slate-900 text-white shrink-0">
            <Cpu className="w-4.5 h-4.5" aria-hidden="true" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-slate-900">
                AI API 모델 설정
              </span>
              {!loading && settings && (
                <>
                  <span
                    data-testid="active-ai-provider-badge"
                    className="inline-flex items-center rounded-full bg-indigo-100 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-800"
                  >
                    {PROVIDER_LABELS[settings.provider] || settings.provider}
                  </span>
                  <span
                    data-testid="active-ai-model-badge"
                    className="inline-flex items-center rounded-full bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-[11px] font-mono font-medium text-slate-700"
                  >
                    {settings.model}
                  </span>
                  {savedProviderMeta && (
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        savedProviderMeta.api_key_configured
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-amber-50 text-amber-700'
                      }`}
                    >
                      <KeyRound className="w-3 h-3" aria-hidden="true" />
                      {savedProviderMeta.env_key_name}:{' '}
                      {savedProviderMeta.api_key_configured ? '.env 연동됨' : '.env 미설정'}
                    </span>
                  )}
                </>
              )}
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              OPENAI API, NVIDIA API, 사용자 설정 중 선택하여 모든 AI 서비스에 적용합니다. (각 API Key는 <code className="text-slate-700">backend/.env</code>에서 로드)
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setIsOpen((prev) => !prev);
            setErrorMsg('');
            setSavedMsg('');
          }}
          data-testid="ai-model-settings-toggle"
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
        >
          <Sliders className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{isOpen ? '설정 접기' : 'AI 모델 설정'}</span>
          {isOpen ? (
            <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
          )}
        </button>
      </div>

      {/* 확장형 설정 화면 */}
      {isOpen && (
        <form
          onSubmit={handleSave}
          data-testid="ai-model-settings-panel"
          className="border-t border-slate-200 p-5 space-y-5 bg-white"
        >
          {/* 1) 공급자 선택 카드 3종 */}
          <div>
            <div className="text-xs font-bold text-slate-700 mb-2.5">
              1. AI API 공급자 선택
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {providers.map((item) => {
                const selected = provider === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectProvider(item.id)}
                    data-testid={`ai-provider-${item.id}`}
                    className={`text-left rounded-xl border p-4 transition-all ${
                      selected
                        ? 'border-indigo-500 bg-indigo-50/50 ring-1 ring-indigo-300 shadow-sm'
                        : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <span className="text-sm font-bold text-slate-900">
                        {item.label}
                      </span>
                      <span
                        data-testid={`ai-key-status-${item.id}`}
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          item.api_key_configured
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        <KeyRound className="w-2.5 h-2.5" aria-hidden="true" />
                        {item.api_key_configured ? 'Key 설정됨' : 'Key 미설정'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 leading-relaxed">
                      {item.description}
                    </p>
                    <div className="mt-2 text-[10px] font-mono text-slate-400 truncate">
                      ENV: {item.env_key_name}
                      {item.image_model ? ` · 이미지: ${item.image_model}` : ''}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2) 모델 및 엔드포인트 상세 설정 */}
          {activeProviderMeta && (
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <Server className="w-3.5 h-3.5 text-indigo-600" aria-hidden="true" />
                  <span>2. {activeProviderMeta.label} 모델 설정</span>
                </div>
                <span className="text-[11px] text-slate-500">
                  API Key 출처: <code className="font-mono text-slate-700">backend/.env ({activeProviderMeta.env_key_name})</code>
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {activeProviderMeta.allows_custom_base_url ? (
                  <div>
                    <label
                      htmlFor="ai-custom-base-url"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      사용자 설정 Base URL (OpenAI 호환)
                    </label>
                    <input
                      id="ai-custom-base-url"
                      type="url"
                      value={customBaseUrl}
                      onChange={(e) => setCustomBaseUrl(e.target.value)}
                      placeholder="http://localhost:11434/v1"
                      data-testid="ai-custom-base-url-input"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                    />
                  </div>
                ) : (
                  <div>
                    <span className="block text-xs font-semibold text-slate-700 mb-1">
                      API Endpoint (.env 설정)
                    </span>
                    <div className="rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-xs font-mono text-slate-600 truncate">
                      {activeProviderMeta.default_base_url}
                    </div>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="ai-model-name"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    모델명 (Model ID)
                  </label>
                  <input
                    id="ai-model-name"
                    type="text"
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    placeholder={activeProviderMeta.default_model}
                    data-testid="ai-model-input"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                  />
                </div>
              </div>

              {/* 추천 모델 빠른 선택 칩 */}
              {activeProviderMeta.models.length > 0 && (
                <div>
                  <div className="text-[11px] font-medium text-slate-500 mb-1.5">
                    추천 모델 빠른 선택:
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {activeProviderMeta.models.map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setModel(m)}
                        data-testid={`ai-model-preset-${m}`}
                        className={`rounded-md px-2.5 py-1 text-[11px] font-mono transition-colors ${
                          model === m
                            ? 'bg-indigo-600 text-white font-semibold'
                            : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Temperature 조절 */}
              <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-200">
                <div className="flex items-center gap-3">
                  <label
                    htmlFor="ai-temperature"
                    className="text-xs font-semibold text-slate-700"
                  >
                    Temperature:
                  </label>
                  <input
                    id="ai-temperature"
                    type="range"
                    min="0"
                    max="2"
                    step="0.1"
                    value={temperature}
                    onChange={(e) => setTemperature(parseFloat(e.target.value))}
                    data-testid="ai-temperature-input"
                    className="w-32 accent-indigo-600"
                  />
                  <span className="text-xs font-mono font-semibold text-slate-800 w-8">
                    {Number(temperature).toFixed(1)}
                  </span>
                </div>

                <button
                  type="submit"
                  disabled={saving}
                  data-testid="ai-settings-save-btn"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 transition-colors"
                >
                  <Save className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{saving ? '저장 중...' : 'AI 모델 설정 저장'}</span>
                </button>
              </div>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-700"
            >
              {errorMsg}
            </div>
          )}

          {savedMsg && (
            <div
              role="status"
              data-testid="ai-settings-saved-msg"
              className="flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-800"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{savedMsg}</span>
            </div>
          )}
        </form>
      )}
    </section>
  );
}
