import Scenarios from './pages/Scenarios.jsx';
import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { recoveryCallback, supabase } from './lib/supabase.js';
import { getProfile } from './lib/auth.js';
import { t, onPrefsChange, setPrefsUser } from './lib/legacy.js';
import { applyThemePrefs } from './lib/theme.js';
import { useI18nReady, useI18n } from './lib/i18n.jsx';
import Admin from './pages/Admin.jsx';
import { LoadingOverlay } from './components/LoadingIndicator.jsx';
import Topbar from './components/Topbar.jsx';
import { MotionView, ErrorBoundary } from './components/ui.jsx';
import HomeLearningRecommendations from './components/HomeLearningRecommendations.jsx';
import WeeklyStudyPlan from './components/WeeklyStudyPlan.jsx';
import Progress from './pages/Progress.jsx';
import Lessons from './pages/Lessons.jsx';
import Review from './pages/Review.jsx';
import Login from './pages/Login.jsx';
import Onboarding from './pages/Onboarding.jsx';
import Settings from './pages/Settings.jsx';
import Lesson from './pages/Lesson.jsx';
import Docs from './pages/Docs.jsx';
import Vocab from './pages/Vocab.jsx';
import Pronunciation from './pages/Pronunciation.jsx';
import { isAiQuotaReached } from './lib/ai-quota.js';

const APP_VIEWS = new Set(['dashboard', 'progress', 'study-plan', 'lessons', 'docs', 'onboarding', 'settings', 'review', 'lesson', 'vocab', 'scenarios', 'pronunciation']);

function StudyPlanShortcut({ onClick }) {
  return (
    <button type="button" onClick={onClick}
      className="mb-4 flex w-full items-center justify-between gap-4 rounded-xl border border-[var(--border-secondary)] bg-[var(--bg-container)] p-4 text-left transition-colors hover:border-[var(--primary)] hover:bg-[var(--fill)]">
      <span className="flex min-w-0 items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-[var(--fill)] text-[var(--primary)]" aria-hidden="true">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 10h18M8 14h2m4 0h2m-8 3h2" />
          </svg>
        </span>
        <span className="min-w-0">
          <span className="block text-sm font-semibold">{t('plan.shortcutTitle')}</span>
          <span className="mt-0.5 block text-xs text-[var(--text-secondary)]">{t('plan.shortcutDescription')}</span>
        </span>
      </span>
      <svg className="shrink-0 text-[var(--text-secondary)]" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="m9 18 6-6-6-6" />
      </svg>
    </button>
  );
}

function ChatGPTIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.872zm16.5963 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.407-.667zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1638a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813zm1.0976-2.3654l2.602-1.4998 2.6069 1.4998v2.9994l-2.5974 1.4997-2.6067-1.4997Z" /></svg>
  );
}

function Footer({ onDoc, layout = 'top' }) {
  return (
    <footer className={`app-footer ${layout === 'left' ? 'app-footer-left' : ''}`}>
      <div className="app-footer-inner">
        <div className="app-footer-meta">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <span>© {new Date().getFullYear()} LinguaDeck</span>
            <nav aria-label={t('terms.pageTitle')} className="flex items-center gap-4">
              <button type="button" onClick={() => onDoc('terms')} className="transition-colors hover:text-[var(--text)]">{t('foot.terms')}</button>
              <button type="button" onClick={() => onDoc('priv')} className="transition-colors hover:text-[var(--text)]">{t('foot.privacy')}</button>
            </nav>
          </div>
          <span className="app-footer-ai"><ChatGPTIcon /><span>{t('foot.generated')}</span></span>
        </div>
      </div>
    </footer>
  );
}

