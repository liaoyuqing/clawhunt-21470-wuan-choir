import { useEffect, useState, type ReactNode } from 'react';
import { BrowserRouter, Link, NavLink, Navigate, Route, Routes, useNavigate, useParams } from 'react-router-dom';
import { AuthProvider, RequireAuth, roleLabel, useAuth } from './auth';
import { apiFetch } from './api';
import LoginPage from './pages/LoginPage';
import MembersPage from './pages/MembersPage';
import SchedulePage from './pages/SchedulePage';
import RosterPage from './pages/RosterPage';
import AuditPage from './pages/AuditPage';
import './styles.css';

function Layout({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [concertId, setConcertId] = useState('c-1');

  useEffect(() => {
    let alive = true;
    apiFetch<{ concerts: Array<{ id: string }> }>('/api/concerts')
      .then((data) => {
        if (alive && data.concerts[0]) setConcertId(data.concerts[0].id);
      })
      .catch(() => {
        // 保留默认音乐会编号，名册页会自行显示错误。
      });
    return () => {
      alive = false;
    };
  }, []);

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          雾岸合唱团<span>排练台</span>
        </div>
        <nav className="nav" aria-label="主导航">
          <NavLink to="/members">团员名单</NavLink>
          <NavLink to="/schedule">排练日程</NavLink>
          <NavLink to={`/concerts/${concertId}/roster`}>重唱名册</NavLink>
          {user?.role === 'conductor' && <NavLink to={`/concerts/${concertId}/audit`}>审计日志</NavLink>}
        </nav>
        <div className="account">
          <span className="account-name">
            {user?.displayName} · {roleLabel(user?.role)}
          </span>
          <button
            type="button"
            className="link-button"
            onClick={() => {
              void logout().then(() => navigate('/login'));
            }}
          >
            退出登录
          </button>
        </div>
      </header>
      <main className="page">{children}</main>
    </div>
  );
}

function ProtectedLayout({ children }: { children: ReactNode }) {
  return (
    <RequireAuth>
      <Layout>{children}</Layout>
    </RequireAuth>
  );
}

function AuditRoute() {
  const { concertId = 'c-1' } = useParams();
  const { user } = useAuth();
  // 路由层守卫：非指挥即使直接输入审计 URL 也会被送回名册页，而不只是隐藏导航。
  if (user && user.role !== 'conductor') {
    return <Navigate to={`/concerts/${concertId}/roster`} replace />;
  }
  return <AuditPage />;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/" element={<Navigate to="/members" replace />} />
          <Route
            path="/members"
            element={
              <ProtectedLayout>
                <MembersPage />
              </ProtectedLayout>
            }
          />
          <Route
            path="/schedule"
            element={
              <ProtectedLayout>
                <SchedulePage />
              </ProtectedLayout>
            }
          />
          <Route
            path="/concerts/:concertId/roster"
            element={
              <ProtectedLayout>
                <RosterPage />
              </ProtectedLayout>
            }
          />
          <Route
            path="/concerts/:concertId/audit"
            element={
              <ProtectedLayout>
                <AuditRoute />
              </ProtectedLayout>
            }
          />
          <Route path="*" element={<Navigate to="/members" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
