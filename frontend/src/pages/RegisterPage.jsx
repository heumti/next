import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, UserPlus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import EnglishProfileFields from '../components/EnglishProfileFields';

export default function RegisterPage() {
  const { user, register } = useAuth();
  const navigate = useNavigate();

  const [username, setUsername] = useState('');
  const [name, setName] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [gender, setGender] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showPasswordConfirm, setShowPasswordConfirm] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (user) {
    return <Navigate to={user.role === 'ADMIN' ? '/admin' : '/'} replace />;
  }

  const passwordsMismatch =
    passwordConfirm.length > 0 && password !== passwordConfirm;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (password !== passwordConfirm) {
      setError('비밀번호와 비밀번호 확인이 일치하지 않습니다.');
      return;
    }
    setSubmitting(true);
    try {
      await register({ username, name, nameEn, gender, email, password });
      navigate('/login', { replace: true });
    } catch (err) {
      setError(
        err.response?.data?.detail || '회원가입에 실패했습니다. 입력 내용을 확인해주세요.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen flex items-center justify-center bg-slate-50 px-4 py-12">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-sm border border-slate-200 p-8">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center">
            <UserPlus className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">회원가입</h1>
            <p className="text-sm text-slate-500">
              사용자 ID, 이름, 영어 이름, 성별, E-mail로 계정을 생성합니다.
            </p>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            data-testid="register-error"
            className="mb-5 rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="register-username"
              className="block text-sm font-medium text-slate-700 mb-1"
            >
              사용자 ID <span aria-hidden="true" className="text-red-500">*</span>
            </label>
            <input
              id="register-username"
              name="username"
              type="text"
              required
              minLength={2}
              maxLength={64}
              autoComplete="username"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="next"
              data-testid="register-username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3.5 py-2.5 text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              placeholder="영문/숫자 2자 이상"
            />
          </div>

          <div>
            <label
              htmlFor="register-name"
              className="block text-sm font-medium text-slate-700 mb-1"
            >
              이름 <span aria-hidden="true" className="text-red-500">*</span>
            </label>
            <input
              id="register-name"
              name="name"
              type="text"
              required
              maxLength={100}
              autoComplete="name"
              enterKeyHint="next"
              data-testid="register-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3.5 py-2.5 text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              placeholder="홍길동"
            />
          </div>

          <EnglishProfileFields
            idPrefix="register"
            nameEn={nameEn}
            onNameEnChange={setNameEn}
            gender={gender}
            onGenderChange={setGender}
            required
          />

          <div>
            <label
              htmlFor="register-email"
              className="block text-sm font-medium text-slate-700 mb-1"
            >
              E-mail <span aria-hidden="true" className="text-red-500">*</span>
            </label>
            <span id="register-email-hint" className="block text-xs text-slate-500 mb-1">
              형식: you@example.com (동일 이메일 중복 가입 불가)
            </span>
            <input
              id="register-email"
              name="email"
              type="email"
              required
              autoComplete="email"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="next"
              aria-describedby="register-email-hint"
              data-testid="register-email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3.5 py-2.5 text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              placeholder="hong@example.com"
            />
          </div>

          <div>
            <label
              htmlFor="register-password"
              className="block text-sm font-medium text-slate-700 mb-1"
            >
              비밀번호 <span aria-hidden="true" className="text-red-500">*</span>
            </label>
            <span id="register-pw-hint" className="block text-xs text-slate-500 mb-1">
              4자 이상 입력하세요.
            </span>
            <div className="relative">
              <input
                id="register-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                required
                minLength={4}
                autoComplete="new-password"
                enterKeyHint="next"
                aria-describedby="register-pw-hint"
                data-testid="register-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3.5 py-2.5 pr-11 text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                placeholder="비밀번호 입력"
              />
              <button
                type="button"
                aria-pressed={showPassword}
                aria-label={showPassword ? '비밀번호 숨기기' : '비밀번호 표시'}
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute inset-y-0 right-0 px-3 flex items-center text-slate-500 hover:text-slate-700"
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
              htmlFor="register-password-confirm"
              className="block text-sm font-medium text-slate-700 mb-1"
            >
              비밀번호 확인 <span aria-hidden="true" className="text-red-500">*</span>
            </label>
            <div className="relative">
              <input
                id="register-password-confirm"
                name="passwordConfirm"
                type={showPasswordConfirm ? 'text' : 'password'}
                required
                minLength={4}
                autoComplete="new-password"
                enterKeyHint="done"
                data-testid="register-password-confirm"
                value={passwordConfirm}
                onChange={(e) => setPasswordConfirm(e.target.value)}
                className={`w-full min-h-[44px] rounded-lg border px-3.5 py-2.5 pr-11 text-slate-900 focus:outline-none focus:ring-2 ${
                  passwordsMismatch
                    ? 'border-red-400 focus:ring-red-400'
                    : 'border-slate-300 focus:ring-indigo-500'
                }`}
                placeholder="비밀번호를 한 번 더 입력"
              />
              <button
                type="button"
                aria-pressed={showPasswordConfirm}
                aria-label={showPasswordConfirm ? '비밀번호 확인 숨기기' : '비밀번호 확인 표시'}
                onClick={() => setShowPasswordConfirm((prev) => !prev)}
                className="absolute inset-y-0 right-0 px-3 flex items-center text-slate-500 hover:text-slate-700"
              >
                {showPasswordConfirm ? (
                  <EyeOff className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Eye className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
            </div>
            {passwordsMismatch && (
              <p
                data-testid="register-password-mismatch"
                className="mt-1 text-xs text-red-600"
              >
                비밀번호가 일치하지 않습니다.
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={submitting || passwordsMismatch}
            data-testid="register-submit"
            className="w-full min-h-[44px] rounded-lg bg-emerald-600 text-white font-semibold py-2.5 px-4 hover:bg-emerald-700 disabled:opacity-60 transition-colors"
          >
            {submitting ? '가입 처리 중...' : '회원가입 완료'}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-slate-600">
          이미 계정이 있으신가요?{' '}
          <Link
            to="/login"
            className="font-semibold text-indigo-600 hover:text-indigo-700 underline underline-offset-2"
          >
            로그인
          </Link>
        </p>
      </div>
    </main>
  );
}
