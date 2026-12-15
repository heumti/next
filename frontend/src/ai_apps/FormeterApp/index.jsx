import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Copy,
  Download,
  FileCode2,
  FileText,
  FolderUp,
  Loader2,
  MessageSquareCode,
  Play,
  Save,
  Settings,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import { getServiceImageUrl } from '../../components/ServiceIconCard';
import { callFormeter } from './api';

const QUICK_EXAMPLES = [
  {
    label: '대화 → HTML 태그',
    before: '주홍돈 : 하하하\nTeacher : good',
    after: '<h1>주홍돈</h1> <div class="text" id="1">하하하</div>\n<h1>Teacher</h1> <div class="text" id="2">good</div>',
    instruction: '화자 이름은 h1 태그로, 대사는 div.text로 감싸고 id를 1부터 순서대로 부여해 주세요.',
  },
  {
    label: '쉼표 목록 → 마크다운 표',
    before: '사과, 1500원\n바나나, 2000원',
    after: '| 1 | 사과 | 1500원 |\n| 2 | 바나나 | 2000원 |',
    instruction: '번호가 붙은 마크다운 표 행으로 변환해 주세요.',
  },
  {
    label: '키:값 → JSON 항목',
    before: 'name : 홍길동\nrole : 개발자',
    after: '{"id": 1, "key": "name", "value": "홍길동"}\n{"id": 2, "key": "role", "value": "개발자"}',
    instruction: '각 줄을 NDJSON 한 줄로 변환해 주세요.',
  },
];

