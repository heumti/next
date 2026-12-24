import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Eye,
  EyeOff,
  FolderCog,
  FolderOpen,
  Settings,
  Sliders,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import EnglishProfileFields from './EnglishProfileFields';
import { PROVIDER_LABELS } from './AiModelSettingsModal';

/** 통합 설정 모달: 가입 정보 변경(이름/이메일/비밀번호/영어 이름/성별) + Model 설정 + 폴더 설정 */
export default function ProfileModal({
  isOpen,
  onClose,
  activeSettings,
  apiKeyMissing,
  folderStatus,
  folderName,
  onOpenModelSettings,
  onOpenFolderSettings,
}) {
  const { user, updateProfile } = useAuth();
  const [name, setName] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [gender, setGender] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setName(user?.name || '');
      setNameEn(user?.name_en || '');
      setGender(user?.gender || '');
      setEmail(user?.email || '');
      setPassword('');
      setPasswordConfirm('');
      setShowPassword(false);
      setError('');
      setSuccess('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen || !user) return null;

  const passwordsMismatch =
    (password.length > 0 || passwordConfirm.length > 0) &&
    password !== passwordConfirm;

  const folderWarning =
    folderStatus === 'unset' ||
    folderStatus === 'needs-permission' ||
    folderStatus === 'unsupported';
  const folderReady = folderStatus === 'ready';
  const folderLabel =
    folderStatus === 'unset'
      ? '미설정'
      : folderStatus === 'needs-permission'
        ? '권한 필요'
        : folderStatus === 'unsupported'
          ? '미지원'
          : folderReady
            ? folderName || '설정 완료'
            : '확인 중';

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    if (password.trim() || passwordConfirm.trim()) {
      if (password !== passwordConfirm) {
        setError('새 비밀번호와 비밀번호 확인이 일치하지 않습니다.');
        return;
      }
    }
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        name_en: nameEn,
        gender,
        email: email.trim(),
      };
      if (password.trim()) {
        payload.password = password.trim();
      }
      await updateProfile(payload);
      setPassword('');
      setPasswordConfirm('');
      setSuccess('가입 정보가 저장되었습니다.');
    } catch (err) {
      const detail = err.response?.data?.detail;
      setError(
        typeof detail === 'string'
          ? detail
          : Array.isArray(detail)
            ? detail.map((d) => String(d.msg || '').replace(/^Value error, /, '')).join(' ')
            : '설정 저장에 실패했습니다.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 px-4 py-6"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="profile-modal-title"
        data-testid="profile-modal"
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl bg-white shadow-xl border border-slate-200 p-6 space-y-6"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center">
              <Settings className="w-5 h-5" aria-hidden="true" />
            </span>
            <div>
              <h2 id="profile-modal-title" className="text-lg font-bold text-slate-900">
                설정
              </h2>
              <p className="text-sm text-slate-500">
                {user.name} ({user.username}) · 가입 정보 / Model / 폴더 설정
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* 1. Service Settings (Model / Folder) */}
        <section
          aria-labelledby="settings-service-heading"
          className="space-y-2.5"
        >
          <h3
            id="settings-service-heading"
            className="text-xs font-bold uppercase tracking-wide text-slate-500"
          >
            AI Model 및 로컬 폴더 설정
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={onOpenModelSettings}
              data-testid="ai-model-settings-toggle"
              className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-3 text-left transition-colors ${
                apiKeyMissing
                  ? 'border-rose-300 bg-rose-50 text-rose-900 hover:bg-rose-100'
                  : 'border-indigo-200 bg-indigo-50/70 text-indigo-900 hover:bg-indigo-100/80'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                {apiKeyMissing ? (
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" aria-hidden="true" />
                ) : (
                  <Sliders className="w-4 h-4 text-indigo-600 shrink-0" aria-hidden="true" />
                )}
                <div className="min-w-0">
                  <p className="text-sm font-bold">Model 설정</p>
                  <p className="text-[11px] truncate opacity-80">
                    {apiKeyMissing
                      ? 'API Key 오류'
                      : activeSettings
                        ? PROVIDER_LABELS[activeSettings.provider] || activeSettings.provider
                        : '공급자·모델 설정'}
                  </p>
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={onOpenFolderSettings}
              data-testid="data-directory-toggle"
              data-status={folderStatus}
              className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-3 text-left transition-colors ${
                folderWarning
                  ? 'border-rose-300 bg-rose-50 text-rose-900 hover:bg-rose-100'
                  : folderReady
                    ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900 hover:bg-emerald-100/80'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                {folderWarning ? (
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" aria-hidden="true" />
                ) : folderReady ? (
                  <FolderOpen className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
                ) : (
                  <FolderCog className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
                )}
                <div className="min-w-0">
                  <p className="text-sm font-bold">폴더 설정</p>
                  <p className="text-[11px] truncate opacity-80">{folderLabel}</p>
                </div>
              </div>
            </button>
          </div>
        </section>

        <hr className="border-slate-200" />

        {/* 2. Account Sign-up Info Form */}
        <section aria-labelledby="settings-account-heading">
          <h3
            id="settings-account-heading"
            className="text-xs font-bold uppercase tracking-wide text-slate-500 mb-3"
          >
            가입 정보 변경
          </h3>

          {error && (
            <div
              role="alert"
              data-testid="profile-error"
              className="mb-4 rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700"
            >
              {error}
            </div>
          )}

          {success && (
            <div
              role="status"
              data-testid="profile-success"
              className="mb-4 rounded-lg bg-emerald-50 border border-emerald-200 px-4 py-3 text-sm text-emerald-700"
            >
              {success}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="profile-name"
                  className="block text-sm font-medium text-slate-700 mb-1"
                >
                  이름 <span aria-hidden="true" className="text-red-500">*</span>
                </label>
                <input
                  id="profile-name"
                  type="text"
                  required
                  maxLength={100}
                  data-testid="profile-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label
                  htmlFor="profile-email"
                  className="block text-sm font-medium text-slate-700 mb-1"
                >
                  E-mail <span aria-hidden="true" className="text-red-500">*</span>
                </label>
                <input
                  id="profile-email"
                  type="email"
                  required
                  data-testid="profile-email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <EnglishProfileFields
              idPrefix="profile"
              nameEn={nameEn}
              onNameEnChange={setNameEn}
              gender={gender}
              onGenderChange={setGender}
              required
              compact
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="profile-password"
                  className="block text-sm font-medium text-slate-700 mb-1"
                >
                  새 비밀번호 (변경 시)
                </label>
                <div className="relative">
                  <input
                    id="profile-password"
                    type={showPassword ? 'text' : 'password'}
                    minLength={4}
                    autoComplete="new-password"
                    data-testid="profile-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="변경하지 않으려면 비워두기"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 pr-9 text-sm"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? '비밀번호 숨기기' : '비밀번호 표시'}
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute inset-y-0 right-0 px-2.5 flex items-center text-slate-400 hover:text-slate-600"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Eye className="w-4 h-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="profile-password-confirm"
                  className="block text-sm font-medium text-slate-700 mb-1"
                >
                  새 비밀번호 확인
                </label>
                <input
                  id="profile-password-confirm"
                  type={showPassword ? 'text' : 'password'}
                  minLength={4}
                  autoComplete="new-password"
                  data-testid="profile-password-confirm"
                  value={passwordConfirm}
                  onChange={(e) => setPasswordConfirm(e.target.value)}
                  placeholder="한 번 더 입력"
                  className={`w-full rounded-lg border px-3 py-2 text-sm ${
                    passwordsMismatch ? 'border-red-400' : 'border-slate-300'
                  }`}
                />
              </div>
            </div>

            {passwordsMismatch && (
              <p
                data-testid="profile-password-mismatch"
                className="text-xs text-red-600 -mt-2"
              >
                새 비밀번호가 일치하지 않습니다.
              </p>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                닫기
              </button>
              <button
                type="submit"
                disabled={saving || passwordsMismatch}
                data-testid="profile-save-btn"
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                {saving ? '저장 중...' : '가입 정보 저장'}
              </button>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}
