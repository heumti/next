import { useEffect, useState } from 'react';
import { Check, Copy, Download, X } from 'lucide-react';
import { callStoryTree } from './api';

export default function StoryExportModal({ slug, projectId, onClose }) {
  const [mode, setMode] = useState('base_document');
  const [compiled, setCompiled] = useState(null);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setErrorMsg('');
    callStoryTree(slug, 'compile_story', { project_id: projectId, mode })
      .then((res) => {
        if (active) setCompiled(res);
      })
      .catch((err) => {
        if (active) {
          setErrorMsg(
            err.response?.data?.detail || '전체 이야기 통합 중 오류가 발생했습니다.'
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug, projectId, mode]);

  const handleCopy = async () => {
    if (!compiled?.compiled_text) return;
    try {
      await navigator.clipboard.writeText(compiled.compiled_text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // clipboard API may be restricted in non-HTTPS contexts
    }
  };

  const handleDownloadTxt = () => {
    if (!compiled?.compiled_text) return;
    const safeName = (compiled.project_title || 'story')
      .replace(/[\\/:*?"<>|]/g, '_')
      .trim();
    const blob = new Blob([compiled.compiled_text], {
      type: 'text/plain;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeName}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      data-testid="story-export-modal"
    >
      <div className="w-full max-w-3xl rounded-2xl bg-white shadow-xl border border-slate-200 overflow-hidden flex flex-col max-h-[85vh]">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              전체 이야기 통합 미리보기 및 텍스트 저장
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              트리의 확정 분기를 하나의 완성된 이야기로 조합하여 확인하고 `.txt`로 저장합니다.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            data-testid="story-export-close-btn"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'base_document', label: '현재 확정 기본 문서' },
              { id: 'prefer_kept', label: '유지 확정 우선 통합' },
              { id: 'kept_only', label: '유지 확정 노드만 통합' },
              { id: 'latest_branch', label: '최신 확장 분기 통합' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setMode(opt.id)}
                data-testid={`compile-mode-${opt.id}`}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  mode === opt.id
                    ? 'bg-violet-600 text-white'
                    : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {compiled && (
            <span className="text-xs text-slate-500">
              채택된 노드: <strong>{compiled.selected_node_ids?.length || 0}개</strong>
            </span>
          )}
        </div>

        <div className="p-6 overflow-y-auto flex-1">
          {loading ? (
            <div className="py-12 text-center text-sm text-slate-500">
              이야기를 통합하는 중...
            </div>
          ) : errorMsg ? (
            <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-xs text-red-700">
              {errorMsg}
            </div>
          ) : !compiled?.compiled_text ? (
            <div className="py-12 text-center text-sm text-slate-500">
              선택된 기준에 해당하는 이야기 노드가 없습니다. 노드를 &apos;유지 확정&apos;하거나 다른 통합 모드를 선택해 주세요.
            </div>
          ) : (
            <div
              data-testid="story-compiled-text"
              className="rounded-xl border border-slate-200 bg-slate-50 p-5 text-sm text-slate-800 whitespace-pre-wrap leading-7"
            >
              {compiled.compiled_text}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 px-6 py-4 border-t border-slate-200 bg-white">
          <button
            type="button"
            disabled={!compiled?.compiled_text}
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            {copied ? (
              <Check className="w-4 h-4 text-emerald-600" />
            ) : (
              <Copy className="w-4 h-4" />
            )}
            <span>{copied ? '복사됨' : '본문 복사'}</span>
          </button>

          <button
            type="button"
            disabled={!compiled?.compiled_text}
            onClick={handleDownloadTxt}
            data-testid="story-download-txt-btn"
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            <span>.txt 파일로 저장</span>
          </button>
        </div>
      </div>
    </div>
  );
}
