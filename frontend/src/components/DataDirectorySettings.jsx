import { useEffect } from 'react';
import { AlertTriangle, FolderCog, FolderOpen, KeyRound, Loader2, Unlink, X } from 'lucide-react';
import { useDataDirectory } from '../context/DataDirectoryContext';
import { BOOKCLUB_SUBDIR, DIARY_SUBDIR, SSHLOG_SUBDIR } from '../storage/dataDirectory';

/** Header modal: choose the local data folder shared by 그림일기(diary) and 독서토론(bookclub). */
export default function DataDirectorySettings({ isOpen, onClose }) {
  const dataDir = useDataDirectory();
  const { status, folderName } = dataDir;

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isWarning = status === 'unset' || status === 'needs-permission' || status === 'unsupported';

  const statusText = {
    loading: '저장된 폴더 설정을 확인하는 중...',
    unsupported: '이 브라우저는 로컬 폴더 저장을 지원하지 않습니다. Chrome 또는 Edge에서 이용해 주세요.',
    unset: '아직 폴더가 설정되지 않았습니다. 그림일기·독서토론 데이터를 저장할 폴더를 선택해 주세요.',
    'needs-permission': `'${folderName}' 폴더에 다시 접근하려면 권한 허용이 필요합니다.`,
    ready: `'${folderName}' 폴더에 저장합니다.`,
  }[status];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 px-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="data-directory-heading"
        data-testid="data-directory-settings"
        className="w-full max-w-lg rounded-2xl bg-white shadow-xl border border-slate-200 p-6"
      >
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="flex items-center gap-3 min-w-0">
            <span
              className={`w-10 h-10 rounded-xl inline-flex items-center justify-center shrink-0 ${
                isWarning
                  ? 'bg-rose-100 text-rose-700'
                  : status === 'ready'
                    ? 'bg-emerald-100 text-emerald-700'
                    : 'bg-slate-100 text-slate-600'
              }`}
            >
              {isWarning ? (
                <AlertTriangle className="w-5 h-5" aria-hidden="true" />
              ) : (
                <FolderCog className="w-5 h-5" aria-hidden="true" />
              )}
            </span>
            <div className="min-w-0">
              <h2 id="data-directory-heading" className="text-lg font-bold text-slate-900">
                내 PC 데이터 폴더 설정
              </h2>
              <p className="text-xs text-slate-500">
                그림일기 · 독서토론 · SSH 로그 데이터가 저장될 로컬 폴더
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="폴더 설정 닫기"
            className="shrink-0 rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div
          className={`rounded-xl border px-4 py-3 text-sm ${
            isWarning
              ? 'border-rose-200 bg-rose-50 text-rose-900'
              : status === 'ready'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border-slate-200 bg-slate-50 text-slate-700'
          }`}
        >
          <p data-testid="data-directory-status" className="font-medium">
            {statusText}
          </p>
          {status === 'ready' && (
            <p className="mt-1.5 text-xs text-emerald-800/90">
              하위 폴더:{' '}
              <span className="font-mono font-semibold">
                {folderName}/{DIARY_SUBDIR}
              </span>{' '}
              (그림일기) ·{' '}
              <span className="font-mono font-semibold">
                {folderName}/{BOOKCLUB_SUBDIR}
              </span>{' '}
              (독서토론) ·{' '}
              <span className="font-mono font-semibold">
                {folderName}/{SSHLOG_SUBDIR}
              </span>{' '}
              (SSH 로그)
            </p>
          )}
        </div>

        {dataDir.error && (
          <p role="alert" className="mt-3 text-sm text-rose-700">
            {dataDir.error}
          </p>
        )}

        <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
          {status === 'loading' && (
            <Loader2 className="w-5 h-5 animate-spin text-slate-400 mr-auto" aria-hidden="true" />
          )}
          {(status === 'ready' || status === 'needs-permission') && (
            <button
              type="button"
              onClick={dataDir.clear}
              data-testid="data-directory-clear-btn"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-3 py-2 text-sm text-slate-600 mr-auto"
            >
              <Unlink className="w-4 h-4" aria-hidden="true" />
              <span>해제</span>
            </button>
          )}
          {status === 'needs-permission' && (
            <button
              type="button"
              onClick={dataDir.requestPermission}
              data-testid="data-directory-permission-btn"
              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 px-3.5 py-2 text-sm font-bold text-white"
            >
              <KeyRound className="w-4 h-4" aria-hidden="true" />
              <span>접근 권한 허용</span>
            </button>
          )}
          {status !== 'loading' && status !== 'unsupported' && (
            <button
              type="button"
              onClick={dataDir.pick}
              data-testid="data-directory-pick-btn"
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-bold transition-colors ${
                status === 'unset'
                  ? 'bg-rose-600 hover:bg-rose-700 text-white'
                  : 'border border-slate-300 bg-white hover:bg-slate-50 text-slate-800'
              }`}
            >
              <FolderOpen className="w-4 h-4" aria-hidden="true" />
              <span>{status === 'unset' ? '폴더 선택' : '폴더 변경'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-3.5 py-2 text-sm font-medium text-slate-700"
          >
            닫기
          </button>
        </div>
      </div>
    </div>
  );
}
