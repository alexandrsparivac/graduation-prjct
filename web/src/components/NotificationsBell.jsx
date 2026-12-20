import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { t, getLang } from '../lib/legacy.js';

const localToday = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

async function requestNotifications(path, options = {}) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token) throw new Error('unauthorized');
  const response = await fetch(path, {
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      Authorization: `Bearer ${session.access_token}`,
      ...options.headers,
    },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'notifications_unavailable');
  return data;
}

function notificationErrorMessage(error) {
  if (error?.message === 'notifications_migration_required') return t('notifications.migrationRequired');
  if (error?.message === 'notifications_storage_unavailable') return t('notifications.storageUnavailable');
  return t('notifications.loadFailed');
}

export default function NotificationsBell({ userId, onOpenPlan }) {
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const panelRef = useRef(null);

  const load = useCallback(async () => {
    try {
      const data = await requestNotifications(`/api/notifications?date=${localToday()}`);
      setNotifications(data.notifications || []);
      setUnreadCount(data.unreadCount || 0);
      setError('');
    } catch (loadError) {
      setError(notificationErrorMessage(loadError));
    }
  }, [userId]);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 60_000);
    const onFocus = () => { void load(); };
    window.addEventListener('focus', onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [load]);

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = event => {
      if (!panelRef.current?.contains(event.target)) setOpen(false);
    };
    const onKeyDown = event => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const markRead = async notificationId => {
    if (busy) return;
    setBusy(true);
    try {
      await requestNotifications(`/api/notifications/${encodeURIComponent(notificationId)}/read`, { method: 'PATCH' });
      await load();
    } catch (readError) {
      setError(notificationErrorMessage(readError));
    } finally {
      setBusy(false);
    }
  };

  const markAllRead = async () => {
    if (busy || !unreadCount) return;
    setBusy(true);
    try {
      await requestNotifications('/api/notifications/read-all', { method: 'PATCH' });
      await load();
    } catch (readError) {
      setError(notificationErrorMessage(readError));
    } finally {
      setBusy(false);
    }
  };

  const openNotification = async notification => {
    if (!notification.read_at) await markRead(notification.id);
    setOpen(false);
    onOpenPlan();
  };

  return (
    <div className="relative" ref={panelRef}>
      <button type="button" aria-label={t('notifications.open')} aria-expanded={open}
        aria-controls="notification-inbox" onClick={() => setOpen(value => !value)}
        className="relative grid size-9 place-items-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--fill)] hover:text-[var(--text)]">
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" /><path d="M10 21h4" />
        </svg>
        {unreadCount > 0 && <span className="absolute -right-1 -top-1 min-w-4 rounded-full bg-[var(--danger-text)] px-1 text-[10px] font-semibold leading-4 text-white">
          {unreadCount > 99 ? '99+' : unreadCount}
        </span>}
      </button>
      {open && (
        <section id="notification-inbox" role="dialog" aria-label={t('notifications.title')}
          className="absolute end-0 top-full z-50 mt-2 grid max-h-[min(70vh,32rem)] w-[min(22rem,calc(100vw-2rem))] gap-3 overflow-hidden rounded-xl border border-[var(--border-secondary)] bg-[var(--bg-container)] p-3 shadow-xl">
          <header className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold">{t('notifications.title')}</h2>
            <button type="button" disabled={busy || !unreadCount} onClick={() => void markAllRead()}
              className="text-xs font-medium text-[var(--text-secondary)] underline disabled:opacity-50">
              {t('notifications.markAllRead')}
            </button>
          </header>
          {error && <div role="alert" className="flex items-start justify-between gap-2 text-xs text-[var(--danger-text)]">
            <span>{error}</span><button type="button" onClick={() => void load()} className="font-semibold underline">{t('progress.retry')}</button>
          </div>}
          {!error && !notifications.length && <p className="py-4 text-center text-sm text-[var(--text-secondary)]">{t('notifications.empty')}</p>}
          {!!notifications.length && (
            <ul className="grid gap-1 overflow-y-auto">
              {notifications.map(notification => (
                <li key={notification.id}>
                  <button type="button" onClick={() => void openNotification(notification)}
                    className={`grid w-full gap-1 rounded-lg p-2 text-left hover:bg-[var(--fill)] ${notification.read_at ? '' : 'bg-[var(--fill)]'}`}>
                    <span className="flex items-start gap-2">
                      {!notification.read_at && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-[var(--primary)]" aria-hidden="true" />}
                      <span className="min-w-0">
                        <span className="block text-xs font-semibold">{t('notifications.studyActivity')}</span>
                        <span className="mt-0.5 block break-words text-sm">{notification.data?.activityTitle}</span>
                        <span className="mt-1 block text-xs text-[var(--text-secondary)]">
                          {new Intl.DateTimeFormat(getLang(), { weekday: 'short', day: 'numeric', month: 'short' })
                            .format(new Date(`${notification.data?.date}T12:00:00`))}
                        </span>
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
