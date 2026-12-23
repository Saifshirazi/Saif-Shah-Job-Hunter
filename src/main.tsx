import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter, NavLink, Route, Routes } from 'react-router-dom';
import { StoreProvider, supabase, useStore } from './lib/store';
import Dashboard from './pages/Dashboard';
import Jobs from './pages/Jobs';
import Find from './pages/Find';
import ProfilePage from './pages/ProfilePage';
import Tracker from './pages/Tracker';
import Sources from './pages/Sources';
import Login from './pages/Login';
import Automation from './pages/Automation';
import Apply from './pages/Apply';
import './index.css';

const NAV = [['/', 'Dashboard'], ['/jobs', 'Jobs'], ['/find', 'Find'], ['/saved', 'Saved'], ['/tracker', 'Tracker'], ['/automation', 'Automation'], ['/profile', 'CV'], ['/sources', 'Sources']];

function readTheme() {
  try { const t = localStorage.getItem('theme'); if (t) return t === 'dark'; } catch { /* storage blocked */ }
  return matchMedia('(prefers-color-scheme: dark)').matches;
}

function Shell() {
  const s = useStore();
  const [dark, setDark] = useState(readTheme);
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    try { localStorage.setItem('theme', dark ? 'dark' : 'light'); } catch { /* storage blocked */ }
  }, [dark]);
  const unread = s.notices.filter((n) => n.channel === 'inapp' && !n.read_at).length;
  if (!s.ready) return <p className="p-8 text-center">Loading…</p>;
  if (s.cloud && !s.session) return <Login />;
  return (
    <div className="mx-auto max-w-6xl md:flex">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900 md:h-screen md:w-52 md:shrink-0 md:border-b-0 md:border-r">
        <div className="flex items-center justify-between md:mb-4">
          <span className="font-bold text-indigo-600 dark:text-indigo-400">Saif AI Job Hunter</span>
          <button className="btn" onClick={() => setDark(!dark)} aria-label="Toggle dark mode">{dark ? '☀' : '☾'}</button>
        </div>
        <nav className="mt-2 flex gap-1 overflow-x-auto md:flex-col">
          {NAV.map(([to, label]) => <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium ${isActive ? 'bg-indigo-600 text-white' : 'hover:bg-slate-100 dark:hover:bg-slate-800'}`}>{label}{to === '/automation' && unread > 0 && <span className="ml-1 rounded-full bg-red-600 px-1.5 text-[10px] text-white">{unread}</span>}</NavLink>)}
        </nav>
        {supabase ? <button className="mt-4 hidden text-xs underline md:block" onClick={() => supabase!.auth.signOut()}>Sign out</button>
          : <p className="mt-4 hidden text-xs text-slate-500 md:block">Local mode: data stays in this browser.</p>}
      </header>
      <main className="min-w-0 flex-1 p-4 md:p-8">
        {s.error && <p role="alert" className="mb-4 rounded-lg bg-red-100 p-3 text-sm text-red-800">{s.error} <button className="underline" onClick={s.clearError}>Dismiss</button></p>}
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/jobs" element={<Jobs key="all" />} />
          <Route path="/saved" element={<Jobs key="saved" savedOnly />} />
          <Route path="/find" element={<Find />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/tracker" element={<Tracker />} />
          <Route path="/automation" element={<Automation />} />
          <Route path="/apply/:id" element={<Apply />} />
          <Route path="/sources" element={<Sources />} />
          <Route path="*" element={<Dashboard />} />
        </Routes>
        {supabase && <button className="mt-6 text-xs underline md:hidden" onClick={() => supabase!.auth.signOut()}>Sign out</button>}
      </main>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode><HashRouter><StoreProvider><Shell /></StoreProvider></HashRouter></StrictMode>);
