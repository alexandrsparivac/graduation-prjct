import { useState } from 'react';
import { resolveAvatarUrl } from '../../../shared/profile-avatar.js';
import { t } from '../lib/legacy.js';
import { signOut } from '../lib/auth.js';
import NotificationsBell from './NotificationsBell.jsx';

const pages = [
  ['dashboard', 'nav.home'],
  ['lessons', 'nav.lessons'],
  ['vocab', 'voc.title'],
  ['pronunciation', 'nav.pronunciation'],
  ['progress', 'nav.dashboard'],
  ['settings', 'nav.settings'],
  ['admin', 'admin.title'],
];
const parent = { lesson: 'lessons', review: 'vocab', scenarios: 'pronunciation', 'study-plan': 'progress' };

export default function Topbar({ user, profile, view, onNav }) {
  const [failedAvatar, setFailedAvatar] = useState(null);
  const avatar = resolveAvatarUrl(profile, user);
  const name = profile?.full_name || user.user_metadata?.full_name || user.email || '?';
  const initial = (name.trim()[0] || '?').toUpperCase();

  return (
    <header className="app-topbar border-b border-[var(--border-secondary)] bg-[var(--bg-container)]">
      <div className="app-topbar-inner mx-auto flex max-w-7xl flex-wrap items-center gap-3 px-4 py-3">
        <button onClick={() => onNav('dashboard')} className="app-brand flex items-center gap-2 font-semibold">
          <img src="/img/logo-linguadeck.svg" alt="" className="size-9 rounded-xl" />
          LinguaDeck
        </button>
        <nav aria-label={t('nav.primary')} className="app-primary-nav order-last flex w-full flex-wrap justify-center gap-1 lg:order-none lg:w-auto lg:flex-1">
          {pages.map(([id, key]) => {
            if (id === 'admin' && !profile?.is_admin) return null;
            const active = (parent[view] || view) === id;
            return (
              <button key={id} onClick={() => onNav(id)} aria-current={active ? 'page' : undefined}
                className={`app-nav-link rounded-xl px-3 py-2 text-sm font-medium ${active ? 'is-active bg-[var(--primary)] text-[var(--on-primary)]' : 'hover:bg-[var(--fill)]'}`}>
                {t(key)}
              </button>
            );
          })}
        </nav>
        <div className="ms-auto flex shrink-0 items-center gap-1">
          <NotificationsBell userId={user.id} onOpenPlan={() => onNav('study-plan')} />
          <button type="button" onClick={() => onNav('settings')}
            aria-label={t('profile.title')} title={t('profile.title')}
            className="grid size-9 place-items-center overflow-hidden rounded-full bg-[var(--primary)] text-sm font-semibold text-[var(--on-primary)] ring-1 ring-[var(--border-secondary)] hover:ring-2 hover:ring-[var(--primary)]">
            {avatar && avatar !== failedAvatar ? (
              <img src={avatar} alt="" referrerPolicy="no-referrer" className="size-full object-cover" onError={() => setFailedAvatar(avatar)} />
            ) : initial}
          </button>
          <button onClick={() => signOut()} className="rounded-lg px-3 py-2 text-sm text-[var(--text-secondary)] hover:bg-[var(--fill)]">{t('nav.logout')}</button>
        </div>
      </div>
    </header>
  );
}