export default function App() {
  const ready = useI18nReady();
  const { lang } = useI18n();
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [recovering, setRecovering] = useState(false);
  const [checking, setChecking] = useState(true);
  const [view, setView] = useState('dashboard');
  const [obAdd, setObAdd] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [lessonParams, setLessonParams] = useState(null);
  const [reviewMode, setReviewMode] = useState('srs');
  const [settingsTab, setSettingsTab] = useState('profile');
  const [showProfileWelcome, setShowProfileWelcome] = useState(false);
  const [showQuotaNotice, setShowQuotaNotice] = useState(() => isAiQuotaReached(t('les.quota')));
  const viewHistory = useRef([]);
  const previousView = useRef('dashboard');
  const [canGoBack, setCanGoBack] = useState(false);
  const nav = (v) => {
    if (v !== 'onboarding') setObAdd(false);
    if (v === 'settings') setSettingsTab('profile');
    if (v === 'admin' && !profile?.is_admin) return;
    setView(v);
  };

  const activeView = APP_VIEWS.has(view) || (view === 'admin' && profile?.is_admin) ? view : 'dashboard';
  useEffect(() => {
    viewHistory.current = [];
    previousView.current = activeView;
    setCanGoBack(false);
  }, [user?.id]);
  useEffect(() => {
    if (previousView.current === activeView) return;
    viewHistory.current.push(previousView.current);
    if (viewHistory.current.length > 30) viewHistory.current.shift();
    previousView.current = activeView;
    setCanGoBack(true);
  }, [activeView]);
  const goBack = () => {
    const target = viewHistory.current.pop() || 'dashboard';
    previousView.current = target;
    setCanGoBack(viewHistory.current.length > 0);
    setView(target);
  };
  const backProps = { onBack: goBack, backDisabled: !canGoBack };

  // SPA navigation keeps the scroll offset; every view starts at the top.
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [activeView]);
  const startLesson = (p) => {
    setLessonParams(p);
    setView('lesson');
  };
  const [doc, setDoc] = useState('terms');

  useEffect(() => {
    setPrefsUser(user?.id || null);
  }, [user?.id]);

  useEffect(() => {
    applyThemePrefs();
    const off = onPrefsChange(() => {
      applyThemePrefs();
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      const account = session?.user;
      if (!account) {
        sessionStorage.removeItem('pw-recovery');
        setRecovering(false);
        setUser(null);
        setLessonParams(null);
        setLibraryOpen(false);
        if (event === 'SIGNED_OUT') setView('dashboard');
      } else {
        const reset = event === 'PASSWORD_RECOVERY' ||
          (event === 'INITIAL_SESSION' && recoveryCallback) ||
          sessionStorage.getItem('pw-recovery') === account.id;
        if (reset) sessionStorage.setItem('pw-recovery', account.id);
        setRecovering(reset);
        setUser(reset ? null : account);
      }
      setChecking(false);
    });
    return () => { off(); sub.subscription.unsubscribe(); };
  }, []);

  useEffect(() => {
    const showNotice = () => setShowQuotaNotice(true);
    window.addEventListener('ld:ai-quota-reached', showNotice);
    return () => window.removeEventListener('ld:ai-quota-reached', showNotice);
  }, []);

  useEffect(() => {
    if (!showQuotaNotice) return undefined;
    const timeout = window.setTimeout(() => setShowQuotaNotice(false), 8000);
    return () => window.clearTimeout(timeout);
  }, [showQuotaNotice]);

  useEffect(() => {
    if (!user) {
      setProfile(null);
      setObAdd(false);
      return;
    }
    let alive = true;
    getProfile(user.id).then((data) => {
      if (!alive) return;
      setProfile(data);
      if (!data?.onboarding_done) {
        setObAdd(false);
        setView('onboarding');
      }
    }).catch(() => { if (alive) setProfile(null); });
    return () => { alive = false; };
  }, [user?.id]);

  // Re-citim profilul la intrarea în setări, ca un flag setat
  // recent (is_admin) să fie văzut imediat, nu doar după re-login.
  useEffect(() => {
    if (view === 'settings' && user) {
      getProfile(user.id).then(setProfile).catch(() => {});
    }
  }, [view, user]);

  useEffect(() => {
    if (!user && activeView !== 'docs') {
      document.title = t('login.pageTitle').replace(' · ', ' - ');
      return;
    }
    if (activeView === 'lesson') return; // the runner sets its own lesson title
    const raw =
      activeView === 'dashboard' ? t('nav.home') : activeView === 'progress' ? t('nav.dashboard') : activeView === 'admin' ? t('admin.title')
      : activeView === 'lessons' ? t('les.page.title')
      : activeView === 'settings' ? t('set.title')
      : activeView === 'review' ? t('dash.review.start')
      : activeView === 'vocab' ? t('voc.title')
      : activeView === 'scenarios' ? t('scenario.title')
      : activeView === 'pronunciation' ? t('pron.pageTitle')
      : activeView === 'onboarding' ? t('ob.pageTitle')
      : activeView === 'docs' ? t({ terms: 'terms.pageTitle', priv: 'priv.pageTitle' }[doc])
      : t('login.pageTitle');
    document.title = raw.includes('LinguaDeck') ? raw.replace(' · ', ' - ') : `${raw} - LinguaDeck`;
  }, [activeView, doc, lang, user?.id]);

  const progressActions = {
    onReview: (mode = 'srs') => { setReviewMode(mode); setView('review'); },
    onOpenVocabulary: () => setView('vocab'),
    onStartLesson: startLesson,
    onAddLanguage: () => { setObAdd(true); setView('onboarding'); },
    onChooseDomains: () => { setSettingsTab('study'); setView('settings'); },
  };
  const goLogin = () => setView('login');
  const goDoc = (d) => { setDoc(d); setView('docs'); };

  if (!ready || checking) return <LoadingOverlay />;

  // Blocked accounts see only this screen (with a way out).
  if (user && profile?.is_banned) {
    return (
      <div className="flex min-h-screen flex-col">
        <div className="mx-auto grid w-full max-w-5xl flex-1 content-center gap-4 px-4 py-8">
          <div className="grid justify-items-center gap-3 rounded-2xl border border-[var(--danger-border)] bg-[var(--danger-bg)] p-8 text-center">
            <h1 className="text-xl font-bold text-[var(--danger-text)]">{t('admin.banned.title')}</h1>
            <p className="max-w-md text-sm text-[var(--danger-text)]">
              {profile.banned_reason || t('admin.banned.default')} {t('admin.banned.desc')}
            </p>
            <button
              onClick={() => supabase.auth.signOut().then(() => { setUser(null); setProfile(null); setView('login'); })}
              className="rounded-lg bg-[var(--primary)] px-5 py-2.5 text-sm font-semibold text-[var(--on-primary)]"
            >
              {t('nav.logout')}
            </button>
          </div>
        </div>
        <Footer onDoc={goDoc} />
      </div>
    );
  }

  // Signed out: the login screen owns the page; docs stay reachable.
  if (!user) {
    return (
      <div className="flex min-h-screen flex-col">
        {view === 'docs' ? (
          <>
            <div className="mx-auto w-full max-w-5xl px-4 pt-6">
              <button onClick={goLogin} className="text-sm text-[var(--text-secondary)] hover:text-[var(--text)]">
                ← {t('set.back')}
              </button>
            </div>
            <MotionView {...backProps} k={`docs-${doc}`}>
              <Docs doc={doc} />
            </MotionView>
            <Footer onDoc={goDoc} />
          </>
        ) : (
          <>
            <Login
              recovering={recovering}
              onCancelRecovery={() => supabase.auth.signOut({ scope: 'local' })}
              onAuthed={async (route) => {
                const { data: { session } } = await supabase.auth.getSession();
                const u = session?.user;
                if (!u) return;
                setRecovering(false);
                setUser(u);
                setView(route === 'onboarding' ? 'onboarding' : 'dashboard');
              }}
            />
            <Footer onDoc={goDoc} />
          </>
        )}
      </div>
    );
  }

  return (
    <div className="app-shell min-h-screen flex flex-col">
      <Topbar user={user} profile={profile} view={activeView} onNav={nav} />
      {showQuotaNotice && (
        <motion.div
          role="status"
          aria-live="polite"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="fixed bottom-6 right-6 z-50 flex w-max max-w-[calc(100vw-3rem)] items-start gap-3 rounded-lg border border-[var(--danger-border)] bg-[var(--danger-bg)] px-4 py-2 text-sm text-[var(--danger-text)] shadow-xl"
        >
          <span>{t('les.quota')}</span>
          <button type="button" onClick={() => setShowQuotaNotice(false)} aria-label={t('common.close')} className="shrink-0 rounded px-1 font-semibold hover:bg-black/5">×</button>
        </motion.div>
      )}
      <div className="app-main flex min-w-0 flex-1 flex-col">
      <AnimatePresence mode="wait">
        {activeView === 'admin' && profile?.is_admin && <MotionView {...backProps} key="admin"><Admin /></MotionView>}
        {['dashboard', 'progress'].includes(activeView) && (
          <MotionView {...backProps} key={activeView}>
            <ErrorBoundary key={user.id}>
             {activeView === 'dashboard' && <>
              <StudyPlanShortcut onClick={() => nav('study-plan')} />
               <HomeLearningRecommendations userId={user.id} onOpenReview={() => { setReviewMode('mistakes'); setView('review'); }} />
             </>}
             {activeView === 'progress' && <StudyPlanShortcut onClick={() => nav('study-plan')} />}
              <Progress key={user.id} user={user} home={activeView === "dashboard"} {...progressActions} />
            </ErrorBoundary>
          </MotionView>
        )}
        {activeView === 'study-plan' && (
          <MotionView {...backProps} key="study-plan">
            <WeeklyStudyPlan userId={user.id} onStartLesson={startLesson}
             onOpenReview={mode => { setReviewMode(mode); setView('review'); }} />
          </MotionView>
        )}
        {activeView === 'review' && (
          <MotionView {...backProps} key="review">
            <Review key={`${user.id}-${reviewMode}`} user={user} initialMode={reviewMode} onStartLesson={startLesson}
              onExit={(route) => setView(route === 'onboarding' ? 'onboarding' : 'vocab')} />
          </MotionView>
        )}
        {activeView === 'lessons' && (
          <MotionView {...backProps} key="lessons">
            <Lessons key={user.id} userId={user.id} libraryOpen={libraryOpen} onLibraryChange={setLibraryOpen} onStartLesson={startLesson} />
          </MotionView>
        )}
        {activeView === 'scenarios' && <MotionView {...backProps} key="scenarios"><Scenarios key={user.id} user={user} /></MotionView>}
        {activeView === 'pronunciation' && (
          <MotionView {...backProps} key="pronunciation">
            <button className="mb-4 rounded-xl bg-[var(--fill)] px-4 py-3 text-sm font-semibold" onClick={() => setView('scenarios')}>{t('scenario.title')} →</button>
            <Pronunciation key={user.id} />
          </MotionView>
        )}
        {activeView === 'vocab' && (
          <MotionView {...backProps} key="vocab">
            <button className="mb-4 rounded-xl bg-[var(--fill)] px-4 py-3 text-sm font-semibold" onClick={() => setView('review')}>{t('dash.review.start')} →</button>
            <Vocab user={user} key={user.id} />
          </MotionView>
        )}
        {activeView === 'onboarding' && (
          <MotionView {...backProps} key={`onboarding-${obAdd ? 'add' : 'fresh'}`}>
            <Onboarding key={obAdd ? 'add' : 'fresh'} add={obAdd} onDone={(route) => {
              setObAdd(false);
              setView(route);
            }} />
          </MotionView>
        )}
        {activeView === 'docs' && (
          <MotionView {...backProps} key={`docs-${doc}`}>
            <Docs doc={doc} />
          </MotionView>
        )}
        {activeView === 'settings' && (
          <MotionView {...backProps} key="settings">
          <Settings key={user.id} user={user} tab={settingsTab} setTab={setSettingsTab} onAddStudyLanguage={() => { setObAdd(true); setView('onboarding'); }} onSignedOut={() => { setUser(null); setView('login'); }} onProfileSaved={() => getProfile(user.id, { fresh: true }).then(setProfile).catch(() => {})} />
          </MotionView>
        )}
        {activeView === 'lesson' && lessonParams && (
          <MotionView {...backProps} key={`lesson-${lessonParams.lang}-${lessonParams.domain}-${lessonParams.topic}-${lessonParams.level}`}>
            <ErrorBoundary key={`lesson-boundary-${lessonParams.lang}-${lessonParams.domain}-${lessonParams.topic}-${lessonParams.level}`}>
            <Lesson
              key={`${lessonParams.lang}|${lessonParams.domain}|${lessonParams.topic}|${lessonParams.level}`}
              user={user}
              params={lessonParams}
              onExit={(route) => {
                if (route === 'login') {
                  setUser(null);
                  setView('login');
                } else {
                  setView('lessons');
                }
              }}
              onCustomize={() => { setSettingsTab('lessons'); setView('settings'); }}
            />
            </ErrorBoundary>
          </MotionView>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {showProfileWelcome && (
          <motion.div
            className="fixed inset-0 z-[100] grid place-items-center bg-black/55 px-4 py-6 backdrop-blur-sm"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            transition={{ duration: 0.22 }} role="presentation"
          >
            <motion.section
              role="dialog" aria-modal="true" aria-labelledby="profile-welcome-title"
              initial={{ opacity: 0, y: 12, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8, scale: 0.98 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              className="w-full max-w-md rounded-3xl border border-[var(--border-secondary)] bg-[var(--bg-container)] p-6 shadow-2xl sm:p-8"
            >
              <div className="mb-5 grid h-12 w-12 place-items-center rounded-2xl bg-[var(--fill)] text-[var(--primary)]" aria-hidden="true">
                <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="8" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0M19 5v4m-2-2h4"/></svg>
              </div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-[var(--primary)]">{t('profile.welcome.eyebrow')}</p>
              <h2 id="profile-welcome-title" className="text-2xl font-semibold tracking-tight">{t('profile.welcome.title')}</h2>
              <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">{t('profile.welcome.sub')}</p>
              <button
                onClick={() => { setShowProfileWelcome(false); setSettingsTab('profile'); setView('settings'); }}
                className="mt-6 w-full rounded-xl bg-[var(--primary)] px-4 py-3 text-sm font-semibold text-[var(--on-primary)] transition-opacity hover:opacity-90"
              >
                {t('profile.welcome.cta')}
              </button>
            </motion.section>
          </motion.div>
        )}
      </AnimatePresence>
      <Footer onDoc={goDoc} />
      </div>
    </div>
  );
}
