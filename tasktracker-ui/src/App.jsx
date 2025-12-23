import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api';
import LoginForm from './components/LoginForm.jsx';
import SignupForm from './components/SignupForm.jsx';
import TaskForm from './components/TaskForm.jsx';
import TaskList from './components/TaskList.jsx';

const AUTH_TOKEN_KEY = 'tasktracker_token';
const LOCAL_USER_CACHE_KEY = 'tasktracker_user_tasks_cache';
const GUEST_TASKS_KEY = 'tasktracker_guest_tasks';
const ORDER_KEY_BASE = 'tasktracker_order';
const THEME_KEY = 'tasktracker_theme';
const BRAND_NAME = 'Everyday';
const STREAK_KEY = 'tasktracker_streak_days';
const NOTIFY_ENABLED_KEY = 'tasktracker_notify_enabled';
const NOTIFIED_MAP_KEY = 'tasktracker_notified_map';
const DUE_SOON_HOURS = 24;

export default function App() {
  const [token, setToken] = useState(localStorage.getItem(AUTH_TOKEN_KEY) || '');
  const [user, setUser] = useState(null);
  const [tasks, setTasks] = useState([]);
  const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [backendHealthy, setBackendHealthy] = useState(true);
  const [guestTasks, setGuestTasks] = useState(() => loadGuestTasks()); // load from localStorage
  const [order, setOrder] = useState(() => loadOrder(!!localStorage.getItem(AUTH_TOKEN_KEY)));
  const [authLoading, setAuthLoading] = useState(false);
  const [taskLoading, setTaskLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [view, setView] = useState('all'); // all | today | week
  const [priorityFilter, setPriorityFilter] = useState('all'); // all | high | medium | low
  const [statusFilter, setStatusFilter] = useState('all'); // all | open | done
  const [sortBy, setSortBy] = useState('priority'); // priority | due | newest | manual
  const [showSyncPrompt, setShowSyncPrompt] = useState(false);
  const [editingTask, setEditingTask] = useState(null);
  const [theme, setTheme] = useState(() => localStorage.getItem(THEME_KEY) || 'light');
  const [showAuthPanel, setShowAuthPanel] = useState(false);
  const [now, setNow] = useState(new Date());
  const [streakDates, setStreakDates] = useState(() => loadStreakDates());
  const [notificationsEnabled, setNotificationsEnabled] = useState(() => loadNotifyEnabled());
  const [notificationPermission, setNotificationPermission] = useState(() => (typeof Notification !== 'undefined' ? Notification.permission : 'default'));
  const refreshTimer = useRef(null);
  const audioCtxRef = useRef(null);
  const notificationTimer = useRef(null);

  const persistOrder = (next) => {
    const key = getOrderKey(!!token);
    setOrder(next);
    localStorage.setItem(key, JSON.stringify(next));
  };

  const pruneOrder = (id) => {
    const next = order.filter((x) => String(x) !== String(id));
    if (next.length !== order.length) persistOrder(next);
  };

  useEffect(() => {
    setOrder(loadOrder(!!token));
  }, [token]);

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', theme);
    localStorage.setItem(THEME_KEY, theme);
  }, [theme]);

  useEffect(() => {
    saveStreakDates(streakDates);
  }, [streakDates]);

  useEffect(() => {
    if (token) saveCachedUserTasks(tasks);
  }, [token, tasks]);

  useEffect(() => {
    if (!token) saveGuestTasks(guestTasks);
  }, [token, guestTasks]);

  useEffect(() => {
    document.title = `${BRAND_NAME} Tasks`;
  }, []);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(''), 4000);
    return () => clearTimeout(t);
  }, [notice]);

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!token) return;
    if (!isOnline || !backendHealthy) return;
    if (refreshTimer.current) clearTimeout(refreshTimer.current);
    refreshTimer.current = setTimeout(() => refreshUserAndTasks(search), 220);
    return () => {
      if (refreshTimer.current) {
        clearTimeout(refreshTimer.current);
        refreshTimer.current = null;
      }
    };
  }, [token, search, isOnline, backendHealthy]);

  useEffect(() => {
    const updateStatus = () => setIsOnline(typeof navigator !== 'undefined' ? navigator.onLine : true);
    window.addEventListener('online', updateStatus);
    window.addEventListener('offline', updateStatus);
    return () => {
      window.removeEventListener('online', updateStatus);
      window.removeEventListener('offline', updateStatus);
    };
  }, []);

  useEffect(() => {
    if (!token) return;
    if (!isOnline) {
      const cached = loadCachedUserTasks();
      if (cached.length) setTasks(cached);
    }
    if (isOnline && backendHealthy) {
      refreshUserAndTasks(search);
    }
  }, [token, isOnline]);

  const baseTasks = token ? tasks : guestTasks;
  const currentOrder = order;

  useEffect(() => {
    if (!notificationsEnabled) return;
    if (typeof Notification === 'undefined') return;
    if (Notification.permission !== 'granted') return;

    const tick = () => {
      try {
        notifyUpcomingTasks(baseTasks, now);
      } catch (e) {
        // swallow notification errors to avoid breaking the UI
      }
    };

    tick();
    notificationTimer.current = setInterval(tick, 60000);
    return () => {
      if (notificationTimer.current) clearInterval(notificationTimer.current);
    };
  }, [notificationsEnabled, baseTasks, now]);

  const filteredTasks = useMemo(() => {
    const today = new Date();
    const startOfDay = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const endOfWeek = new Date(startOfDay);
    endOfWeek.setDate(startOfDay.getDate() + 7);

    const matchView = (task) => {
      if (view === 'all') return true;
      if (!task.dueDate) return false;
      const d = new Date(task.dueDate);
      if (Number.isNaN(d)) return false;
      if (view === 'today') return d >= startOfDay && d < new Date(startOfDay.getTime() + 86400000);
      if (view === 'week') return d >= startOfDay && d <= endOfWeek;
      return true;
    };

    const matchPriority = (task) => priorityFilter === 'all' || task.priority === priorityFilter;
    const matchStatus = (task) => {
      if (statusFilter === 'all') return true;
      const isDone = Boolean(task.isCompleted);
      return statusFilter === 'done' ? isDone : !isDone;
    };

    const matchSearch = (task) => {
      if (!search) return true;
      return task.title.toLowerCase().includes(search.toLowerCase()) || (task.notes || '').toLowerCase().includes(search.toLowerCase());
    };

    const priorityRank = { high: 1, medium: 2, low: 3 };
    const manualOrder = currentOrder.length ? currentOrder : baseTasks.map((t) => String(t.id));

    const list = baseTasks
      .filter(matchSearch)
      .filter(matchView)
      .filter(matchPriority)
      .filter(matchStatus)
      .slice()
      .sort((a, b) => {
        if (sortBy === 'manual') {
          const idx = (id) => {
            const pos = manualOrder.indexOf(String(id));
            return pos === -1 ? Number.MAX_SAFE_INTEGER : pos;
          };
          return idx(a.id) - idx(b.id);
        }
        if (sortBy === 'priority') {
          return (priorityRank[a.priority] || 4) - (priorityRank[b.priority] || 4);
        }
        if (sortBy === 'due') {
          const da = a.dueDate ? new Date(a.dueDate).getTime() : Number.MAX_SAFE_INTEGER;
          const db = b.dueDate ? new Date(b.dueDate).getTime() : Number.MAX_SAFE_INTEGER;
          return da - db;
        }
        // newest
        const ca = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const cb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        return cb - ca;
      });

    return list;
  }, [baseTasks, search, view, priorityFilter, statusFilter, sortBy, currentOrder]);

  const greeting = useMemo(() => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 18) return 'Good afternoon';
    return 'Good evening';
  }, []);

  const displayName = useMemo(() => {
    const email = user?.email || '';
    if (!email) return 'there';
    const name = email.split('@')[0];
    return name.charAt(0).toUpperCase() + name.slice(1);
  }, [user]);

  const stats = useMemo(() => {
    const open = baseTasks.filter((t) => !t.isCompleted).length;
    const done = baseTasks.length - open;
    const high = baseTasks.filter((t) => t.priority === 'high').length;
    return { open, done, high };
  }, [baseTasks]);

  const streakCurrent = useMemo(() => computeStreakDays(streakDates), [streakDates]);
  const streakProgress = useMemo(() => Math.min(100, Math.round((streakCurrent / 7) * 100)), [streakCurrent]);

  const horizonMarkers = useMemo(() => {
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const end = new Date(start);
    end.setDate(start.getDate() + 7);
    const spanMs = end.getTime() - start.getTime() || 1;

    return baseTasks
      .filter((t) => t.dueDate)
      .slice(0, 18)
      .map((t) => {
        const due = new Date(t.dueDate);
        const raw = (due.getTime() - start.getTime()) / spanMs;
        const pos = Number.isFinite(raw) ? Math.max(0, Math.min(100, raw * 100)) : 0;
        return {
          id: t.id,
          pos,
          overdue: due < start,
          done: Boolean(t.isCompleted),
          priority: t.priority || 'low'
        };
      });
  }, [baseTasks]);

  const completionPercent = useMemo(() => {
    const total = baseTasks.length;
    if (!total) return 0;
    return Math.min(100, Math.round((stats.done / total) * 100));
  }, [stats, baseTasks.length]);

  const dueSoon = useMemo(() => {
    const nowTs = now.getTime();
    const cutoff = nowTs + DUE_SOON_HOURS * 3600000;
    return baseTasks
      .filter((t) => !t.isCompleted && t.dueDate)
      .map((t) => ({
        id: t.id,
        title: t.title,
        priority: t.priority || 'medium',
        due: new Date(t.dueDate)
      }))
      .filter((t) => Number.isFinite(t.due.getTime()))
      .filter((t) => t.due.getTime() >= nowTs - 3600000 && t.due.getTime() <= cutoff)
      .sort((a, b) => a.due.getTime() - b.due.getTime())
      .slice(0, 5)
      .map((t) => ({ ...t, label: formatDueRelative(t.due, now) }));
  }, [baseTasks, now]);

  const initials = useMemo(() => {
    if (!displayName) return 'U';
    return displayName.slice(0, 1).toUpperCase();
  }, [displayName]);

  const handleAuthSuccess = (newToken) => {
    localStorage.setItem(AUTH_TOKEN_KEY, newToken);
    setToken(newToken);
    if (guestTasks.length > 0) setShowSyncPrompt(true);
    setShowAuthPanel(false);
    setNotice('');
  };

  const refreshUserAndTasks = async (searchTerm = '') => {
    if (!token) return;
    if (!isOnline) {
      const cached = loadCachedUserTasks();
      if (cached.length) setTasks(cached);
      setBackendHealthy(false);
      setError('Offline: showing last synced tasks. Changes will not sync until you are back online.');
      return;
    }
    try {
      setError('');
      const [profile, list] = await Promise.all([
        api.me(token),
        api.getTasks(token, searchTerm || undefined)
      ]);
      setUser(profile);
      setTasks(list || []);
      saveCachedUserTasks(list || []);
      setBackendHealthy(true);
    } catch (err) {
      if (err.status === 401) {
        logout();
        return;
      }
      const offlineMsg = err.isOffline || err.message?.includes('Failed to fetch');
      setBackendHealthy(false);
      setError(offlineMsg ? 'Server unreachable or offline. Showing cached tasks if available.' : err.message);
      const cached = loadCachedUserTasks();
      if (cached.length) setTasks(cached);
    }
  };

  const handleSignup = async (payload) => {
    try {
      setAuthLoading(true);
      await api.signup(payload);
      setNotice('Account created. Please log in to start syncing your tasks.');
      setShowAuthPanel(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogin = async (payload) => {
    try {
      setAuthLoading(true);
      const res = await api.login(payload);
      setNotice('');
      handleAuthSuccess(res.token);
    } catch (err) {
      setError(err.message);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleCreateTask = async (payload) => {
    try {
      setTaskLoading(true);
      if (token) {
        if (!isOnline || !backendHealthy) {
          setError('Offline — cannot save to server. Reconnect to sync.');
          return;
        }
        // Normalize optional fields so API doesn't receive empty strings for nullable DateTime.
        const normalized = {
          ...payload,
          dueDate: payload.dueDate ? payload.dueDate : null
        };
        await api.createTask(token, normalized);
        await refreshUserAndTasks(search);
        playFeedback(audioCtxRef, 'save');
      } else {
        const newTask = {
          id: Date.now().toString() + Math.random().toString(16).slice(2),
          title: payload.title,
          category: payload.category,
          priority: payload.priority,
          dueDate: payload.dueDate,
          notes: payload.notes,
          recurrencePattern: payload.recurrencePattern,
          isCompleted: false,
          createdAt: new Date().toISOString()
        };
        const updated = [newTask, ...guestTasks];
        setGuestTasks(updated);
        persistOrder([String(newTask.id), ...order]);
        playFeedback(audioCtxRef, 'save');
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setTaskLoading(false);
    }
  };

  const handleToggleTask = async (id) => {
    const wasCompleted = (token ? tasks : guestTasks).find((t) => t.id === id)?.isCompleted;
    try {
      if (token) {
        if (!isOnline || !backendHealthy) {
          setError('Offline — changes not saved. Reconnect to update tasks.');
          return;
        }

        const previous = tasks;
        // Optimistic toggle for snappier UX while waiting for the server.
        setTasks((prev) =>
          prev.map((t) => (t.id === id ? { ...t, isCompleted: !t.isCompleted, completedAt: t.isCompleted ? null : new Date().toISOString() } : t))
        );

        try {
          await api.toggleTask(token, id);
          if (!wasCompleted) markStreakForToday(setStreakDates);
          await refreshUserAndTasks(search);
        } catch (err) {
          // Roll back if the server call fails.
          setTasks(previous);
          throw err;
        }
      } else {
        const updated = guestTasks.map((t) =>
          t.id === id ? { ...t, isCompleted: !t.isCompleted, completedAt: t.isCompleted ? null : new Date().toISOString() } : t
        );
        setGuestTasks(updated);
        if (!wasCompleted) markStreakForToday(setStreakDates);
      }
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDeleteTask = async (id) => {
    try {
      if (token) {
        if (!isOnline || !backendHealthy) {
          setError('Offline — cannot delete while disconnected.');
          return;
        }
        const previous = tasks;
        setTasks((prev) => prev.filter((t) => t.id !== id));
        try {
          await api.deleteTask(token, id);
        } catch (err) {
          // Restore list on failure.
          setTasks(previous);
          throw err;
        }
      } else {
        const updated = guestTasks.filter((t) => t.id !== id);
        setGuestTasks(updated);
      }
      pruneOrder(id);
      playFeedback(audioCtxRef, 'delete');
    } catch (err) {
      setError(err.message);
    }
  };

  const handleUpdateTask = async (payload) => {
    if (!editingTask) return;
    try {
      setTaskLoading(true);
      if (token) {
        if (!isOnline || !backendHealthy) {
          setError('Offline — cannot save edits while disconnected.');
          return;
        }
        const normalized = {
          ...payload,
          dueDate: payload.dueDate ? payload.dueDate : null
        };
        await api.editTask(token, editingTask.id, normalized);
        await refreshUserAndTasks(search);
      } else {
        const updated = guestTasks.map((t) =>
          t.id === editingTask.id ? { ...t, ...payload } : t
        );
        setGuestTasks(updated);
      }
      playFeedback(audioCtxRef, 'save');
      setEditingTask(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setTaskLoading(false);
    }
  };

  const handleReorder = (sourceId, targetId) => {
    if (sortBy !== 'manual') return;
    const fallback = baseTasks.map((t) => String(t.id));
    const existing = order.length ? [...order] : fallback;
    const fromIndex = existing.indexOf(String(sourceId));
    const toIndex = existing.indexOf(String(targetId));
    if (fromIndex === -1 || toIndex === -1) return;
    const next = [...existing];
    const [moved] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, moved);
    persistOrder(next);
  };

  const logout = () => {
    localStorage.removeItem(AUTH_TOKEN_KEY);
    if (refreshTimer.current) {
      clearTimeout(refreshTimer.current);
      refreshTimer.current = null;
    }
    setToken('');
    setUser(null);
    setTasks([]);
    setEditingTask(null);
    setShowSyncPrompt(false);
    setSearch('');
    setView('all');
    setPriorityFilter('all');
    setStatusFilter('all');
    setSortBy('priority');
    setOrder(loadOrder(false));
    setError('');
    setBackendHealthy(true);
  };

  const handleSyncGuestTasks = async () => {
    try {
      if (!guestTasks.length) {
        setShowSyncPrompt(false);
        return;
      }
      if (!isOnline || !backendHealthy) {
        setError('Offline — cannot sync guest tasks until connection is back.');
        setShowSyncPrompt(false);
        return;
      }
      const payload = guestTasks.map((t) => ({
        title: t.title,
        category: t.category || null,
        priority: t.priority || null,
        dueDate: t.dueDate || null,
        notes: t.notes || null,
        recurrencePattern: t.recurrencePattern || 'none'
      }));
      await api.syncTasks(token, payload);
      setGuestTasks([]);
      clearGuestTasks();
      await refreshUserAndTasks();
    } catch (err) {
      setError(err.message);
    } finally {
      setShowSyncPrompt(false);
    }
  };

  const discardGuestTasks = () => {
    setGuestTasks([]);
    clearGuestTasks();
    setShowSyncPrompt(false);
  };

  const dismissSyncPrompt = () => setShowSyncPrompt(false);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  const handleNotificationToggle = async () => {
    if (typeof Notification === 'undefined') {
      setError('Notifications are not supported in this browser.');
      return;
    }
    if (notificationPermission === 'denied') {
      setError('Notifications are blocked in your browser settings. Enable them to proceed.');
      return;
    }
    if (Notification.permission !== 'granted') {
      try {
        const res = await Notification.requestPermission();
        setNotificationPermission(res);
        if (res !== 'granted') {
          setError('Notifications stay off because permission was not granted.');
          setNotificationsEnabled(false);
          saveNotifyEnabled(false);
          return;
        }
      } catch (e) {
        setError('Unable to request notification permission.');
        return;
      }
    }
    setError('');
    setNotice('');
    setNotificationsEnabled((prev) => {
      const next = !prev;
      saveNotifyEnabled(next);
      setNotice(next ? 'Notifications enabled for upcoming tasks.' : 'Notifications turned off.');
      return next;
    });
  };

  const renderAuth = () => (
    <div className="auth-grid">
      <SignupForm onSubmit={handleSignup} loading={authLoading} />
      <div>
        <LoginForm onSubmit={handleLogin} loading={authLoading} />
      </div>
    </div>
  );

  const renderApp = () => (
    <div className="layout">
      <div className="panel topbar-panel">
        <div className="topbar">
          <div className="top-actions left">
            <div className="search-wrap">
              <label className="eyebrow" htmlFor="task-search">Quick find</label>
              <input
                id="task-search"
                className="search"
                placeholder="Search by title or notes"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <div className="mini-actions">
              <span className="pill ghost">Showing {filteredTasks.length}</span>
              <button className="ghost" onClick={() => refreshUserAndTasks(search)}>Refresh now</button>
            </div>
          </div>
        </div>
      </div>

      <div className="hero-grid">
        <div className="panel">
          <header className="panel-header">
            <p className="eyebrow">Today</p>
            <h2 className="greeting">Today's focus</h2>
            <p className="lede">Keep the board calm and sharp with clear priorities and quick actions.</p>
          </header>
          <div className="stat-row">
            <div className="stat">
              <span className="stat-label">Open now</span>
              <span className="stat-value">{stats.open}</span>
            </div>
            <div className="stat">
              <span className="stat-label">Completed</span>
              <span className="stat-value">{stats.done}</span>
            </div>
            <div className="stat">
              <span className="stat-label">High priority</span>
              <span className="stat-value">{stats.high}</span>
            </div>
          </div>
        </div>

        <TaskForm onSubmit={handleCreateTask} loading={taskLoading} />
      </div>

      {editingTask && (
        <TaskForm
          mode="edit"
          initialTask={editingTask}
          onSubmit={handleUpdateTask}
          onCancel={() => setEditingTask(null)}
          loading={taskLoading}
        />
      )}

      {showSyncPrompt && (
        <div className="panel sync-panel">
          <header className="panel-header">
            <div className="board-title">
              <h3>Sync your guest tasks?</h3>
              <p>We found {guestTasks.length} task(s) saved locally. Bring them into your account?</p>
            </div>
          </header>
          <div className="toolbar-row">
            <button className="primary" onClick={handleSyncGuestTasks}>Sync now</button>
            <button className="ghost danger" onClick={discardGuestTasks}>Discard local tasks</button>
          </div>
        </div>
      )}

      <div className="panel">
        <header className="panel-header">
          <div className="board-title">
            <h3>Weekly board</h3>
            <p>Skim, sort, and clear tasks quickly. Tap complete to flip state.</p>
          </div>
          <div className="pills">
            <span className="pill ghost">Visible: {filteredTasks.length}</span>
          </div>
        </header>

        <div className="toolbar">
          <div className="segmented" role="group" aria-label="Views">
            <button className={view === 'all' ? 'on' : ''} onClick={() => setView('all')}>All</button>
            <button className={view === 'today' ? 'on' : ''} onClick={() => setView('today')}>Today</button>
            <button className={view === 'week' ? 'on' : ''} onClick={() => setView('week')}>This week</button>
          </div>
          <div className="toolbar-row">
            <label className="chip-select">
              <span>Priority</span>
              <select value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)}>
                <option value="all">All</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </label>
            <label className="chip-select">
              <span>Status</span>
              <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                <option value="all">All</option>
                <option value="open">Open</option>
                <option value="done">Done</option>
              </select>
            </label>
            <label className="chip-select">
              <span>Sort</span>
              <select value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
                <option value="priority">Priority</option>
                <option value="due">Due date</option>
                <option value="newest">Newest</option>
                <option value="manual">Manual (drag)</option>
              </select>
            </label>
          </div>
        </div>

        <TaskList
          tasks={filteredTasks}
          onToggle={handleToggleTask}
          onDelete={handleDeleteTask}
          onEdit={setEditingTask}
          onReorder={handleReorder}
          enableDrag={sortBy === 'manual'}
        />
      </div>
    </div>
  );

  return (
    <main className="page">
      <div className="backdrop-orbs" aria-hidden="true">
        <span className="orb orb-a" />
        <span className="orb orb-b" />
        <span className="orb orb-c" />
      </div>
      <div className="nav-shell">
        <div className="nav">
          <div className="nav-left">
            <span className="brand-mark" aria-hidden>
              <span className="brand-dot" />
            </span>
            <span className="brand-word">{BRAND_NAME} Tasks</span>
          </div>
          <div className="nav-right">
            <span className="pill ghost greet-chip">{greeting}, {displayName}</span>
            <button
              className="ghost icon-ghost"
              onClick={handleNotificationToggle}
              aria-pressed={notificationsEnabled}
              title={notificationPermission === 'denied' ? 'Notifications blocked in browser settings' : 'Task reminders'}
              data-state={notificationPermission === 'denied' ? 'blocked' : notificationsEnabled ? 'on' : 'off'}
            >
              <span aria-hidden="true">🔔</span>
              <span className="visually-hidden">
                {notificationPermission === 'denied'
                  ? 'Notifications blocked'
                  : notificationsEnabled
                    ? 'Notifications on'
                    : 'Enable notifications'}
              </span>
            </button>
            <button className="ghost" onClick={toggleTheme}>{theme === 'dark' ? 'Light mode' : 'Dark mode'}</button>
            {!token && (
              <button className="primary" style={{ width: 'auto' }} onClick={() => setShowAuthPanel((v) => !v)}>
                {showAuthPanel ? 'Close sign-in' : 'Log in / Sign up'}
              </button>
            )}
            {token && (
              <div className="hero-user">
                <div className="avatar" aria-hidden>{initials}</div>
                <div className="identity-wrap">
                  <p className="eyebrow">Signed in</p>
                  <div className="identity">{user?.email}</div>
                </div>
                <span className="pill ghost">Sync mode</span>
                {(!isOnline || !backendHealthy) && <span className="pill offline">Offline</span>}
                <button className="ghost danger" onClick={logout}>Log out</button>
              </div>
            )}
          </div>
        </div>
      </div>

      <section className="hero">
        <h1>{BRAND_NAME}: a calm desk for your week.</h1>
        <p className="lede">Quiet interface, punchy accents, and swift sync—plan once, glide through the day.</p>
        <div className="hero-meta">
          <div className="meta-chip">{completionPercent}% complete</div>
          <div className="meta-chip subtle">{backendHealthy && isOnline ? 'Instant sync' : 'Offline view'}</div>
          <div className="meta-chip subtle">Visible: {filteredTasks.length}</div>
          <div className="progress-rail" aria-label="Completion progress" role="presentation">
            <span className="progress-fill" style={{ width: `${completionPercent}%` }} />
          </div>
          <div className="streak-card" aria-label="Daily streak">
            <div
              className="streak-ring"
              data-glow={streakCurrent > 0}
              style={{ '--streak-progress': `${streakProgress}%` }}
            >
              <div className="streak-core" />
            </div>
            <div className="streak-copy">
              <div className="streak-label">Gentle streak</div>
              <div className="streak-value">{streakCurrent} day{streakCurrent === 1 ? '' : 's'}</div>
                <div className="streak-hint">Keep it alive: 1+ task/day</div>
            </div>
          </div>
        </div>

        <div className="horizon">
          <div className="horizon-head">
            <div>
              <p className="eyebrow">Due horizon</p>
              <p className="horizon-caption">Due markers across the next 7 days</p>
            </div>
            <div className="horizon-legend" aria-hidden="true">
              <span className="legend"><span className="legend-dot high" />high</span>
              <span className="legend"><span className="legend-dot medium" />med</span>
              <span className="legend"><span className="legend-dot low" />low</span>
              <span className="legend"><span className="legend-dot overdue" />overdue</span>
              <span className="legend"><span className="legend-dot done" />done</span>
            </div>
          </div>
          <div className="horizon-band" role="presentation" aria-label="Due dates for the next 7 days">
            <div className="horizon-gradient" />
            {horizonMarkers.map((m) => (
              <span
                key={m.id}
                className={`horizon-marker ${m.priority} ${m.overdue ? 'overdue' : ''} ${m.done ? 'done' : ''}`}
                style={{ left: `${m.pos}%` }}
              />
            ))}
            {!horizonMarkers.length && <span className="horizon-empty">Add due dates to see the horizon</span>}
          </div>
        </div>
      </section>

      {dueSoon.length > 0 && (
        <div className="info-alert due-soon" role="status" aria-live="polite">
          <div className="due-soon-title">Heads up: due soon</div>
          <div className="due-soon-list">
            {dueSoon.map((item) => (
              <span key={item.id} className="due-chip">
                <span className={`pill ${item.priority}`}>{item.priority}</span>
                <span className="due-chip-text">{item.title}</span>
                <span className="due-chip-meta">{item.label}</span>
              </span>
            ))}
          </div>
        </div>
      )}

      {error && (
        <div className="alert" role="alert" aria-live="assertive">
          {error}
        </div>
      )}

      {notice && (
        <div className="info-alert" role="status" aria-live="polite" style={{ marginBottom: '12px' }}>
          {notice}
        </div>
      )}

      {!token && (
        <div className="alert" style={{ marginBottom: '12px' }}>
          <strong>Heads up:</strong> you're in guest mode. Tasks are saved locally on this device—log in to sync across devices and keep them safe in the cloud.
        </div>
      )}

      {!backendHealthy || !isOnline ? (
        <div className="alert" role="status" aria-live="polite" style={{ marginBottom: '12px' }}>
          Offline or server unreachable. Showing cached data. Reconnect and hit “Refresh now” to sync changes.
        </div>
      ) : null}

      {!token && showAuthPanel && (
        <div className="auth-drawer panel" style={{ marginBottom: '16px' }}>
          <div className="auth-drawer-header">
            <div>
              <p className="eyebrow">Sign in to save</p>
              <h3>Keep your tasks across devices</h3>
            </div>
            <button className="ghost" onClick={() => setShowAuthPanel(false)}>Close</button>
          </div>
          {renderAuth()}
        </div>
      )}

      {renderApp()}
    </main>
  );
}

function getOrderKey(hasToken) {
  return `${ORDER_KEY_BASE}_${hasToken ? 'user' : 'guest'}`;
}

function loadNotifyEnabled() {
  try {
    return localStorage.getItem(NOTIFY_ENABLED_KEY) === '1';
  } catch {
    return false;
  }
}

function saveNotifyEnabled(enabled) {
  try {
    localStorage.setItem(NOTIFY_ENABLED_KEY, enabled ? '1' : '0');
  } catch {
    // ignore
  }
}

function loadOrder(hasToken) {
  const key = getOrderKey(hasToken);
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    return [];
  }
}

function saveCachedUserTasks(list) {
  try {
    localStorage.setItem(LOCAL_USER_CACHE_KEY, JSON.stringify(list || []));
  } catch (e) {
    // ignore cache failures
  }
}

function loadCachedUserTasks() {
  try {
    const raw = localStorage.getItem(LOCAL_USER_CACHE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    return [];
  }
}

function loadStreakDates() {
  try {
    const raw = localStorage.getItem(STREAK_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    return [];
  }
}

function saveStreakDates(list) {
  try {
    localStorage.setItem(STREAK_KEY, JSON.stringify(list || []));
  } catch (e) {
    // ignore cache failures
  }
}

function formatDueRelative(due, nowDate) {
  const diffMs = due.getTime() - nowDate.getTime();
  const diffMinutes = Math.round(diffMs / 60000);
  const diffHours = Math.round(diffMs / 3600000);
  if (diffMs < -3600000) return 'Overdue';
  if (diffMs < 0) return 'Overdue (just passed)';
  if (diffMinutes < 60) return `in ${Math.max(1, diffMinutes)}m`;
  if (diffHours < 24) return `in ${diffHours}h`;
  const diffDays = Math.round(diffMs / 86400000);
  return `in ${diffDays}d`;
}

function playFeedback(audioCtxRef, kind) {
  try {
    const ctx = ensureAudioContext(audioCtxRef);
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const now = ctx.currentTime;
    const isDelete = kind === 'delete';
    osc.type = 'triangle';
    osc.frequency.value = isDelete ? 200 : 320;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.08, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.24);
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate(isDelete ? [12, 20, 12] : 16);
    }
  } catch (e) {
    // Swallow audio errors to avoid breaking UX on unsupported devices.
  }
}

function ensureAudioContext(audioCtxRef) {
  if (typeof window === 'undefined') return null;
  if (audioCtxRef.current) return audioCtxRef.current;
  const Ctor = window.AudioContext || window.webkitAudioContext;
  if (!Ctor) return null;
  const ctx = new Ctor();
  ctx.resume?.();
  audioCtxRef.current = ctx;
  return ctx;
}

function formatDayString(date) {
  return date.toISOString().slice(0, 10);
}

function getNotifiedMap() {
  try {
    const raw = localStorage.getItem(NOTIFIED_MAP_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveNotifiedMap(map) {
  try {
    localStorage.setItem(NOTIFIED_MAP_KEY, JSON.stringify(map));
  } catch {
    // ignore quota issues
  }
}

function notifyUpcomingTasks(tasks, now) {
  if (typeof Notification === 'undefined') return;
  if (Notification.permission !== 'granted') return;

  const map = getNotifiedMap();
  const nowMs = now.getTime();
  const horizon = nowMs + 60 * 60 * 1000; // next 60 minutes

  const relevant = tasks
    .filter((t) => !t.isCompleted && t.dueDate)
    .map((t) => ({ ...t, due: new Date(t.dueDate) }))
    .filter((t) => Number.isFinite(t.due.getTime()))
    .filter((t) => t.due.getTime() >= nowMs && t.due.getTime() <= horizon)
    .slice(0, 5);

  if (!relevant.length) return;

  const updated = { ...map };
  for (const task of relevant) {
    const key = `${task.id}_${task.due.toISOString()}`;
    if (updated[key]) continue; // already notified for this due slot
    const minutes = Math.round((task.due.getTime() - nowMs) / 60000);
    const body = minutes <= 1 ? 'Due now' : `Due in ${minutes} minute${minutes === 1 ? '' : 's'}`;
    new Notification(task.title || 'Task due', {
      body,
      tag: key,
      silent: true
    });
    updated[key] = true;
  }

  saveNotifiedMap(updated);
}

function markStreakForToday(setter) {
  const today = formatDayString(new Date());
  setter((prev) => (prev.includes(today) ? prev : [...prev, today]));
}

function computeStreakDays(days) {
  const set = new Set(days);
  let streak = 0;
  let cursor = new Date();
  while (set.has(formatDayString(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

function loadGuestTasks() {
  try {
    const raw = localStorage.getItem(GUEST_TASKS_KEY);
    if (!raw) return [];
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

function saveGuestTasks(tasks) {
  try {
    localStorage.setItem(GUEST_TASKS_KEY, JSON.stringify(tasks));
  } catch {
    // localStorage quota exceeded or disabled
  }
}

function clearGuestTasks() {
  try {
    localStorage.removeItem(GUEST_TASKS_KEY);
  } catch {
    // ignore
  }
}
