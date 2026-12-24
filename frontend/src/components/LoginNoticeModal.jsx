import { AlertTriangle, Megaphone, X } from 'lucide-react';

export default function LoginNoticeModal({
  isOpen,
  onClose,
  announcements = [],
  restrictedApps = [],
}) {
  if (!isOpen || (announcements.length === 0 && restrictedApps.length === 0)) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="login-notice-modal-title"
      data-testid="login-notice-modal"
    >
      <div className="w-full max-w-lg rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
        <div className="flex items-start justify-between gap-3 px-6 py-4 border-b border-slate-200 bg-indigo-50/70">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700">
              {announcements.length > 0 ? (
                <Megaphone className="w-5 h-5" aria-hidden="true" />
              ) : (
                <AlertTriangle className="w-5 h-5 text-amber-600" aria-hidden="true" />
              )}
            </div>
            <div>
              <h2
                id="login-notice-modal-title"
                className="text-base font-bold text-slate-900"
              >
                로그인 안내
              </h2>
              <p className="text-xs text-slate-600">
                주요 공지사항 및 서비스 이용 제약 사항을 확인해 주세요.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="rounded-lg p-1 text-slate-400 hover:bg-white hover:text-slate-600 transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="px-6 py-5 space-y-5 max-h-[65vh] overflow-y-auto">
          {announcements.length > 0 && (
            <section data-testid="login-notice-announcements" className="space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wide text-indigo-700 flex items-center gap-1.5">
                <Megaphone className="w-3.5 h-3.5" aria-hidden="true" />
                <span>주요 공지사항 ({announcements.length}건)</span>
              </h3>
              <ul className="space-y-2.5">
                {announcements.map((item) => (
                  <li
                    key={item.id}
                    data-testid={`login-announcement-item-${item.id}`}
                    className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-3.5"
                  >
                    <p className="text-sm font-bold text-slate-900">{item.title}</p>
                    <p className="mt-1 text-xs leading-relaxed text-slate-700 whitespace-pre-line">
                      {item.content}
                    </p>
                    {item.created_at && (
                      <p className="mt-1.5 text-[11px] text-slate-500">
                        {new Date(item.created_at).toLocaleDateString('ko-KR')}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {restrictedApps.length > 0 && (() => {
            const allHints = new Set(restrictedApps.flatMap((a) => a.hints || []));
            const hasModel = allHints.has('model_settings');
            const hasFolder = allHints.has('folder_settings');
            const hasEnv = allHints.has('env_config');
            const guidanceParts = [];
            if (hasModel || hasFolder) {
              const sub = [hasModel ? '[Model 설정]' : null, hasFolder ? '[폴더 설정]' : null]
                .filter(Boolean)
                .join(' 또는 ');
              guidanceParts.push(`상단 헤더의 [설정] → ${sub}`);
            }
            if (hasEnv) {
              guidanceParts.push('서버 환경변수(backend/.env) 설정');
            }
            const guidanceText =
              guidanceParts.length > 0
                ? `${guidanceParts.join(', ')}을 완료하시면 아래 서비스를 정상 이용할 수 있습니다.`
                : '아래 안내에 따라 필요한 설정을 완료하시면 정상 이용할 수 있습니다.';

            return (
            <section data-testid="login-notice-restrictions" className="space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wide text-amber-800 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600" aria-hidden="true" />
                <span>이용 제약 App 안내 ({restrictedApps.length}개)</span>
              </h3>
              <p data-testid="login-notice-guidance" className="text-xs text-slate-600">
                {guidanceText}
              </p>
              <ul className="space-y-2">
                {restrictedApps.map((app) => (
                  <li
                    key={app.slug}
                    data-testid={`login-restriction-item-${app.slug}`}
                    className="rounded-xl border border-amber-200 bg-amber-50/60 p-3"
                  >
                    <p className="text-xs font-bold text-slate-900">{app.name}</p>
                    <ul className="mt-1 space-y-1">
                      {app.reasons.map((reason, idx) => (
                        <li key={idx} className="text-xs text-amber-900">
                          • {reason}
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            </section>
            );
          })()}
        </div>

        <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            data-testid="login-notice-close-btn"
            className="rounded-lg bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700 transition-colors"
          >
            확인
          </button>
        </div>
      </div>
    </div>
  );
}
