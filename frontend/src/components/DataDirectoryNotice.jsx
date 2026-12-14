import { FolderOpen, KeyRound } from 'lucide-react';
import { useDataDirectory } from '../context/DataDirectoryContext';

/**
 * Shown inside 그림일기 / 독서토론: where the app saves, or what to do when the
 * local data folder is not ready yet.
 */
export default function DataDirectoryNotice({ subdir, appLabel, testIdPrefix }) {
  const dataDir = useDataDirectory();
  const { status, folderName } = dataDir;

  if (status === 'ready') {
    return (
      <div
        data-testid={`${testIdPrefix}-storage-bar`}
        className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs sm:text-sm font-semibold text-emerald-800"
      >
        <FolderOpen className="w-4 h-4" aria-hidden="true" />
        <span>
          저장 위치: <span className="font-mono">{folderName}/{subdir}</span> (내 PC)
        </span>
      </div>
    );
  }

  const message = {
    loading: '데이터 폴더 설정을 확인하는 중입니다...',
    unsupported: `이 브라우저는 로컬 폴더 저장을 지원하지 않아 ${appLabel}을(를) 저장할 수 없습니다. Chrome 또는 Edge에서 이용해 주세요.`,
    unset: `${appLabel} 데이터를 저장할 폴더가 없습니다. 상단 [폴더 설정]에서 폴더를 선택해 주세요.`,
    'needs-permission': `'${folderName}' 폴더 접근 권한이 필요합니다.`,
  }[status];

  return (
    <div
      role="status"
      data-testid={`${testIdPrefix}-storage-bar`}
      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-900"
    >
      <span>{message}</span>
      {status === 'needs-permission' ? (
        <button
          type="button"
          onClick={dataDir.requestPermission}
          data-testid={`${testIdPrefix}-permission-btn`}
          className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 px-3 py-1.5 text-xs sm:text-sm font-bold text-white"
        >
          <KeyRound className="w-4 h-4" aria-hidden="true" />
          <span>접근 권한 허용</span>
        </button>
      ) : status === 'unset' ? (
        <button
          type="button"
          onClick={dataDir.pick}
          data-testid={`${testIdPrefix}-go-settings-link`}
          className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 px-3 py-1.5 text-xs sm:text-sm font-bold text-white"
        >
          <FolderOpen className="w-4 h-4" aria-hidden="true" />
          <span>폴더 선택</span>
        </button>
      ) : null}
    </div>
  );
}
