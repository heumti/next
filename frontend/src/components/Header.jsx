import { useCallback, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertTriangle, FolderCog, FolderOpen, LogOut, MapPin, Settings, Sliders, User as UserIcon } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useDataDirectory } from '../context/DataDirectoryContext';
import AiModelSettingsModal, { PROVIDER_LABELS } from './AiModelSettingsModal';
import DataDirectorySettings from './DataDirectorySettings';
import LocationSettingsModal from './LocationSettingsModal';
import NextBrandIcon from './NextBrandIcon';
import ProfileModal from './ProfileModal';

export default function Header() {
  const { user, logout } = useAuth();
  const dataDir = useDataDirectory();
  const navigate = useNavigate();
  const [modelModalOpen, setModelModalOpen] = useState(false);
  const [folderModalOpen, setFolderModalOpen] = useState(false);
  const [locationModalOpen, setLocationModalOpen] = useState(false);
  const [activeLocation, setActiveLocation] = useState(null);
  const [activeSettings, setActiveSettings] = useState(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const closeProfile = useCallback(() => setProfileOpen(false), []);
  const closeFolderModal = useCallback(() => setFolderModalOpen(false), []);
  const closeLocationModal = useCallback(() => setLocationModalOpen(false), []);
  const handleLocationLoaded = useCallback((info) => {
    setActiveLocation(info);
  }, []);

  const folderWarning =
    dataDir.status === 'unset' ||
    dataDir.status === 'needs-permission' ||
    dataDir.status === 'unsupported';
  const folderReady = dataDir.status === 'ready';
  const folderBadgeText =
    dataDir.status === 'unset'
      ? '미설정'
      : dataDir.status === 'needs-permission'
        ? '권한 필요'
        : dataDir.status === 'unsupported'
          ? '미지원'
          : folderReady
            ? dataDir.folderName
            : '';

  const activeProviderMeta = activeSettings?.providers?.find(
    (p) => p.id === activeSettings.provider
  );
  const apiKeyMissing = Boolean(
    activeSettings &&
      !activeSettings.mock_mode &&
      activeProviderMeta &&
      !activeProviderMeta.api_key_configured
  );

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
            className="flex items-center gap-2.5 text-slate-900 font-extrabold text-xl tracking-wider hover:text-red-600 transition-colors"
          >
            <NextBrandIcon className="w-9 h-9 rounded-xl shadow-xs shrink-0" />
            <span>NEXT</span>
          </Link>

          {user && (
            <div className="flex items-center gap-2.5">
              {user.role === 'ADMIN' && (
                <Link
                  to="/admin"
                  data-testid="admin-nav-btn"
                  className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-indigo-200 bg-indigo-50 px-3 text-sm font-medium text-indigo-700 hover:bg-indigo-100 transition-colors"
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
                className="hidden sm:inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-slate-100 px-3 text-sm font-medium text-slate-700 hover:bg-slate-200 transition-colors"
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

              {/* Model 설정 버튼 */}
              <div
                data-testid="ai-model-settings-bar"
                className="inline-flex items-center gap-1.5"
              >
                <button
                  type="button"
                  onClick={() => setModelModalOpen(true)}
                  data-testid="ai-model-settings-toggle"
                  title={
                    apiKeyMissing
                      ? `${activeProviderMeta?.env_key_name || 'API Key'}가 설정되지 않았습니다`
                      : 'AI 모델 설정'
                  }
                  className={`inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 text-sm font-medium transition-colors ${
                    apiKeyMissing
                      ? 'border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100'
                      : 'border-indigo-200 bg-indigo-50 text-indigo-800 hover:bg-indigo-100'
                  }`}
                >
                  {apiKeyMissing ? (
                    <AlertTriangle className="w-4 h-4 text-rose-600" aria-hidden="true" />
                  ) : (
                    <Sliders className="w-4 h-4 text-indigo-600" aria-hidden="true" />
                  )}
                  <span>Model 설정</span>
                  {activeSettings && (
                    <span
                      data-testid="active-ai-provider-badge"
                      className={`hidden md:inline-flex items-center rounded-full bg-white border px-2 py-0.5 text-[11px] font-bold ${
                        apiKeyMissing
                          ? 'border-rose-200 text-rose-700'
                          : 'border-indigo-200 text-indigo-700'
                      }`}
                    >
                      {PROVIDER_LABELS[activeSettings.provider] || activeSettings.provider}
                    </span>
                  )}
                </button>
                {apiKeyMissing && (
                  <button
                    type="button"
                    onClick={() => setModelModalOpen(true)}
                    data-testid="header-api-key-error"
                    className="inline-flex h-9 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-rose-300 bg-rose-100 px-2.5 text-xs font-bold text-rose-700 hover:bg-rose-200 transition-colors"
                  >
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>API Key 오류</span>
                  </button>
                )}
              </div>

              {/* Model 설정 바로 옆: 위치 설정 버튼 */}
              <button
                type="button"
                onClick={() => setLocationModalOpen(true)}
                data-testid="weather-change-location-btn"
                title={
                  activeLocation?.city
                    ? `현재 위치: ${activeLocation.city}`
                    : '날씨 기준 위치 설정'
                }
                className={`inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 text-sm font-medium transition-colors ${
                  activeLocation?.manualCity
                    ? 'border-sky-300 bg-sky-50 text-sky-800 hover:bg-sky-100'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <MapPin className="w-4 h-4 text-sky-600" aria-hidden="true" />
                <span>위치 설정</span>
                {activeLocation?.city && (
                  <span
                    data-testid="header-location-badge"
                    className="hidden md:inline-flex items-center rounded-full bg-white border border-sky-200 px-2 py-0.5 text-[11px] font-bold text-sky-700 max-w-[90px] truncate"
                  >
                    {activeLocation.city}
                  </span>
                )}
              </button>

              {/* Model 설정 바로 옆: 폴더 설정 버튼 (미설정·권한필요 시 경고 색상) */}
              <button
                type="button"
                onClick={() => setFolderModalOpen(true)}
                data-testid="data-directory-toggle"
                data-status={dataDir.status}
                title={
                  folderReady
                    ? `데이터 폴더: ${dataDir.folderName}`
                    : '그림일기·독서토론 데이터 저장 폴더가 설정되지 않았습니다'
                }
                className={`inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 text-sm font-medium transition-colors ${
                  folderWarning
                    ? 'border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100'
                    : folderReady
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                      : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                }`}
              >
                {folderWarning ? (
                  <AlertTriangle className="w-4 h-4 text-rose-600" aria-hidden="true" />
                ) : folderReady ? (
                  <FolderOpen className="w-4 h-4 text-emerald-600" aria-hidden="true" />
                ) : (
                  <FolderCog className="w-4 h-4 text-slate-500" aria-hidden="true" />
                )}
                <span>폴더 설정</span>
                {folderBadgeText && (
                  <span
                    data-testid="data-directory-badge"
                    className={`hidden md:inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-bold max-w-[100px] truncate ${
                      folderWarning
                        ? 'bg-white border-rose-200 text-rose-700'
                        : 'bg-white border-emerald-200 text-emerald-700'
                    }`}
                  >
                    {folderBadgeText}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={handleLogout}
                data-testid="logout-btn"
                className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors"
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
        <LocationSettingsModal
          isOpen={locationModalOpen}
          onClose={closeLocationModal}
          onLocationLoaded={handleLocationLoaded}
        />
      )}

      {user && (
        <DataDirectorySettings isOpen={folderModalOpen} onClose={closeFolderModal} />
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
