import { useEffect, useState } from 'react';
import { UserCog, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import EnglishProfileFields from './EnglishProfileFields';

/** 내 정보: 영어 이름과 성별 (가입 전에 만든 계정도 여기서 등록). */
export default function ProfileModal({ isOpen, onClose }) {
  const { user, updateProfile } = useAuth();
  const [nameEn, setNameEn] = useState('');
  const [gender, setGender] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setNameEn(user?.name_en || '');
      setGender(user?.gender || '');
      setError('');
    }
  }, [isOpen, user]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen || !user) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      await updateProfile({ name_en: nameEn, gender });
      onClose();
    } catch (err) {
      const detail = err.response?.data?.detail;
      setError(
        typeof detail === 'string'
          ? detail
          : Array.isArray(detail)
            ? detail.map((d) => String(d.msg || '').replace(/^Value error, /, '')).join(' ')
            : '내 정보 저장에 실패했습니다.'
      );
    } finally {
      setSaving(false);
    }
  };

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
        aria-labelledby="profile-modal-title"
        data-testid="profile-modal"
        className="w-full max-w-md rounded-2xl bg-white shadow-xl border border-slate-200 p-6"
      >
        <div className="flex items-start justify-between gap-3 mb-5">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center">
              <UserCog className="w-5 h-5" aria-hidden="true" />
            </span>
            <div>
              <h2 id="profile-modal-title" className="text-lg font-bold text-slate-900">
                내 정보
              </h2>
              <p className="text-sm text-slate-500">
                {user.name} ({user.username})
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

        {error && (
          <div
            role="alert"
            data-testid="profile-error"
            className="mb-4 rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <EnglishProfileFields
            idPrefix="profile"
            nameEn={nameEn}
            onNameEnChange={setNameEn}
            gender={gender}
            onGenderChange={setGender}
            required
          />
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              취소
            </button>
            <button
              type="submit"
              disabled={saving}
              data-testid="profile-save-btn"
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              {saving ? '저장 중...' : '저장'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
