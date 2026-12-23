import { useMemo } from 'react';
import { useAuth } from '../../context/AuthContext';
import { PlanaProvider } from './store';
import Planner from './pages/Planner';

export default function PlanaApp() {
  const { user } = useAuth();
  const planaUser = useMemo(
    () => ({
      id: user?.id ?? 0,
      name: user?.name || user?.username || '사용자',
      email: user?.email || '',
    }),
    [user]
  );

  return (
    <div
      data-testid="plana-app"
      className="rounded-2xl overflow-hidden border border-slate-200 bg-white shadow-sm"
    >
      <PlanaProvider>
        <Planner user={planaUser} onLogout={() => {}} />
      </PlanaProvider>
    </div>
  );
}
