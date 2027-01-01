import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import {
  Home, NotebookPen, CalendarDays, Target, FolderKanban, CheckSquare, Leaf, Image as ImageIcon, Award, NotebookText,
  BookOpen, Users, Gift, BarChart3, Settings, Search, Zap, Sun, Moon, Menu, X, LogOut, Flag, Timer, Sparkles, Mail, CalendarRange, Download,
} from 'lucide-react';
import { api } from './api';
import { useToast } from './toast';
import { FocusTimerProvider, useFocusTimer } from './focusShared';
import { FocusPage } from './pages/Focus';
import { useAuth } from './auth';
import { getTheme, setTheme } from './theme';
import { HangingPlant } from './woodland';
import { RainAtmosphere, RainCloud } from './rain';
import { ForestAtmosphere, ForestBranch, ForestGrove } from './forest';
import { HearthAtmosphere, HearthPendant, HearthShelf } from './hearth';
import { DynamicAtmosphere, DynamicSidebarCard, useDynamicSync } from './dynamicVisuals';
import { QuickCapture } from './QuickCapture';
import { SearchPalette } from './SearchPalette';
import { AuthPage } from './pages/AuthPage';
import { Dashboard } from './pages/Dashboard';
import { JournalList } from './pages/Journal';
import { NewJournalEntry, JournalEntryEditor } from './pages/JournalEditor';
import { GuidedJournal } from './pages/GuidedJournal';
import { GoalsPage } from './pages/Goals';
import { ProjectsPage, ProjectDetail } from './pages/Projects';
import { TasksPage } from './pages/Tasks';
import { CalendarPage } from './pages/Calendar';
import { HabitsPage } from './pages/Habits';
import { MemoriesPage } from './pages/Memories';
import { AchievementsPage } from './pages/Achievements';
import { NotesPage } from './pages/Notes';
import { BooksPage } from './pages/Books';
import { PeoplePage } from './pages/People';
import { WishlistPage } from './pages/Wishlist';
import { InsightsPage } from './pages/Insights';
import { SettingsPage } from './pages/Settings';
import { AskPage } from './pages/Ask';
import { DailyOverviewPage, DailyPage } from './pages/Daily';
import { LettersPage } from './pages/Letters';
import { ChatGPTImportPage } from './pages/ChatGPTImport';

const NAV: { group: string; items: { to: string; label: string; icon: React.ReactNode; end?: boolean }[] }[] = [
  { group: '', items: [{ to: '/', label: 'Home', icon: <Home size={17} />, end: true }] },
  {
    group: 'Daily',
    items: [
      { to: '/journal', label: 'Journal', icon: <NotebookPen size={17} /> },
      { to: '/habits', label: 'Habits', icon: <Leaf size={17} /> },
      { to: '/calendar', label: 'Calendar', icon: <CalendarDays size={17} /> },
      { to: '/daily', label: 'Daily pages', icon: <CalendarRange size={17} /> },
      { to: '/letters', label: 'Future letters', icon: <Mail size={17} /> },
      { to: '/focus', label: 'Focus & Time', icon: <Timer size={17} /> },
    ],
  },
  {
    group: 'Plans',
    items: [
      { to: '/goals', label: 'Goals & Resolutions', icon: <Target size={17} /> },
      { to: '/projects', label: 'Projects', icon: <FolderKanban size={17} /> },
      { to: '/tasks', label: 'Tasks', icon: <CheckSquare size={17} /> },
    ],
  },
  {
    group: 'Life',
    items: [
      { to: '/memories', label: 'Memories', icon: <ImageIcon size={17} /> },
      { to: '/achievements', label: 'Achievements', icon: <Award size={17} /> },
      { to: '/books', label: 'Reading', icon: <BookOpen size={17} /> },
      { to: '/people', label: 'People', icon: <Users size={17} /> },
      { to: '/wishlist', label: 'Wishlist', icon: <Gift size={17} /> },
    ],
  },
  {
    group: 'Mind',
    items: [
      { to: '/notes', label: 'Notes', icon: <NotebookText size={17} /> },
      { to: '/ask', label: 'Ask your life', icon: <Sparkles size={17} /> },
      { to: '/import-chatgpt', label: 'Import ChatGPT', icon: <Download size={17} /> },
    ],
  },
  {
    group: 'Insights',
    items: [{ to: '/insights', label: 'Statistics', icon: <BarChart3 size={17} /> }],
  },
];

