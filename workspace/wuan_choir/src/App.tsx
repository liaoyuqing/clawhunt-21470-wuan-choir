import type { ReactNode } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { AuthProvider, RequireAuth, roleLabel, useAuth } from './auth';
import LoginPage from './pages/LoginPage';
import MembersPage from './pages/MembersPage';
import SchedulePage from './pages/SchedulePage';
import './styles.css';

function Layout({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          雾岸合唱团<span>排练台</span>
        </div>
        <nav className="nav" aria-label="主导航">
          <Link to="/members">团员名单</Link>
          <Link to="/schedule">排练日程</Link>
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
          <Route path="*" element={<Navigate to="/members" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
