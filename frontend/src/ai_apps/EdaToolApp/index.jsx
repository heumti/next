import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  Download,
  FileSpreadsheet,
  FolderOpen,
  Loader2,
  Scissors,
  Settings,
  Sparkles,
  Table2,
  Trash2,
  Upload,
} from 'lucide-react';
import { getServiceImageUrl } from '../../components/ServiceIconCard';
import { BarChartCard, LineChartCard } from './Charts';
import { callEdaTool } from './api';

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(reader.error || new Error('파일 읽기 실패'));
    reader.readAsDataURL(file);
  });
}

function downloadCsv(filename, content) {
  const blob = new Blob(['\uFEFF' + content], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function fmt(n) {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return '-';
  const num = Number(n);
  return Number.isInteger(num) ? num.toLocaleString('ko-KR') : num.toLocaleString('ko-KR', { maximumFractionDigits: 3 });
}

export default function EdaToolApp({ service }) {
  const slug = service.slug;

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [providerInfo, setProviderInfo] = useState({ provider: 'openai', model: '' });

  const [datasets, setDatasets] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [preview, setPreview] = useState(null);
  const [activeTab, setActiveTab] = useState('preview'); // 'preview' | 'analysis' | 'split'

  // Analysis controls
  const [mainColumn, setMainColumn] = useState('');
  const [subColumn, setSubColumn] = useState('');
  const [bucketSize, setBucketSize] = useState(10);
  const [selectedValues, setSelectedValues] = useState([]);
  const [analysis, setAnalysis] = useState(null);

  // AI Split controls
  const [splitCriteria, setSplitCriteria] = useState('');
  const [splitResult, setSplitResult] = useState(null);

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [noticeMsg, setNoticeMsg] = useState('');

  const fileInputRef = useRef(null);
  const dirInputRef = useRef(null);

  const loadPreviewFor = useCallback(
    async (dsId, { resetAnalysis = true } = {}) => {
      if (!dsId) return;
      setSelectedId(dsId);
      if (resetAnalysis) {
        setAnalysis(null);
        setSplitResult(null);
      }
      try {
        const res = await callEdaTool(slug, 'get_preview', { dataset_id: dsId, limit: 100 });
        const pv = res?.preview || null;
        setPreview(pv);
        if (pv?.columns?.length) {
          setMainColumn(pv.columns[0]);
          setSubColumn(pv.columns.length > 1 ? pv.columns[1] : '');
        }
      } catch (err) {
        setErrorMsg(err.response?.data?.detail || '파일 미리보기를 불러오지 못했습니다.');
      }
    },
    [slug]
  );

  const loadInit = useCallback(async () => {
    try {
      const res = await callEdaTool(slug, 'init');
      const list = res?.datasets || [];
      setDatasets(list);
      if (res?.provider || res?.model) {
        setProviderInfo({ provider: res.provider || 'openai', model: res.model || '' });
      }
      if (list.length > 0 && !selectedId) {
        loadPreviewFor(list[0].id);
      }
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || '초기 정보를 불러오지 못했습니다.');
    }
  }, [slug, selectedId, loadPreviewFor]);

  useEffect(() => {
    loadInit();
  }, [loadInit]);

  useEffect(() => {
    const onSettingsUpdated = () => loadInit();
    window.addEventListener('ai-settings-updated', onSettingsUpdated);
    return () => window.removeEventListener('ai-settings-updated', onSettingsUpdated);
  }, [loadInit]);

  const handleUploadFiles = async (fileList) => {
    setErrorMsg('');
    setNoticeMsg('');
    const supported = Array.from(fileList || []).filter((f) =>
      /\.(csv|tsv|xlsx|xlsm)$/i.test(f.name || '')
    );
    if (supported.length === 0) {
      setErrorMsg('CSV 또는 Excel(.xlsx) 파일이 없습니다.');
      return;
    }
    setBusy(true);
    try {
      const encoded = await Promise.all(
        supported.slice(0, 30).map(async (f) => ({
          filename: f.webkitRelativePath || f.name,
          content_b64: await fileToBase64(f),
        }))
      );
      const res = await callEdaTool(slug, 'load_files', { files: encoded });
      const list = res?.datasets || [];
      setDatasets(list);
      if (res?.preview) {
        setPreview(res.preview);
        setSelectedId(res.preview.id);
        setMainColumn(res.preview.columns?.[0] || '');
        setSubColumn(res.preview.columns?.[1] || '');
        setAnalysis(null);
      }
      const loadedCount = res?.loaded?.length || 0;
      const errCount = res?.errors?.length || 0;
      setNoticeMsg(
        `${loadedCount}개 파일을 불러왔습니다.${errCount ? ` (일부 오류 ${errCount}건)` : ''}`
      );
      if (res?.errors?.length) {
        setErrorMsg(res.errors.slice(0, 3).join(' / '));
      }
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || '파일을 불러오지 못했습니다.');
    } finally {
      setBusy(false);
    }
  };

  const handleAnalyze = async (overrideSelectedValues = null) => {
    if (!selectedId || !mainColumn) {
      setErrorMsg('분석할 파일과 기준 Column을 선택해 주세요.');
      return;
    }
    setErrorMsg('');
    setNoticeMsg('');
    setBusy(true);
    try {
      const payload = {
        dataset_id: selectedId,
        column: mainColumn,
        sub_column: subColumn || null,
        bucket_size: Number(bucketSize) || 10,
      };
      if (Array.isArray(overrideSelectedValues) && overrideSelectedValues.length > 0) {
        payload.selected_values = overrideSelectedValues;
      }
      const res = await callEdaTool(slug, 'analyze', payload);
      const nextAnalysis = res?.analysis || null;
      setAnalysis(nextAnalysis);
      if (nextAnalysis?.main?.selected_values) {
        setSelectedValues(nextAnalysis.main.selected_values);
      }
      setActiveTab('analysis');
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || '통계 분석 중 오류가 발생했습니다.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleValue = (label) => {
    const exists = selectedValues.includes(label);
    const next = exists
      ? selectedValues.filter((v) => v !== label)
      : [...selectedValues, label];
    if (next.length === 0) {
      setErrorMsg('최소 1개 이상의 항목값을 선택해야 그래프를 표시할 수 있습니다.');
      return;
    }
    setSelectedValues(next);
    handleAnalyze(next);
  };

  const handleSelectSingleValue = (label) => {
    const next = [label];
    setSelectedValues(next);
    handleAnalyze(next);
  };

  const handleSelectAllValues = () => {
    const allLabels = (analysis?.main?.available_values || []).map((v) => v.label);
    setSelectedValues(allLabels);
    handleAnalyze(allLabels);
  };

  const handleAiSplit = async () => {
    if (!selectedId) {
      setErrorMsg('분리할 CSV/Excel 파일을 먼저 선택해 주세요.');
      return;
    }
    if (!splitCriteria.trim()) {
      setErrorMsg('AI 파일 분리 기준을 입력해 주세요.');
      return;
    }
    setErrorMsg('');
    setNoticeMsg('');
    setBusy(true);
    try {
      const res = await callEdaTool(slug, 'ai_split', {
        dataset_id: selectedId,
        criteria: splitCriteria,
      });
      setDatasets(res?.datasets || []);
      setSplitResult({
        explanation: res?.explanation || '',
        created: res?.created_datasets || [],
        provider: res?.provider || providerInfo.provider,
        model: res?.model || providerInfo.model,
      });
      setNoticeMsg(
        `AI 분류 기준으로 ${(res?.created_datasets || []).length}개의 CSV 파일이 분리 생성되었습니다. 각 파일을 클릭해 바로 분석할 수 있습니다.`
      );
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || 'AI 파일 분리에 실패했습니다.');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadDataset = async (dsId) => {
    setErrorMsg('');
    try {
      const res = await callEdaTool(slug, 'download_dataset', { dataset_id: dsId });
      if (res?.filename) {
        downloadCsv(res.filename, res.content || '');
      }
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || 'CSV 다운로드에 실패했습니다.');
    }
  };

  const handleRemoveDataset = async (dsId) => {
    try {
      const res = await callEdaTool(slug, 'remove_dataset', { dataset_id: dsId });
      const nextList = res?.datasets || [];
      setDatasets(nextList);
      if (selectedId === dsId) {
        setPreview(null);
        setAnalysis(null);
        setSelectedId('');
        if (nextList.length > 0) loadPreviewFor(nextList[0].id);
      }
    } catch {
      // ignore
    }
  };

  const handleClearAll = async () => {
    await callEdaTool(slug, 'clear_datasets');
    setDatasets([]);
    setSelectedId('');
    setPreview(null);
    setAnalysis(null);
    setSplitResult(null);
    setNoticeMsg('불러온 파일 목록을 초기화했습니다.');
  };

  const activeDataset = datasets.find((d) => d.id === selectedId) || null;

  return (
    <div className="space-y-5" data-testid="eda-tool-app">
      {/* 상단 헤더 */}
      <div className="flex items-center justify-between gap-3 rounded-2xl bg-white border border-slate-200 shadow-sm px-5 py-3.5">
        <div className="flex items-center gap-3 min-w-0">
          <img
            src={getServiceImageUrl(slug)}
            alt={service.name}
            className="w-10 h-10 rounded-xl object-cover ring-1 ring-slate-200 shrink-0"
          />
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900 truncate">
              {service.name}
            </h2>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setSettingsOpen((v) => !v)}
          data-testid="eda-settings-toggle"
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700"
        >
          <Settings className="w-3.5 h-3.5" aria-hidden="true" />
          <span>설정</span>
        </button>
      </div>

      {settingsOpen && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-700 flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="font-bold text-slate-900">AI 파일 분리 모델:</span>{' '}
            <span className="font-mono">
              {providerInfo.provider} / {providerInfo.model || 'default'}
            </span>{' '}
            (상단 헤더의 <strong>Model 설정</strong>에서 변경 가능)
          </div>
          <span className="text-slate-500">지원 형식: CSV, TSV, Excel(.xlsx) · 미리보기 최대 100줄</span>
        </div>
      )}

      {errorMsg && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs sm:text-sm text-rose-700">
          {errorMsg}
        </div>
      )}
      {noticeMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs sm:text-sm text-emerald-800">
          {noticeMsg}
        </div>
      )}

      {/* 파일 / 디렉터리 로드 및 데이터셋 선택 */}
      <section className="rounded-2xl bg-white border border-slate-200 shadow-sm p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".csv,.tsv,.xlsx,.xlsm"
            className="hidden"
            onChange={(e) => {
              handleUploadFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <input
            ref={dirInputRef}
            type="file"
            multiple
            webkitdirectory=""
            directory=""
            className="hidden"
            onChange={(e) => {
              handleUploadFiles(e.target.files);
              e.target.value = '';
            }}
          />

          <button
            type="button"
            disabled={busy}
            onClick={() => fileInputRef.current?.click()}
            data-testid="eda-upload-files-btn"
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
          >
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
            <span>파일 불러오기 (CSV / Excel)</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => dirInputRef.current?.click()}
            data-testid="eda-upload-dir-btn"
            className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-300 bg-indigo-50 hover:bg-indigo-100 px-4 py-2 text-xs font-bold text-indigo-800 disabled:opacity-50"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            <span>폴더(Directory) 불러오기</span>
          </button>
          {datasets.length > 0 && (
            <button
              type="button"
              onClick={handleClearAll}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white hover:bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-600 ml-auto"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>전체 비우기</span>
            </button>
          )}
        </div>

        {/* 불러온 파일 + AI 분리 파일 목록 */}
        {datasets.length > 0 ? (
          <div className="space-y-1.5">
            <div className="text-xs font-bold text-slate-600">
              로드된 파일 목록 ({datasets.length}개) — 파일을 클릭하면 미리보기·통계 분석·AI 분리를 바로 수행할 수 있습니다.
            </div>
            <div className="flex flex-wrap gap-2">
              {datasets.map((ds) => {
                const isSelected = ds.id === selectedId;
                return (
                  <div
                    key={ds.id}
                    className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs transition-colors ${
                      isSelected
                        ? 'border-indigo-600 bg-indigo-50 text-indigo-950 font-bold'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => loadPreviewFor(ds.id)}
                      className="inline-flex items-center gap-1.5 text-left"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5 shrink-0 text-indigo-600" />
                      <span className="max-w-[220px] truncate">{ds.filename}</span>
                      <span className="text-[11px] text-slate-500">
                        ({ds.row_count.toLocaleString('ko-KR')}행 · {ds.columns.length}열)
                      </span>
                      {ds.source === 'ai_split' && (
                        <span className="rounded-full bg-emerald-100 text-emerald-800 px-1.5 py-0.5 text-[10px] font-bold">
                          AI 분리
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      title="CSV 다운로드"
                      onClick={() => handleDownloadDataset(ds.id)}
                      className="p-0.5 text-slate-500 hover:text-indigo-700"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      title="목록에서 제거"
                      onClick={() => handleRemoveDataset(ds.id)}
                      className="p-0.5 text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-xs text-slate-500">
            CSV 또는 Excel(.xlsx) 파일이나 폴더를 불러오면 최대 100줄 미리보기, Column/Sub Column 통계 그래프 분석, AI 기반 CSV 파일 분리를 수행할 수 있습니다.
          </div>
        )}
      </section>

      {/* 탭 메뉴 */}
      {activeDataset && (
        <>
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'preview', label: '데이터 미리보기 (최대 100줄)', icon: Table2 },
              { id: 'analysis', label: '통계 분석 · 그래프', icon: BarChart3 },
              { id: 'split', label: 'AI 파일 분리 (CSV)', icon: Scissors },
            ].map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                data-testid={`eda-tab-${id}`}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-4 py-2 text-xs sm:text-sm font-bold transition-colors ${
                  activeTab === id
                    ? 'border-slate-900 bg-slate-900 text-white shadow-xs'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Icon className="w-4 h-4" aria-hidden="true" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          {/* 탭 1: 데이터 미리보기 (최대 100줄) */}
          {activeTab === 'preview' && preview && (
            <section className="rounded-2xl bg-white border border-slate-200 shadow-sm p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                <div>
                  <strong className="text-slate-900">{preview.filename}</strong> — 전체{' '}
                  <strong>{preview.row_count.toLocaleString('ko-KR')}</strong>행 중 상위{' '}
                  <strong>{preview.preview_rows.length}</strong>줄 표시 (최대 100줄)
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('analysis')}
                  className="rounded-lg bg-indigo-600 hover:bg-indigo-700 px-3 py-1.5 text-xs font-bold text-white"
                >
                  이 파일 통계 분석하기 →
                </button>
              </div>
              <div className="overflow-auto max-h-[540px] rounded-xl border border-slate-200">
                <table className="min-w-full divide-y divide-slate-200 text-xs">
                  <thead className="bg-slate-50 sticky top-0 z-10">
                    <tr>
                      <th className="px-3 py-2 text-left font-bold text-slate-500">#</th>
                      {preview.columns.map((col) => (
                        <th key={col} className="px-3 py-2 text-left font-bold text-slate-800 whitespace-nowrap">
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {preview.preview_rows.map((row, idx) => (
                      <tr key={idx} className="hover:bg-slate-50">
                        <td className="px-3 py-1.5 font-mono text-slate-400">{idx + 1}</td>
                        {preview.columns.map((col) => (
                          <td key={col} className="px-3 py-1.5 text-slate-700 whitespace-nowrap max-w-[260px] truncate">
                            {row[col]}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* 탭 2: Column / Sub Column 통계 분석 & 그래프 */}
          {activeTab === 'analysis' && (
            <section className="space-y-4">
              <div className="rounded-2xl bg-white border border-slate-200 shadow-sm p-4 sm:p-5">
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                  <div className="sm:col-span-4 space-y-1">
                    <label className="block text-xs font-bold text-slate-700">기준 Column</label>
                    <select
                      value={mainColumn}
                      onChange={(e) => {
                        setMainColumn(e.target.value);
                        setSelectedValues([]);
                      }}
                      data-testid="eda-main-column-select"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900"
                    >
                      {activeDataset.columns.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-4 space-y-1">
                    <label className="block text-xs font-bold text-slate-700">
                      Sub Column (선택 — 합·평균·누계·구간 분석)
                    </label>
                    <select
                      value={subColumn}
                      onChange={(e) => setSubColumn(e.target.value)}
                      data-testid="eda-sub-column-select"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900"
                    >
                      <option value="">선택 안 함</option>
                      {activeDataset.columns.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2 space-y-1">
                    <label className="block text-xs font-bold text-slate-700">일정 단위(행)</label>
                    <input
                      type="number"
                      min={1}
                      max={10000}
                      value={bucketSize}
                      onChange={(e) => setBucketSize(Number(e.target.value) || 10)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <button
                      type="button"
                      disabled={busy || !mainColumn}
                      onClick={() => handleAnalyze(null)}
                      data-testid="eda-analyze-btn"
                      className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
                    >
                      {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <BarChart3 className="w-3.5 h-3.5" />}
                      <span>Analysis</span>
                    </button>
                  </div>
                </div>
              </div>

              {analysis?.main && (
                <div className="space-y-4">
                  {/* 기준 Column 항목값별 선택 바 (기준 + Sub Column 그래프 동시 반영) */}
                  {Array.isArray(analysis.main.available_values) && analysis.main.available_values.length > 0 && (
                    <div
                      data-testid="eda-value-filter-bar"
                      className="rounded-2xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs font-bold text-slate-900">
                          기준 Column [{analysis.main.column}] 항목값 선택{' '}
                          <span className="font-mono text-indigo-700">
                            ({selectedValues.length} / {analysis.main.available_values.length}개 선택 ·{' '}
                            {fmt(analysis.main.total_rows)}행)
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={handleSelectAllValues}
                            data-testid="eda-select-all-values-btn"
                            className="rounded-lg border border-indigo-300 bg-white hover:bg-indigo-100 px-2.5 py-1 text-[11px] font-bold text-indigo-800"
                          >
                            전체 선택
                          </button>
                          <span className="text-[11px] text-slate-500">
                            (체크: 다중 선택 · 값 더블클릭: 해당 값만 단독 보기)
                          </span>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto">
                        {analysis.main.available_values.map((item) => {
                          const checked = selectedValues.includes(item.label);
                          return (
                            <button
                              key={item.label}
                              type="button"
                              disabled={busy}
                              onClick={() => handleToggleValue(item.label)}
                              onDoubleClick={() => handleSelectSingleValue(item.label)}
                              data-testid={`eda-value-chip-${item.label}`}
                              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                                checked
                                  ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
                                  : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-100'
                              }`}
                            >
                              <span>{item.label}</span>
                              <span
                                className={`font-mono text-[10px] ${
                                  checked ? 'text-indigo-100' : 'text-slate-400'
                                }`}
                              >
                                {fmt(item.count)}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* 기준 Column KPI 카드 */}
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                    {[
                      { label: '총 행 수', value: fmt(analysis.main.total_rows) },
                      { label: '고유 항목 수', value: fmt(analysis.main.distinct_count) },
                      { label: '항목별 평균 개수', value: fmt(analysis.main.avg_count) },
                      {
                        label: `최대 개수 (${analysis.main.max_label})`,
                        value: fmt(analysis.main.max_count),
                      },
                      {
                        label: `최소 개수 (${analysis.main.min_label})`,
                        value: fmt(analysis.main.min_count),
                      },
                    ].map((kpi) => (
                      <div key={kpi.label} className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
                        <div className="text-[11px] font-semibold text-slate-500 truncate" title={kpi.label}>
                          {kpi.label}
                        </div>
                        <div className="mt-1 text-lg font-extrabold text-slate-900 font-mono">{kpi.value}</div>
                      </div>
                    ))}
                  </div>

                  {/* 기준 Column 그래프 2종 */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <BarChartCard
                      title={`[${analysis.main.column}] 항목별 개수`}
                      subtitle={`상위 ${Math.min(24, analysis.main.item_counts.length)}개 항목 분포`}
                      data={analysis.main.item_counts}
                      labelKey="label"
                      valueKey="count"
                      color="#4f46e5"
                    />
                    <LineChartCard
                      title={`[${analysis.main.column}] 일정 단위(${analysis.main.unit_size}행)별 평균 개수`}
                      subtitle="각 단위 구간 내 항목당 평균 등장 개수 추이"
                      data={analysis.main.unit_buckets}
                      labelKey="bucket"
                      valueKey="avg_count"
                      color="#0284c7"
                    />
                  </div>

                  {/* Sub Column 통계 및 그래프 */}
                  {analysis.sub && (
                    <div className="space-y-4 pt-2 border-t border-slate-200">
                      <h3 className="text-sm font-extrabold text-slate-900">
                        Sub Column 분석: <span className="text-indigo-700">{analysis.sub.column}</span>
                        {!analysis.sub.is_numeric && (
                          <span className="ml-2 text-xs font-normal text-amber-700">
                            (문자열 컬럼 — 유효 개수 기준으로 집계)
                          </span>
                        )}
                      </h3>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        {[
                          { label: 'Sub 유효 개수', value: fmt(analysis.sub.count) },
                          { label: 'Sub 합계 (Sum)', value: fmt(analysis.sub.sum) },
                          { label: 'Sub 평균값 (Mean)', value: fmt(analysis.sub.mean) },
                          { label: 'Sub 최종 누계값', value: fmt(analysis.sub.cumulative_final) },
                        ].map((kpi) => (
                          <div key={kpi.label} className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-3.5">
                            <div className="text-[11px] font-semibold text-indigo-800">{kpi.label}</div>
                            <div className="mt-1 text-lg font-extrabold text-indigo-950 font-mono">{kpi.value}</div>
                          </div>
                        ))}
                      </div>

                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        <BarChartCard
                          title={`[${analysis.main.column}]별 [${analysis.sub.column}] 합계`}
                          subtitle="기준 항목별 Sub Column 합계"
                          data={analysis.sub.grouped_by_main}
                          labelKey="label"
                          valueKey={analysis.sub.is_numeric ? 'sum' : 'count'}
                          color="#059669"
                        />
                        <BarChartCard
                          title={`[${analysis.main.column}]별 [${analysis.sub.column}] 평균값`}
                          subtitle="기준 항목별 Sub Column 평균"
                          data={analysis.sub.grouped_by_main}
                          labelKey="label"
                          valueKey={analysis.sub.is_numeric ? 'mean' : 'count'}
                          color="#7c3aed"
                        />
                        <LineChartCard
                          title={`[${analysis.sub.column}] 누계값 추이`}
                          subtitle="행 진행에 따른 누적 합계(Cumulative)"
                          data={analysis.sub.cumulative_series}
                          labelKey="label"
                          valueKey="cumulative"
                          color="#059669"
                        />
                        <LineChartCard
                          title={`일정 구간(${analysis.main.unit_size}행)별 [${analysis.sub.column}] 평균값`}
                          subtitle="구간별 Sub Column 평균 변화"
                          data={analysis.sub.interval_stats}
                          labelKey="bucket"
                          valueKey="mean"
                          color="#d97706"
                        />
                        <BarChartCard
                          title={`일정 구간(${analysis.main.unit_size}행)별 [${analysis.sub.column}] 평균 개수`}
                          subtitle="각 구간 내 항목당 Sub 유효 개수"
                          data={analysis.sub.interval_stats}
                          labelKey="bucket"
                          valueKey="avg_count"
                          color="#0891b2"
                        />
                        <LineChartCard
                          title={`일정 구간(${analysis.main.unit_size}행)별 [${analysis.sub.column}] 누계값`}
                          subtitle="구간 단위 누적 합계 추이"
                          data={analysis.sub.interval_stats}
                          labelKey="bucket"
                          valueKey="cumulative"
                          color="#be185d"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {/* 탭 3: AI 기반 CSV 파일 분리 */}
          {activeTab === 'split' && (
            <section className="rounded-2xl bg-white border border-slate-200 shadow-sm p-5 space-y-4">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-emerald-600" />
                  <span>AI 기준 CSV 파일 자동 분류 및 분리</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  대상 파일: <strong className="text-slate-800">{activeDataset.filename}</strong> ({activeDataset.columns.join(', ')})
                </p>
              </div>

              <textarea
                rows={3}
                value={splitCriteria}
                onChange={(e) => setSplitCriteria(e.target.value)}
                data-testid="eda-split-criteria-input"
                placeholder="예) region 컬럼의 지역별로 CSV 파일을 분리해줘&#10;예) amount가 10000 이상이면 high.csv, 미만이면 low.csv로 분리해줘"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none"
              />

              <button
                type="button"
                disabled={busy || !splitCriteria.trim()}
                onClick={handleAiSplit}
                data-testid="eda-ai-split-btn"
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
              >
                {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Scissors className="w-3.5 h-3.5" />}
                <span>AI 분류 및 파일 분리 실행</span>
              </button>

              {splitResult && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-3">
                  <div className="text-xs text-emerald-900">
                    <strong>AI 분리 설명:</strong> {splitResult.explanation}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {splitResult.created.map((item) => (
                      <div
                        key={item.id}
                        className="rounded-xl border border-emerald-200 bg-white p-3 flex flex-col justify-between gap-2"
                      >
                        <div>
                          <div className="text-xs font-bold text-slate-900 truncate">{item.filename}</div>
                          <div className="text-[11px] text-slate-500">
                            {item.row_count.toLocaleString('ko-KR')}행 · {item.columns.length}열
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              loadPreviewFor(item.id);
                              setActiveTab('analysis');
                            }}
                            className="flex-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 px-2.5 py-1.5 text-[11px] font-bold text-white"
                          >
                            바로 분석하기
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownloadDataset(item.id)}
                            className="rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700"
                          >
                            CSV 저장
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}