function pageTitle(path: string): string {
  const first = '/' + (path.split('/')[1] ?? '');
  const map: Record<string, string> = {
    '/': 'Home', '/journal': 'Journal', '/goals': 'Goals & Resolutions', '/projects': 'Projects', '/tasks': 'Tasks',
    '/calendar': 'Calendar', '/daily': 'Daily pages', '/letters': 'Future letters', '/ask': 'Ask your life', '/focus': 'Focus & Time', '/habits': 'Habits', '/memories': 'Memories', '/achievements': 'Achievements',
    '/notes': 'Notes', '/books': 'Reading', '/people': 'People', '/wishlist': 'Wishlist', '/insights': 'Insights',
    '/settings': 'Settings', '/import-chatgpt': 'Import from ChatGPT',
  };
  return map[first] ?? 'LittleHome';
}

function Shell() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [captureOpen, setCaptureOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [theme, setThemeState] = useState<'light' | 'dark' | 'system'>(getTheme());
  const { timer, apply } = useFocusTimer();
  const { toast } = useToast();
  const prevPathRef = useRef(location.pathname);

  useEffect(() => {
    setSidebarOpen(false);
    window.scrollTo({ top: 0 });
  }, [location.pathname]);

  // While the mobile drawer is open, keep the page behind it still and let Escape close it.
  useEffect(() => {
    if (!sidebarOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setSidebarOpen(false); };
    document.addEventListener('keydown', onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [sidebarOpen]);

  // Leaving the Focus & Time page applies the user's choice (keep / pause / finish) to a running session.
  useEffect(() => {
    const prev = prevPathRef.current;
    prevPathRef.current = location.pathname;
    const leftFocus = prev.startsWith('/focus') && !location.pathname.startsWith('/focus');
    if (!leftFocus) return;
    if (!timer || timer.status !== 'running') return;
    api<{ timer: any; serverNow: string; action?: string }>('/api/focus/timer/leave', { method: 'POST', body: {} })
      .then((res) => {
        apply(res);
        if (res.action === 'paused') toast('Your focus session was paused.');
        else if (res.action === 'finished') toast('Your focus session was saved.');
        window.dispatchEvent(new Event('lh:refresh'));
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);

  // Closing or reloading the tab while on the Focus page also applies the leave preference (server-side).
  useEffect(() => {
    const onPageHide = () => {
      if (!window.location.pathname.startsWith('/focus')) return;
      try {
        void fetch('/api/focus/timer/leave', {
          method: 'POST', credentials: 'same-origin', keepalive: true,
          headers: { 'Content-Type': 'application/json' }, body: '{}',
        });
      } catch { /* best effort */ }
    };
    window.addEventListener('pagehide', onPageHide);
    return () => window.removeEventListener('pagehide', onPageHide);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
      } else if (e.key === '/' && !typing) {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    const onTheme = (e: Event) => setThemeState((e as CustomEvent).detail);
    window.addEventListener('lh:theme', onTheme);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('lh:theme', onTheme);
    };
  }, []);

  useEffect(() => {
    const check = () => setThemeState(getTheme());
    window.addEventListener('focus', check);
    return () => window.removeEventListener('focus', check);
  }, []);

  const toggleTheme = () => setTheme(theme === 'dark' ? 'light' : 'dark');

  return (
    <div className="app-shell">
      <RainAtmosphere />
      <ForestAtmosphere />
      <HearthAtmosphere />
      <DynamicAtmosphere />
      <aside id="main-sidebar" className={`sidebar ${sidebarOpen ? 'open' : ''}`} aria-label="Main navigation">
        <HangingPlant />
        <RainCloud />
        <ForestBranch />
        <HearthPendant />
        <Link to="/" className="brand" onClick={() => setSidebarOpen(false)}>
          <span className="brand-mark"><Leaf size={19} /></span>
          <span>
            <span className="brand-name">LittleHome</span>
            <span className="brand-sub" style={{ display: 'block' }}>your cozy corner</span>
          </span>
        </Link>
        <nav className="sidebar-nav" aria-label="Sections">
          {NAV.map((sec) => (
            <div className="nav-group" key={sec.group || 'home'}>
              {sec.group && <div className="nav-group-label">{sec.group}</div>}
              {sec.items.map((item) => (
                <NavLink key={item.to} to={item.to} end={item.end} onClick={() => setSidebarOpen(false)} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
                  {item.icon} {item.label}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <ForestGrove />
        <HearthShelf />
        <DynamicSidebarCard />
        <div className="sidebar-footer">
          <NavLink to="/settings" onClick={() => setSidebarOpen(false)} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}><Settings size={17} /> Settings</NavLink>
          <button type="button" className="nav-link nav-button" onClick={toggleTheme}>
            {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />} {theme === 'dark' ? 'Light theme' : 'Dark theme'}
          </button>
          <button type="button" className="nav-link nav-button" onClick={() => void logout()} title={user?.username}>
            <LogOut size={17} /> Sign out
          </button>
        </div>
      </aside>
      <div className={`sidebar-backdrop ${sidebarOpen ? 'show' : ''}`} aria-hidden="true" onClick={() => setSidebarOpen(false)} />

      <div className="main" data-section={location.pathname.split('/')[1] || 'home'}>
        <header className="topbar">
          <button type="button" className="icon-btn mobile-menu-btn" aria-label={sidebarOpen ? 'Close navigation' : 'Open navigation'} aria-expanded={sidebarOpen} aria-controls="main-sidebar" onClick={() => setSidebarOpen((s) => !s)}>
            {sidebarOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
          <span className="topbar-title">{pageTitle(location.pathname)}</span>
          <button type="button" className="topbar-search" onClick={() => setSearchOpen(true)} aria-label="Search LittleHome">
            <Search size={15} />
            <span>Search…</span>
            <kbd>⌘K</kbd>
          </button>
          <button type="button" className="btn" onClick={() => setCaptureOpen(true)} aria-label="Quick capture">
            <Zap size={15} /> <span className="hide-mobile">Capture</span>
          </button>
        </header>
        <main>
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/journal" element={<JournalList />} />
            <Route path="/journal/new" element={<NewJournalEntry />} />
            <Route path="/journal/guided" element={<GuidedJournal />} />
            <Route path="/journal/:id" element={<JournalEntryEditor />} />
            <Route path="/goals" element={<GoalsPage />} />
            <Route path="/projects" element={<ProjectsPage />} />
            <Route path="/projects/:id" element={<ProjectDetail />} />
            <Route path="/tasks" element={<TasksPage />} />
            <Route path="/calendar" element={<CalendarPage />} />
            <Route path="/daily" element={<DailyOverviewPage />} />
            <Route path="/daily/:date" element={<DailyPage />} />
            <Route path="/letters" element={<LettersPage />} />
            <Route path="/ask" element={<AskPage />} />
            <Route path="/focus" element={<FocusPage />} />
            <Route path="/habits" element={<HabitsPage />} />
            <Route path="/memories" element={<MemoriesPage />} />
            <Route path="/achievements" element={<AchievementsPage />} />
            <Route path="/notes" element={<NotesPage />} />
            <Route path="/notes/new" element={<NotesPage />} />
            <Route path="/notes/:id" element={<NotesPage />} />
            <Route path="/books" element={<BooksPage />} />
            <Route path="/people" element={<PeoplePage />} />
            <Route path="/wishlist" element={<WishlistPage />} />
            <Route path="/insights" element={<InsightsPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/import-chatgpt" element={<ChatGPTImportPage />} />
            <Route path="*" element={
              <div className="page center" style={{ paddingTop: 80 }}>
                <Flag size={28} style={{ color: 'var(--moss)' }} />
                <h1 className="mt-2">A quiet clearing</h1>
                <p className="muted mt-1 mb-3">This page does not exist. Let’s head back home.</p>
                <button type="button" className="btn" onClick={() => navigate('/')}>Go home</button>
              </div>
            } />
          </Routes>
        </main>
      </div>

      <QuickCapture open={captureOpen} onClose={() => setCaptureOpen(false)} />
      <SearchPalette open={searchOpen} onClose={() => setSearchOpen(false)} />
    </div>
  );
}

const SIGN_IN_PATHS = ['/password', '/login'];

export function App() {
  const { loading, authenticated } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const signInPath = SIGN_IN_PATHS.includes(location.pathname.replace(/\/+$/, ''));
  useDynamicSync(authenticated);

  // /password and /login are sign-in URLs: show the sign-in form when signed
  // out, and go straight to the home page once signed in.
  useEffect(() => {
    if (authenticated && signInPath) navigate('/', { replace: true });
  }, [authenticated, signInPath, navigate]);

  if (loading) {
    return <div className="auth-page"><div className="loading"><span className="spinner" /> Opening LittleHome…</div></div>;
  }
  if (!authenticated) return <AuthPage />;
  return (
    <FocusTimerProvider>
      <Shell />
    </FocusTimerProvider>
  );
}
