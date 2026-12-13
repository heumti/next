import { useCallback, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { LogOut, Settings, Sliders, Sparkles, User as UserIcon } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import AiModelSettingsModal, { PROVIDER_LABELS } from './AiModelSettingsModal';
import ProfileModal from './ProfileModal';

export default function Header() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [modelModalOpen, setModelModalOpen] = useState(false);
  const [activeSettings, setActiveSettings] = useState(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const closeProfile = useCallback(() => setProfileOpen(false), []);

  const handleSettingsLoaded = useCallback((data) => {
    setActiveSettings(data);
  }, []);

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  return (
    <>
      <header className="bg-white border-b border-slate-200 sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <Link
            to="/"
            className="flex items-center gap-2.5 text-slate-900 font-bold text-lg hover:text-indigo-600 transition-colors"
          >
            <span className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" aria-hidden="true" />
            </span>
            <span>Next App Portal</span>
          </Link>

          {user && (
            <div className="flex items-center gap-2.5">
              {user.role === 'ADMIN' && (
                <Link
                  to="/admin"
                  data-testid="admin-nav-btn"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-sm font-medium text-indigo-700 hover:bg-indigo-100 transition-colors"
                >
                  <Settings className="w-4 h-4" aria-hidden="true" />
                  <span>관리자 설정</span>
                </Link>
              )}

              <button
                type="button"
                onClick={() => setProfileOpen(true)}
                data-testid="header-profile-btn"
                title="내 정보 (영어 이름 · 성별)"
                className="hidden sm:inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-200 transition-colors"
              >
                <UserIcon className="w-4 h-4 text-slate-500" aria-hidden="true" />
                <span data-testid="header-user-name">{user.name}님</span>
                {(!user.name_en || !user.gender) && (
                  <span
                    data-testid="header-profile-missing"
                    className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800"
                  >
                    영어 이름·성별 입력
                  </span>
                )}
              </button>

              {/* 로그아웃 버튼 바로 옆: Model 설정 버튼 */}
              <div
                data-testid="ai-model-settings-bar"
                className="inline-flex items-center"
              >
                <button
                  type="button"
                  onClick={() => setModelModalOpen(true)}
                  data-testid="ai-model-settings-toggle"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-sm font-semibold text-indigo-800 hover:bg-indigo-100 transition-colors"
                >
                  <Sliders className="w-4 h-4 text-indigo-600" aria-hidden="true" />
                  <span>Model 설정</span>
                  {activeSettings && (
                    <span
                      data-testid="active-ai-provider-badge"
                      className="hidden md:inline-flex items-center rounded-full bg-white border border-indigo-200 px-2 py-0.5 text-[11px] font-bold text-indigo-700"
                    >
                      {PROVIDER_LABELS[activeSettings.provider] || activeSettings.provider}
                    </span>
                  )}
                </button>
              </div>

              <button
                type="button"
                onClick={handleLogout}
                data-testid="logout-btn"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
                <span>로그아웃</span>
              </button>
            </div>
          )}
        </div>
      </header>

      {user && (
        <ProfileModal isOpen={profileOpen} onClose={closeProfile} />
      )}

      {user && (
        <AiModelSettingsModal
          isOpen={modelModalOpen}
          onClose={() => setModelModalOpen(false)}
          onSettingsLoaded={handleSettingsLoaded}
        />
      )}
    </>
  );
}
