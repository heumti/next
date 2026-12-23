import { useRef, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import NextBrandIcon from '../components/NextBrandIcon';

export default function LoginPage() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const loggedInRef = useRef(false);

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (user) {
    const dest = user.role === 'ADMIN' ? '/admin' : '/';
    return (
      <Navigate
        to={dest}
        replace
        state={loggedInRef.current && user.role !== 'ADMIN' ? { justLoggedIn: true } : undefined}
      />
    );
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      loggedInRef.current = true;
      const loggedInUser = await login(username, password);
      if (loggedInUser?.role === 'ADMIN') {
        navigate('/admin', { replace: true });
      } else {
        navigate('/', { replace: true, state: { justLoggedIn: true } });
      }
    } catch (err) {
      loggedInRef.current = false;
      setError(
        err.response?.data?.detail || '로그인에 실패했습니다. 입력 정보를 확인해주세요.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen flex items-center justify-center bg-slate-50 px-4 py-12">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-sm border border-slate-200 p-8">
        <div className="flex items-center gap-3 mb-6">
          <NextBrandIcon className="w-10 h-10 rounded-xl shadow-xs shrink-0" />
          <div>
            <h1 className="text-xl font-extrabold tracking-wider text-slate-900">NEXT</h1>
            <p className="text-sm text-slate-500">로그인 후 모든 서비스를 이용하세요.</p>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            data-testid="login-error"
            className="mb-5 rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} data-testid="login-form" className="space-y-5">
          <div>
            <label
              htmlFor="login-username"
              className="block text-sm font-medium text-slate-700 mb-1.5"
            >
              사용자 ID
            </label>
            <input
              id="login-username"
              name="username"
              type="text"
              required
              autoComplete="username"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="next"
              data-testid="login-username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3.5 py-2.5 text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
              placeholder="사용자 ID를 입력하세요"
            />
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="block text-sm font-medium text-slate-700 mb-1.5"
            >
              비밀번호
            </label>
            <div className="relative">
              <input
                id="login-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                enterKeyHint="done"
                data-testid="login-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3.5 py-2.5 pr-11 text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                placeholder="비밀번호를 입력하세요"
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

          <button
            type="submit"
            disabled={submitting}
            data-testid="login-submit"
            className="w-full min-h-[44px] rounded-lg bg-indigo-600 text-white font-semibold py-2.5 px-4 hover:bg-indigo-700 disabled:opacity-60 transition-colors"
          >
            {submitting ? '로그인 중...' : '로그인'}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-slate-600">
          계정이 없으신가요?{' '}
          <Link
            to="/register"
            className="font-semibold text-indigo-600 hover:text-indigo-700 underline underline-offset-2"
          >
            회원가입
          </Link>
        </p>
      </div>
    </main>
  );
}
