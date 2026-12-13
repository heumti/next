import { FolderCog, FolderOpen, KeyRound, Loader2, Unlink } from 'lucide-react';
import { useDataDirectory } from '../context/DataDirectoryContext';
import { BOOKCLUB_SUBDIR, DIARY_SUBDIR } from '../storage/dataDirectory';

/** Main-screen card: choose the local data folder shared by 그림일기(diary) and 독서토론(bookclub). */
export default function DataDirectorySettings() {
  const dataDir = useDataDirectory();
  const { status, folderName } = dataDir;

  const statusText = {
    loading: '저장된 폴더 설정을 확인하는 중...',
    unsupported: '이 브라우저는 로컬 폴더 저장을 지원하지 않습니다. Chrome 또는 Edge에서 이용해 주세요.',
    unset: '아직 폴더가 설정되지 않았습니다. 그림일기·독서토론 데이터를 저장할 폴더를 선택해 주세요.',
    'needs-permission': `'${folderName}' 폴더에 다시 접근하려면 권한 허용이 필요합니다.`,
    ready: `'${folderName}' 폴더에 저장합니다.`,
  }[status];

  return (
    <section
      data-testid="data-directory-settings"
      aria-labelledby="data-directory-heading"
      className="mb-6 rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <span className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 inline-flex items-center justify-center shrink-0">
            <FolderCog className="w-5 h-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 id="data-directory-heading" className="text-base font-bold text-slate-900">
              내 PC 데이터 폴더 설정
            </h2>
            <p data-testid="data-directory-status" className="text-sm text-slate-600">
              {statusText}
            </p>
            {status === 'ready' && (
              <p className="mt-0.5 text-xs text-slate-500">
                하위 폴더:{' '}
                <span className="font-mono font-semibold text-slate-700">
                  {folderName}/{DIARY_SUBDIR}
                </span>{' '}
                (그림일기) ·{' '}
                <span className="font-mono font-semibold text-slate-700">
                  {folderName}/{BOOKCLUB_SUBDIR}
                </span>{' '}
                (독서토론)
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {status === 'loading' && <Loader2 className="w-5 h-5 animate-spin text-slate-400" aria-hidden="true" />}
          {status === 'needs-permission' && (
            <button
              type="button"
              onClick={dataDir.requestPermission}
              data-testid="data-directory-permission-btn"
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 px-3.5 py-2 text-sm font-bold text-white"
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
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-3.5 py-2 text-sm font-bold text-slate-800"
            >
              <FolderOpen className="w-4 h-4" aria-hidden="true" />
              <span>{status === 'unset' ? '폴더 선택' : '폴더 변경'}</span>
            </button>
          )}
          {(status === 'ready' || status === 'needs-permission') && (
            <button
              type="button"
              onClick={dataDir.clear}
              data-testid="data-directory-clear-btn"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-3 py-2 text-sm text-slate-600"
            >
              <Unlink className="w-4 h-4" aria-hidden="true" />
              <span>해제</span>
            </button>
          )}
        </div>
      </div>
      {dataDir.error && (
        <p role="alert" className="mt-2 text-sm text-rose-700">
          {dataDir.error}
        </p>
      )}
    </section>
  );
}