function downloadTextFile(filename, content) {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function downloadBase64Zip(filename, b64) {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: 'application/zip' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export default function FormeterApp({ service }) {
  const slug = service.slug;
  const fileInputRef = useRef(null);

  const [settingsPanelOpen, setSettingsPanelOpen] = useState(false);
  const [providerInfo, setProviderInfo] = useState({ provider: 'openai', model: '' });

  // Step 1: Examples
  const [beforeExample, setBeforeExample] = useState(QUICK_EXAMPLES[0].before);
  const [afterExample, setAfterExample] = useState(QUICK_EXAMPLES[0].after);
  const [instruction, setInstruction] = useState('');

  // Step 2: Generated / Editable AI System Prompt
  const [activeRuleId, setActiveRuleId] = useState(null);
  const [ruleName, setRuleName] = useState('');
  const [ruleDescription, setRuleDescription] = useState('');
  const [systemPrompt, setSystemPrompt] = useState('');
  const [outputExtension, setOutputExtension] = useState('.html');
  const [samplePreview, setSamplePreview] = useState('');
  const [sampleExactMatch, setSampleExactMatch] = useState(null);

  // Saved prompts
  const [savedRules, setSavedRules] = useState([]);

  // Step 3: Batch files
  const [uploadedFiles, setUploadedFiles] = useState([]);
  const [batchResults, setBatchResults] = useState([]);
  const [batchZip, setBatchZip] = useState({ base64: '', filename: '' });
  const [selectedResultIdx, setSelectedResultIdx] = useState(0);

  // UI state
  const [generating, setGenerating] = useState(false);
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [applying, setApplying] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [noticeMsg, setNoticeMsg] = useState('');

  const loadRules = useCallback(async () => {
    try {
      const res = await callFormeter(slug, 'list_rules');
      setSavedRules(res?.rules || []);
      if (res?.provider || res?.model) {
        setProviderInfo({
          provider: res.provider || 'openai',
          model: res.model || '',
        });
      }
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || '저장된 프롬프트 목록을 불러오지 못했습니다.');
    }
  }, [slug]);

  useEffect(() => {
    loadRules();
  }, [loadRules]);

  useEffect(() => {
    const onSettingsUpdated = () => loadRules();
    window.addEventListener('ai-settings-updated', onSettingsUpdated);
    return () => window.removeEventListener('ai-settings-updated', onSettingsUpdated);
  }, [loadRules]);

  const handleGeneratePrompt = async () => {
    if (!beforeExample.trim() || !afterExample.trim() || generating) return;
    setGenerating(true);
    setErrorMsg('');
    setNoticeMsg('');
    try {
      const res = await callFormeter(slug, 'generate_rule', {
        before_example: beforeExample,
        after_example: afterExample,
        instruction,
      });
      const r = res?.rule;
      if (r) {
        setActiveRuleId(null);
        setRuleName(r.name || '새 변환 프롬프트');
        setRuleDescription(r.description || '');
        setSystemPrompt(r.system_prompt || '');
        setOutputExtension(r.output_extension || '.txt');
        setSamplePreview(r.preview_output || '');
        setSampleExactMatch(Boolean(r.exact_match));
        setNoticeMsg(
          r.exact_match
            ? 'AI가 변환 프롬프트를 생성했으며 예시 테스트 결과 수정 후 예시와 100% 일치합니다.'
            : 'AI가 변환 프롬프트를 생성했습니다. 아래 프롬프트 내용을 확인하거나 미세 조정해 주세요.'
        );
      }
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || 'AI 변환 프롬프트 생성에 실패했습니다.');
    } finally {
      setGenerating(false);
    }
  };

  const handleTestPrompt = async () => {
    if (!systemPrompt.trim() || testing) return;
    setTesting(true);
    setErrorMsg('');
    setNoticeMsg('');
    try {
      const res = await callFormeter(slug, 'test_rule', {
        text: beforeExample,
        expected: afterExample,
        system_prompt: systemPrompt,
        before_example: beforeExample,
        after_example: afterExample,
      });
      setSamplePreview(res?.output || '');
      setSampleExactMatch(res?.exact_match ?? null);
      setNoticeMsg(
        res?.exact_match
          ? 'AI 프롬프트 테스트 완료: 수정 후 예시와 100% 일치합니다.'
          : 'AI 프롬프트 테스트가 완료되었습니다. 아래 미리보기 결과를 확인해 주세요.'
      );
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || 'AI 프롬프트 테스트에 실패했습니다.');
    } finally {
      setTesting(false);
    }
  };

  const handleSavePrompt = async () => {
    if (!ruleName.trim() || !systemPrompt.trim() || saving) return;
    setSaving(true);
    setErrorMsg('');
    setNoticeMsg('');
    try {
      const res = await callFormeter(slug, 'save_rule', {
        rule_id: activeRuleId || undefined,
        name: ruleName.trim(),
        description: ruleDescription.trim(),
        system_prompt: systemPrompt,
        output_extension: outputExtension,
        before_example: beforeExample,
        after_example: afterExample,
      });
      setSavedRules(res?.rules || []);
      if (res?.saved?.id) setActiveRuleId(res.saved.id);
      setNoticeMsg(`'${ruleName.trim()}' AI 변환 프롬프트가 저장되었습니다.`);
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || '프롬프트 저장에 실패했습니다.');
    } finally {
      setSaving(false);
    }
  };

  const handleLoadSavedRule = (rule) => {
    setActiveRuleId(rule.id);
    setRuleName(rule.name);
    setRuleDescription(rule.description || '');
    setSystemPrompt(rule.system_prompt || '');
    setOutputExtension(rule.output_extension || '.txt');
    if (rule.before_example) setBeforeExample(rule.before_example);
    if (rule.after_example) setAfterExample(rule.after_example);
    setSamplePreview('');
    setSampleExactMatch(null);
    setNoticeMsg(`저장된 프롬프트 '${rule.name}'을(를) 불러왔습니다.`);
  };

  const handleDeleteSavedRule = async (ruleId) => {
    try {
      const res = await callFormeter(slug, 'delete_rule', { rule_id: ruleId });
      setSavedRules(res?.rules || []);
      if (activeRuleId === ruleId) setActiveRuleId(null);
      setNoticeMsg('저장된 프롬프트를 삭제했습니다.');
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || '프롬프트 삭제에 실패했습니다.');
    }
  };

  const handleFilesSelected = async (fileList) => {
    const arr = Array.from(fileList || []);
    if (arr.length === 0) return;
    setErrorMsg('');
    const loaded = [];
    for (const file of arr) {
      try {
        const text = await file.text();
        loaded.push({ name: file.name, size: file.size, content: text });
      } catch {
        setErrorMsg(`'${file.name}' 파일을 텍스트로 읽지 못했습니다.`);
      }
    }
    setUploadedFiles(loaded);
    setBatchResults([]);
    setBatchZip({ base64: '', filename: '' });
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleAddExampleAsFile = () => {
    if (!beforeExample.trim()) return;
    setUploadedFiles([
      {
        name: 'sample_example.txt',
        size: new Blob([beforeExample]).size,
        content: beforeExample,
      },
    ]);
    setBatchResults([]);
    setBatchZip({ base64: '', filename: '' });
  };

  const handleApplyToFiles = async () => {
    if (!systemPrompt.trim() || uploadedFiles.length === 0 || applying) return;
    setApplying(true);
    setErrorMsg('');
    setNoticeMsg('');
    try {
      const res = await callFormeter(slug, 'apply_files', {
        system_prompt: systemPrompt,
        before_example: beforeExample,
        after_example: afterExample,
        output_extension: outputExtension,
        files: uploadedFiles.map((f) => ({ name: f.name, content: f.content })),
      });
      const results = res?.results || [];
      setBatchResults(results);
      setBatchZip({
        base64: res?.zip_base64 || '',
        filename: res?.zip_filename || 'formeter_converted_files.zip',
      });
      setSelectedResultIdx(0);
      setNoticeMsg(`AI 모델이 총 ${results.length}개 파일을 변환했습니다. 아래에서 결과를 확인하고 다운로드하세요.`);
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || 'AI 파일 변환에 실패했습니다.');
    } finally {
      setApplying(false);
    }
  };

  const activeResult = batchResults[selectedResultIdx] || null;

  return (
    <div className="space-y-6" data-testid="formeter-app">
      {/* 상단 헤더 */}
      <div className="rounded-2xl bg-white border border-slate-200 shadow-sm p-5 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <img
              src={getServiceImageUrl(service.slug)}
              alt="Formeter"
              data-testid="formeter-service-icon"
              className="w-14 h-14 rounded-xl object-cover ring-1 ring-emerald-200 shadow-xs shrink-0"
            />
            <h1
              data-testid="formeter-service-title"
              className="text-xl sm:text-2xl font-bold text-slate-900 truncate"
            >
              Formeter
            </h1>
          </div>

          <button
            type="button"
            onClick={() => setSettingsPanelOpen((prev) => !prev)}
            data-testid="formeter-settings-toggle-btn"
            aria-expanded={settingsPanelOpen}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-sm font-bold shrink-0 transition-colors ${
              settingsPanelOpen
                ? 'border-emerald-600 bg-emerald-600 text-white shadow-xs'
                : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <Settings className="w-4 h-4" aria-hidden="true" />
            <span>설정</span>
          </button>
        </div>

        {settingsPanelOpen && (
          <div
            data-testid="formeter-settings-panel"
            className="rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-3 flex flex-wrap items-center gap-2 text-xs"
          >
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 font-semibold text-emerald-800">
              <FileCode2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Formeter · AI 프롬프트 기반 변환 · 독립 DB(formeter.db)</span>
            </span>
            {providerInfo.model && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white border border-slate-200 px-3 py-1 font-mono text-slate-700">
                <Sparkles className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                <span>
                  {providerInfo.provider.toUpperCase()} · {providerInfo.model}
                </span>
              </span>
            )}
          </div>
        )}

        {errorMsg && (
          <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-700">
            {errorMsg}
          </div>
        )}
        {noticeMsg && (
          <div
            role="status"
            data-testid="formeter-notice"
            className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-900 flex items-center gap-2"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
            <span>{noticeMsg}</span>
          </div>
        )}
      </div>

      {/* 1단계: 수정 전·후 예시 입력 & AI 변환 프롬프트 생성 */}
      <section className="rounded-2xl bg-white border border-slate-200 shadow-sm p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Wand2 className="w-4 h-4 text-emerald-600" aria-hidden="true" />
            <span>1. 수정 전·후 예시 입력 및 AI 변환 프롬프트 생성</span>
          </h2>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-slate-500">빠른 예시:</span>
            {QUICK_EXAMPLES.map((ex, idx) => (
              <button
                key={ex.label}
                type="button"
                onClick={() => {
                  setBeforeExample(ex.before);
                  setAfterExample(ex.after);
                  setInstruction(ex.instruction);
                }}
                data-testid={`formeter-example-btn-${idx}`}
                className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
              >
                {ex.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700 block">[수정 전] 예시</label>
            <textarea
              rows={5}
              value={beforeExample}
              onChange={(e) => setBeforeExample(e.target.value)}
              data-testid="formeter-before-input"
              placeholder="주홍돈 : 하하하&#10;Teacher : good"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 font-mono text-xs sm:text-sm text-slate-900 leading-relaxed focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700 block">[수정 후] 예시</label>
            <textarea
              rows={5}
              value={afterExample}
              onChange={(e) => setAfterExample(e.target.value)}
              data-testid="formeter-after-input"
              placeholder='<h1>주홍돈</h1> <div class="text" id="1">하하하</div>'
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 font-mono text-xs sm:text-sm text-slate-900 leading-relaxed focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
            />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <input
            type="text"
            value={instruction}
            onChange={(e) => setInstruction(e.target.value)}
            placeholder="추가 요청사항 (선택): 예) id는 1부터 자동 증가, 화자가 없는 줄은 그대로 유지"
            className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2 text-xs sm:text-sm text-slate-800 focus:border-emerald-500 focus:outline-none"
          />
          <button
            type="button"
            disabled={generating || !beforeExample.trim() || !afterExample.trim()}
            onClick={handleGeneratePrompt}
            data-testid="formeter-generate-rule-btn"
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-5 py-2.5 text-sm font-bold text-white shadow-xs disabled:opacity-50 shrink-0"
          >
            {generating ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="w-4 h-4" aria-hidden="true" />
            )}
            <span>{generating ? 'AI 프롬프트 생성 중...' : 'AI 변환 프롬프트 생성'}</span>
          </button>
        </div>
      </section>

      {/* 2단계: AI 변환 프롬프트 확인 · 편집 · 테스트 · 저장 */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-8 rounded-2xl bg-white border border-slate-200 shadow-sm p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <MessageSquareCode className="w-4 h-4 text-emerald-600" aria-hidden="true" />
              <span>2. AI 모델용 변환 프롬프트 확인 · 수정</span>
            </h2>
            {sampleExactMatch !== null && (
              <span
                data-testid="formeter-match-badge"
                className={`rounded-full border px-3 py-0.5 text-xs font-bold ${
                  sampleExactMatch
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                    : 'border-amber-300 bg-amber-50 text-amber-800'
                }`}
              >
                {sampleExactMatch ? '예시 100% 일치' : '예시와 일부 차이 (프롬프트 조정 가능)'}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-8 space-y-1">
              <label className="text-xs font-bold text-slate-700 block">프롬프트 이름</label>
              <input
                type="text"
                value={ruleName}
                onChange={(e) => setRuleName(e.target.value)}
                placeholder="예: 대화 텍스트 HTML 변환 프롬프트"
                data-testid="formeter-rule-name"
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs sm:text-sm text-slate-900"
              />
            </div>
            <div className="sm:col-span-4 space-y-1">
              <label className="text-xs font-bold text-slate-700 block">출력 파일 확장자</label>
              <input
                type="text"
                value={outputExtension}
                onChange={(e) => setOutputExtension(e.target.value)}
                placeholder=".html"
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs sm:text-sm text-slate-900"
              />
            </div>
          </div>

          {ruleDescription && (
            <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
              {ruleDescription}
            </p>
          )}

          <div className="space-y-1">
            <label className="text-xs font-bold text-slate-700 block">
              AI 모델용 변환 프롬프트 (System Prompt — 파일 변환 시 AI 모델에 그대로 전달됩니다)
            </label>
            <textarea
              rows={9}
              value={systemPrompt}
              onChange={(e) => setSystemPrompt(e.target.value)}
              data-testid="formeter-system-prompt"
              placeholder="상단의 [AI 변환 프롬프트 생성] 버튼을 누르면 수정 전·후 예시를 분석한 AI 변환 프롬프트가 자동으로 작성됩니다."
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-xs sm:text-sm text-slate-900 bg-slate-50 focus:bg-white leading-relaxed focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
            />
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={testing || !systemPrompt.trim()}
              onClick={handleTestPrompt}
              data-testid="formeter-test-rule-btn"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-700 disabled:opacity-50"
            >
              {testing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{testing ? 'AI 테스트 중...' : '예시로 AI 테스트'}</span>
            </button>
            <button
              type="button"
              disabled={saving || !ruleName.trim() || !systemPrompt.trim()}
              onClick={handleSavePrompt}
              data-testid="formeter-save-rule-btn"
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 px-3.5 py-2 text-xs font-bold text-white disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" aria-hidden="true" />
              <span>프롬프트 저장</span>
            </button>
          </div>

          {samplePreview && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3 space-y-1">
              <div className="text-[11px] font-bold text-emerald-900">AI 예시 변환 미리보기</div>
              <pre
                data-testid="formeter-sample-preview"
                className="text-xs font-mono text-slate-800 whitespace-pre-wrap break-all bg-white rounded-lg border border-emerald-100 p-2.5"
              >
                {samplePreview}
              </pre>
            </div>
          )}
        </section>

        {/* 저장된 프롬프트 목록 */}
        <section className="lg:col-span-4 rounded-2xl bg-white border border-slate-200 shadow-sm p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900">저장된 변환 프롬프트 ({savedRules.length})</h2>
          </div>
          {savedRules.length === 0 ? (
            <p className="text-xs text-slate-400 py-6 text-center border border-dashed border-slate-200 rounded-xl">
              저장된 프롬프트가 없습니다.
              <br />
              프롬프트를 생성한 뒤 [프롬프트 저장]으로 재사용할 수 있습니다.
            </p>
          ) : (
            <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
              {savedRules.map((r) => (
                <div
                  key={r.id}
                  className={`rounded-xl border p-3 transition-colors ${
                    activeRuleId === r.id
                      ? 'border-emerald-400 bg-emerald-50/60'
                      : 'border-slate-200 bg-slate-50/50 hover:border-emerald-300'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => handleLoadSavedRule(r)}
                      className="text-left min-w-0 flex-1"
                    >
                      <div className="text-xs font-bold text-slate-900 truncate">{r.name}</div>
                      <div className="text-[11px] text-slate-500 line-clamp-2 mt-0.5">
                        {r.description || r.system_prompt}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteSavedRule(r.id)}
                      aria-label="프롬프트 삭제"
                      className="p-1 text-slate-400 hover:text-red-600 rounded"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* 3단계: 텍스트 파일 업로드 & AI 모델 변환 · 다운로드 */}
      <section className="rounded-2xl bg-white border border-slate-200 shadow-sm p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <FolderUp className="w-4 h-4 text-emerald-600" aria-hidden="true" />
            <span>3. 텍스트 파일 업로드 및 AI 모델 변환</span>
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".txt,.md,.csv,.tsv,.log,.html,.xml,.json,.yaml,.yml,.ini,.srt"
              onChange={(e) => handleFilesSelected(e.target.files)}
              className="hidden"
              data-testid="formeter-file-input"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-700"
            >
              <FolderUp className="w-4 h-4 text-emerald-600" aria-hidden="true" />
              <span>파일 선택 (복수 가능)</span>
            </button>
            <button
              type="button"
              onClick={handleAddExampleAsFile}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 px-3 py-2 text-xs font-semibold text-emerald-800"
            >
              <FileText className="w-3.5 h-3.5" aria-hidden="true" />
              <span>예시 텍스트로 테스트 파일 채우기</span>
            </button>
            <button
              type="button"
              disabled={applying || !systemPrompt.trim() || uploadedFiles.length === 0}
              onClick={handleApplyToFiles}
              data-testid="formeter-apply-files-btn"
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-4 py-2 text-xs font-bold text-white shadow-xs disabled:opacity-50"
            >
              {applying ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="w-4 h-4" aria-hidden="true" />
              )}
              <span>
                {applying ? 'AI가 파일 변환 중...' : `${uploadedFiles.length}개 파일 AI 변환 실행`}
              </span>
            </button>
          </div>
        </div>

        {uploadedFiles.length === 0 ? (
          <div
            onClick={() => fileInputRef.current?.click()}
            className="cursor-pointer rounded-xl border-2 border-dashed border-slate-200 hover:border-emerald-300 bg-slate-50/60 py-8 px-4 text-center text-xs text-slate-500 transition-colors"
          >
            여기를 클릭하거나 상단 <strong>[파일 선택]</strong> 버튼으로 변환할 텍스트 파일들을 불러오세요.
            <br />
            <span className="text-[11px] text-slate-400">
              (새 파일을 선택하면 기존 선택 파일은 자동 교체됩니다 · 긴 파일은 6,000자 단위로 자동 분할 변환)
            </span>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            {uploadedFiles.map((f, idx) => (
              <div
                key={`${f.name}-${idx}`}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs"
              >
                <FileText className="w-3.5 h-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
                <span className="font-semibold text-slate-800">{f.name}</span>
                <span className="text-[11px] text-slate-400">
                  ({Math.max(1, Math.round(f.size / 1024))}KB)
                </span>
                <button
                  type="button"
                  onClick={() => setUploadedFiles((prev) => prev.filter((_, i) => i !== idx))}
                  className="text-slate-400 hover:text-red-600"
                  aria-label="제거"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* 변환 결과 미리보기 & 다운로드 */}
        {batchResults.length > 0 && (
          <div className="pt-4 border-t border-slate-200 space-y-4" data-testid="formeter-batch-results">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {batchResults.map((res, idx) => (
                  <button
                    key={res.output_name}
                    type="button"
                    onClick={() => setSelectedResultIdx(idx)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                      idx === selectedResultIdx
                        ? 'border-emerald-600 bg-emerald-600 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {res.output_name} ({res.output_lines}줄)
                  </button>
                ))}
              </div>

              {batchZip.base64 && (
                <button
                  type="button"
                  onClick={() => downloadBase64Zip(batchZip.filename, batchZip.base64)}
                  data-testid="formeter-download-zip-btn"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 px-3.5 py-2 text-xs font-bold text-white"
                >
                  <Archive className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>전체 ZIP 다운로드</span>
                </button>
              )}
            </div>

            {activeResult && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs font-bold text-slate-700">
                    <span>원본 ({activeResult.original_name})</span>
                    <span className="font-normal text-slate-500">총 {activeResult.total_lines}줄</span>
                  </div>
                  <pre className="text-xs font-mono text-slate-700 whitespace-pre-wrap break-all max-h-80 overflow-y-auto bg-white rounded-lg border border-slate-200 p-3">
                    {activeResult.original_content}
                  </pre>
                </div>

                <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs font-bold text-emerald-900">
                    <span>AI 변환 결과 ({activeResult.output_name})</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(activeResult.output_content);
                          setNoticeMsg('변환 결과를 클립보드에 복사했습니다.');
                        }}
                        className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-white px-2 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-50"
                      >
                        <Copy className="w-3 h-3" aria-hidden="true" />
                        <span>복사</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          downloadTextFile(activeResult.output_name, activeResult.output_content)
                        }
                        data-testid="formeter-download-single-btn"
                        className="inline-flex items-center gap-1 rounded-md bg-emerald-600 hover:bg-emerald-700 px-2.5 py-1 text-[11px] font-semibold text-white"
                      >
                        <Download className="w-3 h-3" aria-hidden="true" />
                        <span>다운로드</span>
                      </button>
                    </div>
                  </div>
                  <pre
                    data-testid="formeter-output-content"
                    className="text-xs font-mono text-slate-900 whitespace-pre-wrap break-all max-h-80 overflow-y-auto bg-white rounded-lg border border-emerald-200 p-3"
                  >
                    {activeResult.output_content}
                  </pre>
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
