import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  Clock,
  Code2,
  Download,
  FileSpreadsheet,
  FolderOpen,
  Loader2,
  Play,
  Save,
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

const DEFAULT_TIME_UNIT_OPTIONS = [
  { value: 's', label: '초 (s)' },
  { value: 'ms', label: '밀리초 (ms)' },
  { value: 'us', label: '마이크로초 (μs)' },
  { value: 'ns', label: '나노초 (ns)' },
  { value: 'min', label: '분 (min)' },
  { value: 'hour', label: '시간 (hr)' },
  { value: 'datetime', label: '날짜/시간 문자열 (YYYY-MM-DD HH:MM:SS 등)' },
];

const EVENT_ROW_PALETTE = [
  { rowBg: 'bg-sky-50/70 hover:bg-sky-100/70', border: 'border-l-4 border-l-sky-500', badge: 'bg-sky-100 text-sky-900 border-sky-300' },
  { rowBg: 'bg-emerald-50/70 hover:bg-emerald-100/70', border: 'border-l-4 border-l-emerald-500', badge: 'bg-emerald-100 text-emerald-900 border-emerald-300' },
  { rowBg: 'bg-amber-50/70 hover:bg-amber-100/70', border: 'border-l-4 border-l-amber-500', badge: 'bg-amber-100 text-amber-900 border-amber-300' },
  { rowBg: 'bg-violet-50/70 hover:bg-violet-100/70', border: 'border-l-4 border-l-violet-500', badge: 'bg-violet-100 text-violet-900 border-violet-300' },
  { rowBg: 'bg-pink-50/70 hover:bg-pink-100/70', border: 'border-l-4 border-l-pink-500', badge: 'bg-pink-100 text-pink-900 border-pink-300' },
  { rowBg: 'bg-cyan-50/70 hover:bg-cyan-100/70', border: 'border-l-4 border-l-cyan-500', badge: 'bg-cyan-100 text-cyan-900 border-cyan-300' },
  { rowBg: 'bg-lime-50/70 hover:bg-lime-100/70', border: 'border-l-4 border-l-lime-500', badge: 'bg-lime-100 text-lime-900 border-lime-300' },
  { rowBg: 'bg-orange-50/70 hover:bg-orange-100/70', border: 'border-l-4 border-l-orange-500', badge: 'bg-orange-100 text-orange-900 border-orange-300' },
  { rowBg: 'bg-indigo-50/70 hover:bg-indigo-100/70', border: 'border-l-4 border-l-indigo-500', badge: 'bg-indigo-100 text-indigo-900 border-indigo-300' },
  { rowBg: 'bg-teal-50/70 hover:bg-teal-100/70', border: 'border-l-4 border-l-teal-500', badge: 'bg-teal-100 text-teal-900 border-teal-300' },
];

function pickDefaultColorColumn(cols = []) {
  if (!Array.isArray(cols) || cols.length === 0) return '';
  const eventCol = cols.find((c) => /event/i.test(c));
  if (eventCol) return eventCol;
  const ctxCol = cols.find((c) => /(ue_context|context_id|session|group|_detect)/i.test(c));
  if (ctxCol) return ctxCol;
  return cols[0];
}

const DEFAULT_PYTHON_TEMPLATE = `def search(rows):
    # rows: 전체 로그 행 리스트 (각 행은 {컬럼명: 문자열값} 딕셔너리)
    # 기본 제공: re, math, statistics, Counter, defaultdict, itertools, datetime, to_float
    matched = [r for r in rows if "FAIL" in str(r.get("result", "")).upper()]
    return {
        "matched_rows": matched,
        "summary": f"조건에 일치하는 로그 {len(matched)}행을 찾았습니다.",
        "stats": {"matched_count": len(matched)},
    }`;

export default function EdaToolApp({ service }) {
  const slug = service.slug;

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [providerInfo, setProviderInfo] = useState({ provider: 'openai', model: '' });

  const [datasets, setDatasets] = useState([]);
  const [sampleFiles, setSampleFiles] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [preview, setPreview] = useState(null);
  const [activeTab, setActiveTab] = useState('preview'); // 'preview' | 'analysis' | 'split'

  // Time column & unit controls
  const [timeUnitOptions, setTimeUnitOptions] = useState(DEFAULT_TIME_UNIT_OPTIONS);
  const [timeColumn, setTimeColumn] = useState('');
  const [timeUnit, setTimeUnit] = useState('s');
  const [timeUpdating, setTimeUpdating] = useState(false);

  // Analysis controls
  const [mainColumn, setMainColumn] = useState('');
  const [columnValues, setColumnValues] = useState([]);
  const [colValuesCached, setColValuesCached] = useState(false);
  const [colValuesLoading, setColValuesLoading] = useState(false);
  const [selectedElement, setSelectedElement] = useState('__ALL__'); // '__ALL__' or single element label
  const [subColumn, setSubColumn] = useState('');
  const [subSelectedElement, setSubSelectedElement] = useState('__ALL__'); // '__ALL__' or single sub element
  const [valueColumn, setValueColumn] = useState(''); // '' = subColumn itself, or specific metric column
  const [bucketSize, setBucketSize] = useState(10);
  const [analysis, setAnalysis] = useState(null);
  const colValuesCacheRef = useRef({});

  // AI Split controls
  const [splitCriteria, setSplitCriteria] = useState('');
  const [splitResult, setSplitResult] = useState(null);

  // AI File Analysis & Python Search controls
  const [aiSearchQuery, setAiSearchQuery] = useState('');
  const [pythonCode, setPythonCode] = useState(DEFAULT_PYTHON_TEMPLATE);
  const [searchResult, setSearchResult] = useState(null);
  const [searchExplanation, setSearchExplanation] = useState('');
  const [searchColorColumn, setSearchColorColumn] = useState('');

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
        setSearchResult(null);
        setSearchExplanation('');
      }
      try {
        const res = await callEdaTool(slug, 'get_preview', { dataset_id: dsId, limit: 100 });
        const pv = res?.preview || null;
        setPreview(pv);
        if (pv?.columns?.length) {
          setMainColumn(pv.columns[0]);
          setSubColumn(pv.columns.length > 1 ? pv.columns[1] : pv.columns[0]);
          setSubSelectedElement('__ALL__');
          setValueColumn('');
        }
        const tc = pv?.time_config || null;
        setTimeColumn(tc?.column || '');
        setTimeUnit(tc?.unit || 's');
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
      if (Array.isArray(res?.sample_files)) {
        setSampleFiles(res.sample_files);
      }
      if (res?.provider || res?.model) {
        setProviderInfo({ provider: res.provider || 'openai', model: res.model || '' });
      }
      if (Array.isArray(res?.time_unit_options) && res.time_unit_options.length > 0) {
        setTimeUnitOptions(res.time_unit_options);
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

  // Load distinct elements in chunks & cache in memory whenever dataset or mainColumn changes
  useEffect(() => {
    if (!selectedId || !mainColumn) {
      setColumnValues([]);
      setColValuesCached(false);
      setSelectedElement('__ALL__');
      return undefined;
    }
    const cacheKey = `${selectedId}::${mainColumn}`;
    setSelectedElement('__ALL__');
    if (colValuesCacheRef.current[cacheKey]) {
      setColumnValues(colValuesCacheRef.current[cacheKey]);
      setColValuesCached(true);
      return undefined;
    }
    let alive = true;
    setColValuesLoading(true);
    callEdaTool(slug, 'get_column_values', {
      dataset_id: selectedId,
      column: mainColumn,
      chunk_size: 5000,
    })
      .then((res) => {
        if (!alive) return;
        const vals = res?.values || [];
        colValuesCacheRef.current[cacheKey] = vals;
        setColumnValues(vals);
        setColValuesCached(Boolean(res?.cached));
      })
      .catch(() => {
        if (alive) setColumnValues([]);
      })
      .finally(() => {
        if (alive) setColValuesLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [slug, selectedId, mainColumn]);

  const handleLoadSample = async (filename) => {
    setErrorMsg('');
    setNoticeMsg('');
    setBusy(true);
    try {
      const res = await callEdaTool(slug, 'load_sample', filename ? { filename } : {});
      const list = res?.datasets || [];
      setDatasets(list);
      if (Array.isArray(res?.sample_files)) {
        setSampleFiles(res.sample_files);
      }
      if (res?.preview) {
        setPreview(res.preview);
        setSelectedId(res.preview.id);
        setMainColumn(res.preview.columns?.[0] || '');
        setSubColumn(res.preview.columns?.[1] || res.preview.columns?.[0] || '');
        setSubSelectedElement('__ALL__');
        setValueColumn('');
        const tc = res.preview.time_config || null;
        setTimeColumn(tc?.column || '');
        setTimeUnit(tc?.unit || 's');
        setAnalysis(null);
      }
      const loadedCount = res?.loaded?.length || 0;
      const errCount = res?.errors?.length || 0;
      setNoticeMsg(
        `예시 파일 ${loadedCount}개(${filename || 'eda*.csv'})를 불러왔습니다.${errCount ? ` (일부 오류 ${errCount}건)` : ''}`
      );
      if (res?.errors?.length) {
        setErrorMsg(res.errors.slice(0, 3).join(' / '));
      }
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || '예시 파일을 불러오지 못했습니다.');
    } finally {
      setBusy(false);
    }
  };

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
      if (Array.isArray(res?.sample_files)) {
        setSampleFiles(res.sample_files);
      }
      if (res?.preview) {
        setPreview(res.preview);
        setSelectedId(res.preview.id);
        setMainColumn(res.preview.columns?.[0] || '');
        setSubColumn(res.preview.columns?.[1] || res.preview.columns?.[0] || '');
        setSubSelectedElement('__ALL__');
        setValueColumn('');
        const tc = res.preview.time_config || null;
        setTimeColumn(tc?.column || '');
        setTimeUnit(tc?.unit || 's');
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

  const handleUpdateTimeConfig = async (nextCol = timeColumn, nextUnit = timeUnit) => {
    if (!selectedId) return;
    setErrorMsg('');
    setNoticeMsg('');
    setTimeUpdating(true);
    try {
      const res = await callEdaTool(slug, 'update_time_config', {
        dataset_id: selectedId,
        time_column: nextCol || '',
        time_unit: nextUnit || 's',
      });
      if (Array.isArray(res?.datasets)) {
        setDatasets(res.datasets);
      }
      if (res?.preview) {
        setPreview(res.preview);
        const tc = res.preview.time_config || null;
        setTimeColumn(tc?.column || '');
        setTimeUnit(tc?.unit || 's');
        setNoticeMsg(tc?.reason || 'Time 설정을 업데이트했습니다.');
      }
      setAnalysis(null);
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || 'Time 설정 업데이트 중 오류가 발생했습니다.');
    } finally {
      setTimeUpdating(false);
    }
  };

  const handleAnalyze = async (overrides = {}) => {
    if (!selectedId || !mainColumn) {
      setErrorMsg('분석할 파일과 기준 Column을 선택해 주세요.');
      return;
    }
    if (!subColumn) {
      setErrorMsg('분석할 Sub Column을 선택해 주세요.');
      return;
    }
    const targetElement = overrides.element !== undefined ? overrides.element : selectedElement;
    const targetSubElement = overrides.subElement !== undefined ? overrides.subElement : subSelectedElement;
    const targetValueCol = overrides.valueCol !== undefined ? overrides.valueCol : valueColumn;
    setErrorMsg('');
    setNoticeMsg('');
    setBusy(true);
    try {
      const payload = {
        dataset_id: selectedId,
        column: mainColumn,
        sub_column: subColumn || null,
        value_column: targetValueCol || null,
        bucket_size: Number(bucketSize) || 10,
      };
      if (targetElement && targetElement !== '__ALL__') {
        payload.selected_values = [targetElement];
      }
      if (targetSubElement && targetSubElement !== '__ALL__') {
        payload.sub_selected_values = [targetSubElement];
      }
      const res = await callEdaTool(slug, 'analyze', payload);
      const nextAnalysis = res?.analysis || null;
      setAnalysis(nextAnalysis);
      setActiveTab('analysis');
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || '통계 분석 중 오류가 발생했습니다.');
    } finally {
      setBusy(false);
    }
  };

  const handleSelectElement = (nextEl) => {
    setSelectedElement(nextEl);
    setSubSelectedElement('__ALL__');
    if (analysis) {
      handleAnalyze({ element: nextEl, subElement: '__ALL__' });
    }
  };

  const handleSelectSubElement = (nextSubEl) => {
    setSubSelectedElement(nextSubEl);
    if (analysis) {
      handleAnalyze({ subElement: nextSubEl });
    }
  };

  const handleSelectValueColumn = (nextValCol) => {
    setValueColumn(nextValCol);
    if (analysis) {
      handleAnalyze({ valueCol: nextValCol });
    }
  };

  const handleAiAnalyzeSearch = async ({ saveAsDataset = false } = {}) => {
    if (!selectedId) {
      setErrorMsg('분석할 CSV/Excel 파일을 먼저 선택해 주세요.');
      return;
    }
    if (!aiSearchQuery.trim()) {
      setErrorMsg('AI 파일 분석 및 검색 조건을 입력해 주세요.');
      return;
    }
    setErrorMsg('');
    setNoticeMsg('');
    setBusy(true);
    try {
      const res = await callEdaTool(slug, 'ai_analyze_search', {
        dataset_id: selectedId,
        query: aiSearchQuery.trim(),
        max_rows: 500,
        save_as_dataset: saveAsDataset,
      });
      if (res?.datasets) setDatasets(res.datasets);
      const s = res?.search || null;
      setSearchResult(s);
      setSearchExplanation(res?.explanation || '');
      if (s?.columns?.length) {
        setSearchColorColumn(pickDefaultColorColumn(s.columns));
      }
      if (s?.code) {
        setPythonCode(s.code);
      }
      if (res?.created_dataset) {
        setNoticeMsg(
          `검색 결과 ${s?.total_matched?.toLocaleString('ko-KR') || 0}행을 '${res.created_dataset.filename}'로 저장했습니다.`
        );
      } else {
        setNoticeMsg(
          `AI 파일 분석 완료: 총 ${(s?.total_matched || 0).toLocaleString('ko-KR')}행의 관련 로그를 찾았습니다.`
        );
      }
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || 'AI 파일 분석 중 오류가 발생했습니다.');
    } finally {
      setBusy(false);
    }
  };

  const handleRunPythonSearch = async ({ saveAsDataset = false } = {}) => {
    if (!selectedId) {
      setErrorMsg('검색할 CSV/Excel 파일을 먼저 선택해 주세요.');
      return;
    }
    if (!pythonCode.trim()) {
      setErrorMsg('실행할 Python 코드를 입력해 주세요.');
      return;
    }
    setErrorMsg('');
    setNoticeMsg('');
    setBusy(true);
    try {
      const res = await callEdaTool(slug, 'python_search', {
        dataset_id: selectedId,
        code: pythonCode,
        max_rows: 500,
        save_as_dataset: saveAsDataset,
      });
      if (res?.datasets) setDatasets(res.datasets);
      const s = res?.search || null;
      setSearchResult(s);
      if (s?.columns?.length) {
        setSearchColorColumn((prev) => (prev && s.columns.includes(prev) ? prev : pickDefaultColorColumn(s.columns)));
      }
      if (res?.created_dataset) {
        setNoticeMsg(
          `검색 결과 ${(s?.total_matched || 0).toLocaleString('ko-KR')}행을 '${res.created_dataset.filename}'로 저장했습니다.`
        );
      } else {
        setNoticeMsg(
          `Python 검색 완료: 총 ${(s?.total_matched || 0).toLocaleString('ko-KR')}행의 로그를 찾았습니다.`
        );
      }
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || 'Python 검색 실행 중 오류가 발생했습니다.');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadSearchCsv = () => {
    if (!searchResult?.matched_rows?.length) return;
    const cols = searchResult.columns || [];
    const esc = (v) => {
      const s = String(v ?? '');
      return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [
      cols.map(esc).join(','),
      ...searchResult.matched_rows.map((r) => cols.map((c) => esc(r[c])).join(',')),
    ];
    const stem = (activeDataset?.filename || 'eda').replace(/\.[^.]+$/, '');
    downloadCsv(`${stem}_search_result.csv`, lines.join('\r\n'));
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
          {sampleFiles.map((sf) => (
            <button
              key={sf.filename}
              type="button"
              disabled={busy}
              onClick={() => handleLoadSample(sf.filename)}
              data-testid={`eda-load-sample-btn-${sf.filename}`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 px-3.5 py-2 text-xs font-bold text-emerald-800 disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>예시: {sf.filename}</span>
            </button>
          ))}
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
                      {ds.source === 'python_search' && (
                        <span className="rounded-full bg-violet-100 text-violet-800 px-1.5 py-0.5 text-[10px] font-bold">
                          검색 결과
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
          {/* Time Column 자동 감지 결과 및 사용자 수동 선택/단위 설정 */}
          <section
            data-testid="eda-time-config-bar"
            className="rounded-2xl bg-white border border-slate-200 shadow-sm p-4 space-y-2.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                <Clock className="w-4 h-4 text-sky-600" aria-hidden="true" />
                <span>Time 컬럼 &amp; 초(sec) 자동 변환 설정</span>
                {activeDataset.time_config?.enabled ? (
                  <span className="rounded-full bg-sky-100 text-sky-800 px-2 py-0.5 text-[11px] font-bold">
                    {activeDataset.time_config.detected_by === 'ai'
                      ? 'AI 자동 감지'
                      : activeDataset.time_config.detected_by === 'manual'
                        ? '사용자 설정'
                        : '자동 감지'}{' '}
                    · time_sec 생성됨 (총 {fmt(activeDataset.time_config.duration_sec)}초)
                  </span>
                ) : (
                  <span className="rounded-full bg-slate-100 text-slate-600 px-2 py-0.5 text-[11px] font-semibold">
                    미사용 (행 단위 구간 분석)
                  </span>
                )}
              </div>
              {activeDataset.time_config?.reason && (
                <span className="text-[11px] text-slate-500">{activeDataset.time_config.reason}</span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
              <div className="sm:col-span-4 space-y-1">
                <label className="block text-[11px] font-bold text-slate-600">Time Column 선택</label>
                <select
                  value={timeColumn}
                  onChange={(e) => setTimeColumn(e.target.value)}
                  data-testid="eda-time-column-select"
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900"
                >
                  <option value="">사용 안 함 (Time 컬럼 없음)</option>
                  {activeDataset.columns
                    .filter((c) => c !== 'time_sec')
                    .map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                </select>
              </div>
              <div className="sm:col-span-5 space-y-1">
                <label className="block text-[11px] font-bold text-slate-600">Time 단위 선택</label>
                <select
                  value={timeUnit}
                  onChange={(e) => setTimeUnit(e.target.value)}
                  disabled={!timeColumn}
                  data-testid="eda-time-unit-select"
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 disabled:bg-slate-100 disabled:text-slate-400"
                >
                  {timeUnitOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-3">
                <button
                  type="button"
                  disabled={timeUpdating || busy}
                  onClick={() => handleUpdateTimeConfig(timeColumn, timeUnit)}
                  data-testid="eda-time-apply-btn"
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50"
                >
                  {timeUpdating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Clock className="w-3.5 h-3.5" />}
                  <span>초(sec) 업데이트 적용</span>
                </button>
              </div>
            </div>
          </section>

          <div className="flex flex-wrap gap-2">
            {[
              { id: 'preview', label: '데이터 미리보기 (최대 100줄)', icon: Table2 },
              { id: 'analysis', label: '통계 분석 · 그래프', icon: BarChart3 },
              { id: 'ai_search', label: 'AI 파일 분석 · Python 검색', icon: Code2 },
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
                        <th
                          key={col}
                          className={`px-3 py-2 text-left font-bold whitespace-nowrap ${
                            col === 'time_sec'
                              ? 'bg-sky-50 text-sky-800'
                              : col === activeDataset.time_config?.column
                                ? 'bg-amber-50 text-amber-800'
                                : 'text-slate-800'
                          }`}
                        >
                          {col}
                          {col === 'time_sec' && <span className="ml-1 text-[10px] font-semibold">(자동 초)</span>}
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
                  <div className="sm:col-span-3 space-y-1">
                    <label className="block text-xs font-bold text-slate-700">기준 Column</label>
                    <select
                      value={mainColumn}
                      onChange={(e) => {
                        setMainColumn(e.target.value);
                        setSelectedElement('__ALL__');
                        setSubSelectedElement('__ALL__');
                        setAnalysis(null);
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
                  <div className="sm:col-span-3 space-y-1">
                    <label className="block text-xs font-bold text-slate-700">
                      Element 선택 (전체 / 단일)
                      {colValuesLoading ? (
                        <span className="ml-1.5 text-[10px] font-normal text-indigo-600">청크 집계 중...</span>
                      ) : colValuesCached ? (
                        <span className="ml-1.5 text-[10px] font-normal text-emerald-700">메모리 캐시됨</span>
                      ) : null}
                    </label>
                    <select
                      value={selectedElement}
                      onChange={(e) => handleSelectElement(e.target.value)}
                      data-testid="eda-element-select"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900"
                    >
                      <option value="__ALL__">전체 ({columnValues.length}개 항목)</option>
                      {columnValues.map((item) => (
                        <option key={item.label} value={item.label}>
                          {item.label} ({fmt(item.count)}건)
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-3 space-y-1">
                    <label className="block text-xs font-bold text-slate-700">
                      Sub Column
                    </label>
                    <select
                      value={subColumn}
                      onChange={(e) => {
                        setSubColumn(e.target.value);
                        setSubSelectedElement('__ALL__');
                      }}
                      data-testid="eda-sub-column-select"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900"
                    >
                      {activeDataset.columns.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-1 space-y-1">
                    <label className="block text-xs font-bold text-slate-700">
                      {activeDataset.time_config?.enabled ? '단위(초)' : '단위(행)'}
                    </label>
                    <input
                      type="number"
                      min={activeDataset.time_config?.enabled ? 0.1 : 1}
                      step={activeDataset.time_config?.enabled ? 'any' : 1}
                      max={100000}
                      value={bucketSize}
                      onChange={(e) => setBucketSize(Number(e.target.value) || 10)}
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-2 font-mono text-xs text-slate-900"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <button
                      type="button"
                      disabled={busy || !mainColumn || !subColumn}
                      onClick={() => handleAnalyze()}
                      data-testid="eda-analyze-btn"
                      className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
                    >
                      {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <BarChart3 className="w-3.5 h-3.5" />}
                      <span>Analysis</span>
                    </button>
                  </div>
                </div>

                {/* Sub Column 필터 & 특정 집계 값 Column 선택 */}
                <div className="mt-3 pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                  <div className="sm:col-span-6 space-y-1">
                    <label className="block text-xs font-bold text-slate-700">
                      Sub Column Filter (전체 / 단일)
                    </label>
                    <select
                      value={subSelectedElement}
                      onChange={(e) => handleSelectSubElement(e.target.value)}
                      data-testid="eda-sub-element-select"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900"
                    >
                      <option value="__ALL__">
                        전체 ({analysis?.sub?.available_values?.length ?? 0}개 항목)
                      </option>
                      {(analysis?.sub?.available_values || []).map((item) => (
                        <option key={item.label} value={item.label}>
                          {item.label} ({fmt(item.count)}건)
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-6 space-y-1">
                    <label className="block text-xs font-bold text-slate-700">
                      집계 대상 Column (개수 · 평균 · 총합 확인)
                    </label>
                    <select
                      value={valueColumn}
                      onChange={(e) => handleSelectValueColumn(e.target.value)}
                      data-testid="eda-value-column-select"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900"
                    >
                      <option value="">Sub Column 자체 ({subColumn || '선택'})</option>
                      {activeDataset.columns.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {analysis?.main && (
                <div className="space-y-4">
                  {/* 기준 Column Element 빠른 선택 바 (전체 또는 단일 Element 선택) */}
                  {Array.isArray(analysis.main.available_values) && analysis.main.available_values.length > 0 && (
                    <div
                      data-testid="eda-value-filter-bar"
                      className="rounded-2xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs font-bold text-slate-900">
                          기준 Column [{analysis.main.column}] Element:{' '}
                          <span className="font-mono text-indigo-700">
                            {selectedElement === '__ALL__'
                              ? `전체 (${analysis.main.available_values.length}개 항목 · ${fmt(analysis.main.total_rows)}행)`
                              : `${selectedElement} (${fmt(analysis.main.total_rows)}행)`}
                          </span>
                        </div>
                        <span className="text-[11px] text-slate-500">
                          전체 또는 Element 1개를 클릭하면 Sub Column 분석 결과가 즉시 전환됩니다.
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleSelectElement('__ALL__')}
                          data-testid="eda-select-all-values-btn"
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold transition-colors ${
                            selectedElement === '__ALL__'
                              ? 'border-slate-900 bg-slate-900 text-white shadow-xs'
                              : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          <span>전체</span>
                        </button>
                        {analysis.main.available_values.map((item) => {
                          const active = selectedElement === item.label;
                          return (
                            <button
                              key={item.label}
                              type="button"
                              disabled={busy}
                              onClick={() => handleSelectElement(item.label)}
                              data-testid={`eda-value-chip-${item.label}`}
                              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                                active
                                  ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
                                  : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-100'
                              }`}
                            >
                              <span>{item.label}</span>
                              <span
                                className={`font-mono text-[10px] ${
                                  active ? 'text-indigo-100' : 'text-slate-400'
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

                  {/* Sub Column 통계 및 그래프 (기준 Column + Sub Column 필터링 결과 기반) */}
                  {analysis.sub && (
                    <div className="space-y-4">
                      {/* Sub Column Element 빠른 필터 바 */}
                      {Array.isArray(analysis.sub.available_values) && analysis.sub.available_values.length > 0 && (
                        <div
                          data-testid="eda-sub-value-filter-bar"
                          className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-2.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="text-xs font-bold text-slate-900">
                              Sub Column [{analysis.sub.column}] Filter:{' '}
                              <span className="font-mono text-emerald-700">
                                {subSelectedElement === '__ALL__'
                                  ? `전체 (${analysis.sub.available_values.length}개 항목 · ${fmt(analysis.sub.filtered_row_count)}행)`
                                  : `${subSelectedElement} (${fmt(analysis.sub.filtered_row_count)}행)`}
                              </span>
                            </div>
                            <span className="text-[11px] text-slate-500">
                              Sub Element를 선택하면 해당 조건의 개수·평균·총합 및 그래프가 즉시 재계산됩니다.
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleSelectSubElement('__ALL__')}
                              data-testid="eda-sub-select-all-btn"
                              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold transition-colors ${
                                subSelectedElement === '__ALL__'
                                  ? 'border-slate-900 bg-slate-900 text-white shadow-xs'
                                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                              }`}
                            >
                              <span>전체</span>
                            </button>
                            {analysis.sub.available_values.map((item) => {
                              const active = subSelectedElement === item.label;
                              return (
                                <button
                                  key={item.label}
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleSelectSubElement(item.label)}
                                  data-testid={`eda-sub-value-chip-${item.label}`}
                                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                                    active
                                      ? 'border-emerald-600 bg-emerald-600 text-white shadow-xs'
                                      : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-100'
                                  }`}
                                >
                                  <span>{item.label}</span>
                                  <span
                                    className={`font-mono text-[10px] ${
                                      active ? 'text-emerald-100' : 'text-slate-400'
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

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-sm font-extrabold text-slate-900">
                          Sub Column 분석:{' '}
                          <span className="text-indigo-700">{analysis.sub.metric_column || analysis.sub.column}</span>
                          <span className="ml-2 inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                            기준: {analysis.sub.filter_column} = {analysis.sub.filter_label}
                          </span>
                          <span className="ml-1.5 inline-flex items-center rounded-md bg-emerald-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-800">
                            Sub: {analysis.sub.column} = {analysis.sub.sub_filter_label || '전체'} ({fmt(analysis.sub.filtered_row_count)}행)
                          </span>
                          {!analysis.sub.is_numeric && (
                            <span className="ml-2 text-xs font-normal text-amber-700">
                              (문자열 컬럼 — 유효 개수 기준으로 집계)
                            </span>
                          )}
                        </h3>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-6 gap-3">
                        {[
                          { label: `[${analysis.sub.metric_column || analysis.sub.column}] 총개수`, value: fmt(analysis.sub.count) },
                          { label: '고유 Element 수', value: fmt(analysis.sub.distinct_count) },
                          { label: '총합 (Sum)', value: fmt(analysis.sub.sum) },
                          { label: '평균값 (Mean)', value: fmt(analysis.sub.mean) },
                          {
                            label: '최소 / 최대',
                            value:
                              analysis.sub.is_numeric && analysis.sub.min !== null
                                ? `${fmt(analysis.sub.min)} / ${fmt(analysis.sub.max)}`
                                : '-',
                          },
                          { label: '최종 누계값', value: fmt(analysis.sub.cumulative_final) },
                        ].map((kpi) => (
                          <div key={kpi.label} className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-3.5">
                            <div className="text-[11px] font-semibold text-indigo-800 truncate" title={kpi.label}>
                              {kpi.label}
                            </div>
                            <div className="mt-1 text-base sm:text-lg font-extrabold text-indigo-950 font-mono">
                              {kpi.value}
                            </div>
                          </div>
                        ))}
                      </div>

                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        <BarChartCard
                          title={`[${analysis.sub.metric_column || analysis.sub.column}] Element별 개수`}
                          subtitle={`[${analysis.sub.filter_column}=${analysis.sub.filter_label} · ${analysis.sub.column}=${analysis.sub.sub_filter_label || '전체'}] 분포`}
                          data={analysis.sub.item_counts}
                          labelKey="label"
                          valueKey="count"
                          color="#4f46e5"
                        />
                        <BarChartCard
                          title={`일정 구간(${analysis.sub.interval_unit_label || `${analysis.main.unit_size}행`})별 [${analysis.sub.metric_column || analysis.sub.column}] 발생 건수`}
                          subtitle={`[${analysis.sub.filter_column}=${analysis.sub.filter_label} · ${analysis.sub.column}=${analysis.sub.sub_filter_label || '전체'}] ${analysis.sub.interval_mode === 'time_sec' ? '시간(초) 구간 내 발생 건수' : '구간 내 유효 개수'}`}
                          data={analysis.sub.interval_stats}
                          labelKey="bucket"
                          valueKey="count"
                          color="#0ea5e9"
                        />
                        {analysis.sub.is_filtered ? (
                          <>
                            <BarChartCard
                              title={`일정 구간(${analysis.sub.interval_unit_label || `${analysis.main.unit_size}행`})별 [${analysis.sub.metric_column || analysis.sub.column}] ${analysis.sub.is_numeric ? '합계' : '고유 Element 수'}`}
                              subtitle={`[${analysis.sub.filter_column}=${analysis.sub.filter_label} · ${analysis.sub.column}=${analysis.sub.sub_filter_label || '전체'}] 구간별 집계`}
                              data={analysis.sub.interval_stats}
                              labelKey="bucket"
                              valueKey={analysis.sub.is_numeric ? 'sum' : 'distinct_sub_count'}
                              color="#059669"
                            />
                            <LineChartCard
                              title={
                                analysis.sub.is_numeric
                                  ? `[${analysis.sub.metric_column || analysis.sub.column}] 값 추이 (행별)`
                                  : `일정 구간(${analysis.sub.interval_unit_label || `${analysis.main.unit_size}행`})별 [${analysis.sub.metric_column || analysis.sub.column}] 고유 Element 추이`
                              }
                              subtitle={`[${analysis.sub.filter_column}=${analysis.sub.filter_label} · ${analysis.sub.column}=${analysis.sub.sub_filter_label || '전체'}] 필터 결과`}
                              data={analysis.sub.is_numeric ? analysis.sub.cumulative_series : analysis.sub.interval_stats}
                              labelKey={analysis.sub.is_numeric ? 'label' : 'bucket'}
                              valueKey={analysis.sub.is_numeric ? 'value' : 'distinct_sub_count'}
                              color="#7c3aed"
                            />
                          </>
                        ) : (
                          <>
                            <BarChartCard
                              title={`[${analysis.main.column}]별 [${analysis.sub.metric_column || analysis.sub.column}] 합계`}
                              subtitle="기준 Column 항목별 총합"
                              data={analysis.sub.grouped_by_main}
                              labelKey="label"
                              valueKey={analysis.sub.is_numeric ? 'sum' : 'count'}
                              color="#059669"
                            />
                            <BarChartCard
                              title={`[${analysis.main.column}]별 [${analysis.sub.metric_column || analysis.sub.column}] 평균값`}
                              subtitle="기준 Column 항목별 평균"
                              data={analysis.sub.grouped_by_main}
                              labelKey="label"
                              valueKey={analysis.sub.is_numeric ? 'mean' : 'count'}
                              color="#7c3aed"
                            />
                          </>
                        )}
                        <BarChartCard
                          title={`일정 구간(${analysis.sub.interval_unit_label || `${analysis.main.unit_size}행`})별 [${analysis.sub.metric_column || analysis.sub.column}] 평균 개수`}
                          subtitle={`[${analysis.sub.filter_column}=${analysis.sub.filter_label} · ${analysis.sub.column}=${analysis.sub.sub_filter_label || '전체'}] 구간 내 항목당 평균 개수`}
                          data={analysis.sub.interval_stats}
                          labelKey="bucket"
                          valueKey="avg_count"
                          color="#0891b2"
                        />
                        <LineChartCard
                          title={`일정 구간(${analysis.sub.interval_unit_label || `${analysis.main.unit_size}행`})별 [${analysis.sub.metric_column || analysis.sub.column}] 누계값`}
                          subtitle={`[${analysis.sub.filter_column}=${analysis.sub.filter_label} · ${analysis.sub.column}=${analysis.sub.sub_filter_label || '전체'}] 구간 단위 누적 합계`}
                          data={analysis.sub.interval_stats}
                          labelKey="bucket"
                          valueKey="cumulative"
                          color="#be185d"
                        />
                      </div>
                    </div>
                  )}

                  {/* 필터링된 결과 미리보기 (최대 100줄) */}
                  {analysis.filtered_preview?.rows?.length > 0 && (
                    <div
                      data-testid="eda-filtered-preview"
                      className="rounded-2xl bg-white border border-slate-200 shadow-sm p-4 sm:p-5 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                        <div className="flex items-center gap-1.5 font-bold text-slate-900">
                          <Table2 className="w-4 h-4 text-indigo-600" aria-hidden="true" />
                          <span>
                            필터링 결과 미리보기{' '}
                            <span className="font-mono text-indigo-700">
                              [{analysis.main.column} = {analysis.sub?.filter_label || (selectedElement === '__ALL__' ? '전체' : selectedElement)}]
                            </span>
                          </span>
                        </div>
                        <div>
                          필터 결과 총{' '}
                          <strong className="text-slate-900">
                            {fmt(analysis.filtered_preview.total_rows)}
                          </strong>
                          행 중 상위{' '}
                          <strong className="text-indigo-700">
                            {fmt(analysis.filtered_preview.shown_rows)}
                          </strong>
                          줄 표시 (최대 {analysis.filtered_preview.limit}줄)
                        </div>
                      </div>
                      <div className="overflow-auto max-h-[460px] rounded-xl border border-slate-200">
                        <table className="min-w-full divide-y divide-slate-200 text-xs">
                          <thead className="bg-slate-50 sticky top-0 z-10">
                            <tr>
                              <th className="px-3 py-2 text-left font-bold text-slate-500">#</th>
                              {analysis.filtered_preview.columns.map((col) => {
                                const isMain = col === analysis.main.column;
                                const isSub = col === analysis.sub?.column;
                                return (
                                  <th
                                    key={col}
                                    className={`px-3 py-2 text-left font-bold whitespace-nowrap ${
                                      isMain
                                        ? 'bg-indigo-50 text-indigo-800'
                                        : isSub
                                          ? 'bg-emerald-50 text-emerald-800'
                                          : 'text-slate-800'
                                    }`}
                                  >
                                    {col}
                                    {isMain && <span className="ml-1 text-[10px] font-semibold">(기준)</span>}
                                    {isSub && <span className="ml-1 text-[10px] font-semibold">(Sub)</span>}
                                  </th>
                                );
                              })}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 bg-white">
                            {analysis.filtered_preview.rows.map((row, idx) => (
                              <tr key={idx} className="hover:bg-slate-50">
                                <td className="px-3 py-1.5 font-mono text-slate-400">{idx + 1}</td>
                                {analysis.filtered_preview.columns.map((col) => {
                                  const isMain = col === analysis.main.column;
                                  const isSub = col === analysis.sub?.column;
                                  return (
                                    <td
                                      key={col}
                                      className={`px-3 py-1.5 whitespace-nowrap max-w-[260px] truncate ${
                                        isMain
                                          ? 'bg-indigo-50/40 font-semibold text-indigo-950'
                                          : isSub
                                            ? 'bg-emerald-50/40 font-semibold text-emerald-950'
                                            : 'text-slate-700'
                                      }`}
                                    >
                                      {row[col]}
                                    </td>
                                  );
                                })}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {/* 탭 3: AI 파일 분석 & Python 데이터 검색 */}
          {activeTab === 'ai_search' && (
            <section className="space-y-4">
              {/* 1) AI 자연어 기반 파일 분석 & Python 검색 코드 자동 생성 */}
              <div className="rounded-2xl bg-white border border-slate-200 shadow-sm p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-violet-600" />
                      <span>AI 파일 분석 (자연어 조건 → Python 검색 자동 생성·실행)</span>
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      대상 파일: <strong className="text-slate-800">{activeDataset.filename}</strong> (
                      {activeDataset.row_count.toLocaleString('ko-KR')}행 · {activeDataset.columns.length}열)
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setAiSearchQuery(
                        '동일한 ue_context_id를 가지고, event_id가 RA_001, RA_002, RA_003 이후에 RA_004가 보이지 않거나 RA_004에 result가 FAIL인 경우 관련 로그를 모두 보여줘'
                      )
                    }
                    className="rounded-lg border border-violet-200 bg-violet-50 hover:bg-violet-100 px-2.5 py-1 text-[11px] font-bold text-violet-800"
                  >
                    예시 채우기: RA 시퀀스 누락/FAIL 탐지
                  </button>
                </div>

                <textarea
                  rows={3}
                  value={aiSearchQuery}
                  onChange={(e) => setAiSearchQuery(e.target.value)}
                  data-testid="eda-ai-search-input"
                  placeholder="예) 동일한 ue_context_id를 가지고, event_id가 RA_001, RA_002, RA_003 이후에 RA_004가 보이지 않거나 RA_004에 result가 FAIL인 경우 관련 로그를 모두 보여줘"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-violet-500 focus:outline-none"
                />

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busy || !aiSearchQuery.trim()}
                    onClick={() => handleAiAnalyzeSearch({ saveAsDataset: false })}
                    data-testid="eda-ai-search-btn"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 hover:bg-violet-700 px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
                  >
                    {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                    <span>AI 분석 &amp; Python 검색 실행</span>
                  </button>
                </div>
              </div>

              {/* 2) Python 코드 직접 편집 & 실행 */}
              <div className="rounded-2xl bg-white border border-slate-200 shadow-sm p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                      <Code2 className="w-4 h-4 text-slate-700" />
                      <span>Python 데이터 검색 코드 (직접 수정 · 실행 가능)</span>
                    </h3>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      <code>def search(rows):</code> 함수를 정의하세요. 기본 제공:{' '}
                      <code>re, math, statistics, Counter, defaultdict, itertools, datetime, to_float</code> (import 금지)
                    </p>
                  </div>
                </div>

                <textarea
                  rows={10}
                  value={pythonCode}
                  onChange={(e) => setPythonCode(e.target.value)}
                  data-testid="eda-python-code-input"
                  spellCheck={false}
                  className="w-full rounded-xl border border-slate-300 bg-slate-950 text-emerald-200 font-mono text-xs leading-relaxed px-3.5 py-3 focus:border-indigo-500 focus:outline-none"
                />

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busy || !pythonCode.trim()}
                    onClick={() => handleRunPythonSearch({ saveAsDataset: false })}
                    data-testid="eda-python-run-btn"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
                  >
                    {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                    <span>Python 코드 실행</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy || !pythonCode.trim()}
                    onClick={() => handleRunPythonSearch({ saveAsDataset: true })}
                    data-testid="eda-python-save-dataset-btn"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-300 bg-indigo-50 hover:bg-indigo-100 px-3.5 py-2 text-xs font-bold text-indigo-800 disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>실행 후 파일 목록에 저장 (통계 분석 연동)</span>
                  </button>
                </div>
              </div>

              {/* 3) 검색 결과 요약 및 검토된 관련 로그 전체 출력 */}
              {searchResult && (
                <div
                  data-testid="eda-python-search-result"
                  className="rounded-2xl bg-white border border-violet-200 shadow-sm p-5 space-y-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      {searchExplanation && (
                        <div className="text-xs text-slate-600">
                          <strong className="text-violet-800">AI 분석 접근:</strong> {searchExplanation}
                        </div>
                      )}
                      {searchResult.summary && (
                        <div className="text-sm font-bold text-slate-900">{searchResult.summary}</div>
                      )}
                      <div className="text-xs text-slate-500">
                        검출된 관련 로그 총{' '}
                        <strong className="text-violet-700">{fmt(searchResult.total_matched)}</strong>행 중{' '}
                        <strong>{fmt(searchResult.shown_rows)}</strong>행 표시
                        {searchResult.truncated ? ' (최대 500행까지 화면 표시 · 전체 저장 가능)' : ''}
                      </div>
                    </div>

                    {searchResult.matched_rows?.length > 0 && (
                      <button
                        type="button"
                        onClick={handleDownloadSearchCsv}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>검색 결과 CSV 다운로드</span>
                      </button>
                    )}
                  </div>

                  {searchResult.stats && Object.keys(searchResult.stats).length > 0 && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      {Object.entries(searchResult.stats).map(([k, v]) => (
                        <div key={k} className="rounded-xl border border-violet-200 bg-violet-50/50 p-3">
                          <div className="text-[11px] font-semibold text-violet-800 truncate">{k}</div>
                          <div className="mt-0.5 text-base font-extrabold font-mono text-violet-950">
                            {typeof v === 'number' ? fmt(v) : String(v)}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {searchResult.stdout && (
                    <pre className="rounded-xl bg-slate-900 text-slate-100 font-mono text-xs p-3 overflow-x-auto whitespace-pre-wrap">
                      {searchResult.stdout}
                    </pre>
                  )}

                  {searchResult.matched_rows?.length > 0 ? (() => {
                    const colorKeyMap = new Map();
                    if (searchColorColumn) {
                      for (const r of searchResult.matched_rows) {
                        const key = String(r[searchColorColumn] ?? '').trim() || '(빈값)';
                        if (!colorKeyMap.has(key)) {
                          colorKeyMap.set(
                            key,
                            EVENT_ROW_PALETTE[colorKeyMap.size % EVENT_ROW_PALETTE.length]
                          );
                        }
                      }
                    }
                    const legendEntries = Array.from(colorKeyMap.entries()).slice(0, 20);
                    return (
                      <div className="space-y-2.5">
                        {/* EVENT별 색상 구분 설정 및 범례 */}
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2">
                          <div className="flex items-center gap-2 text-xs">
                            <span className="font-bold text-slate-700">색상 구분 기준:</span>
                            <select
                              value={searchColorColumn}
                              onChange={(e) => setSearchColorColumn(e.target.value)}
                              data-testid="eda-search-color-column-select"
                              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-900"
                            >
                              <option value="">색상 구분 안 함</option>
                              {searchResult.columns.map((col) => (
                                <option key={col} value={col}>
                                  {col}
                                </option>
                              ))}
                            </select>
                          </div>
                          {legendEntries.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              {legendEntries.map(([label, style]) => (
                                <span
                                  key={label}
                                  className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-bold ${style.badge}`}
                                >
                                  {label}
                                </span>
                              ))}
                              {colorKeyMap.size > legendEntries.length && (
                                <span className="text-[11px] text-slate-500">
                                  외 {colorKeyMap.size - legendEntries.length}개
                                </span>
                              )}
                            </div>
                          )}
                        </div>

                        <div className="overflow-auto max-h-[520px] rounded-xl border border-slate-200">
                          <table className="min-w-full divide-y divide-slate-200 text-xs">
                            <thead className="bg-slate-50 sticky top-0 z-10">
                              <tr>
                                <th className="px-3 py-2 text-left font-bold text-slate-500">#</th>
                                {searchResult.columns.map((col) => (
                                  <th
                                    key={col}
                                    className={`px-3 py-2 text-left font-bold whitespace-nowrap ${
                                      col.startsWith('_')
                                        ? 'bg-rose-50 text-rose-800'
                                        : col === searchColorColumn
                                          ? 'bg-violet-50 text-violet-900'
                                          : 'text-slate-800'
                                    }`}
                                  >
                                    {col}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200/70 bg-white">
                              {searchResult.matched_rows.map((row, idx) => {
                                const colorKey = searchColorColumn
                                  ? String(row[searchColorColumn] ?? '').trim() || '(빈값)'
                                  : '';
                                const palette = colorKey ? colorKeyMap.get(colorKey) : null;
                                return (
                                  <tr
                                    key={idx}
                                    className={
                                      palette
                                        ? `${palette.rowBg} ${palette.border}`
                                        : 'hover:bg-violet-50/30'
                                    }
                                  >
                                    <td className="px-3 py-1.5 font-mono text-slate-500">{idx + 1}</td>
                                    {searchResult.columns.map((col) => {
                                      const cellVal = String(row[col] ?? '');
                                      const isFail = cellVal.trim().toUpperCase() === 'FAIL';
                                      const isColorCol = Boolean(palette && col === searchColorColumn);
                                      return (
                                        <td
                                          key={col}
                                          className={`px-3 py-1.5 whitespace-nowrap max-w-[260px] truncate ${
                                            col.startsWith('_')
                                              ? 'font-bold text-rose-800'
                                              : isFail
                                                ? 'font-extrabold text-rose-700'
                                                : 'text-slate-800'
                                          }`}
                                        >
                                          {isColorCol ? (
                                            <span
                                              className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[11px] font-bold ${palette.badge}`}
                                            >
                                              {cellVal || '(빈값)'}
                                            </span>
                                          ) : (
                                            cellVal
                                          )}
                                        </td>
                                      );
                                    })}
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    );
                  })() : (
                    <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-xs text-slate-500">
                      조건에 해당하는 로그가 없습니다.
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {/* 탭 4: AI 기반 CSV 파일 분리 */}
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
