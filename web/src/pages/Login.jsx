import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { supabase } from '../lib/supabase.js';
import { getProfile, missingSession } from '../lib/auth.js';
import { getLang, getPref, setLang, setPref, t, UI_LANGS } from '../lib/legacy.js';
import { BtnPrimary, BtnSecondary, Field, GoogleBtn, Msg } from '../components/ui.jsx';
import { applyThemePrefs } from '../lib/theme.js';

const EyeIcon = (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8Z" /><circle cx="12" cy="12" r="3" /></svg>
);
function PwField({ id, label, placeholder, value, onChange, autoComplete, minLength }) {
  const [show, setShow] = useState(false);
  return (
    <Field label={label}>
      <span className="flex items-center gap-2 border-b-2 border-[var(--text)]">
        <input
          id={id} type={show ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder} autoComplete={autoComplete} minLength={minLength} required
          className="w-full bg-transparent py-3 text-sm text-[var(--text)] outline-none placeholder:text-[var(--text-tertiary)]"
        />
        <button type="button" onClick={() => setShow(!show)} aria-label={t('aria.showPassword')} className="flex-none rounded-md p-1 text-[var(--text-tertiary)] transition-colors hover:text-[var(--text)]">
          {EyeIcon}
        </button>
      </span>
    </Field>
  );
}

export default function Login({ onAuthed, recovering, onCancelRecovery }) {
  const [view, setView] = useState('login');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState({ kind: '', text: '' });
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [confirm, setConfirm] = useState('');
  const [interfaceLang, setInterfaceLang] = useState(getLang());
  const [theme, setTheme] = useState(getPref('theme'));
  const [recoveryUserId, setRecoveryUserId] = useState(null);
  const say = (text, kind = 'error') => setMsg({ kind, text });
  const changeInterfaceLanguage = async (event) => {
    const code = event.target.value;
    await setLang(code);
    setInterfaceLang(code);
  };
  const changeTheme = (event) => {
    const value = event.target.value;
    setPref('theme', value);
    setTheme(value);
    applyThemePrefs();
  };

  // Password-recovery callback landing in this app (hash params).
  useEffect(() => {
    const hash = new URLSearchParams(window.location.hash.slice(1));
    const params = new URLSearchParams(window.location.search);
    const requested = recovering || hash.get('type') === 'recovery' || !!sessionStorage.getItem('pw-recovery');
    const failed = hash.get('error') || params.get('error') ||
      (hash.get('error_code') || params.get('error_code')) === 'otp_expired';
    if (!requested && !failed) return;
    setView('forgot');
    if (failed) {
      sessionStorage.removeItem('pw-recovery');
      say(t('reset.expired'));
      return;
    }
    supabase.auth.getSession().then(({ data: { session }, error }) => {
      if (error || !session) say(t('reset.expired'));
      else {
        setRecoveryUserId(session.user.id);
        sessionStorage.setItem('pw-recovery', session.user.id);
      }
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === 'PASSWORD_RECOVERY' && s?.user) {
        setRecoveryUserId(s.user.id);
        sessionStorage.setItem('pw-recovery', s.user.id);
      }
    });
    return () => sub.subscription.unsubscribe();
  }, [recovering]);

  const afterLogin = async (user) => {
    const profile = await getProfile(user.id).catch(() => null);
    onAuthed(profile?.onboarding_done ? 'dashboard' : 'onboarding');
  };

  const submitLogin = async (e) => {
    e.preventDefault();
    setMsg({ kind: '', text: '' });
    setBusy(true);
    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) return say(error.message === 'Invalid login credentials' ? t('login.badCredentials') : error.message);
      await afterLogin(data.user);
    } finally {
      setBusy(false);
    }
  };

  const submitRegister = async (e) => {
    e.preventDefault();
    if (password !== confirm) return say(t('reg.mismatch'));
    setMsg({ kind: '', text: '' });
    setBusy(true);
    try {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: { full_name: name.trim(), native_language: getLang() },
          emailRedirectTo: window.location.origin + '/',
        },
      });
      if (error) return say(error.message);
      if (data.session) {
        return await afterLogin(data.user);
      }
      say(t('reg.created'), 'success');
    } finally {
      setBusy(false);
    }
  };

  const google = async () => {
    setBusy(true);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin + '/' },
    });
    if (error) {
      setBusy(false);
      say(error.message);
    }
  };

  const submitForgot = async (e) => {
    e.preventDefault();
    setMsg({ kind: '', text: '' });
    setBusy(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: window.location.origin + '/',
      });
      if (error) return say(error.message);
      say(t('forgot.sent'), 'success');
    } catch (err) {
      say(err?.message || t('les.failed'));
    } finally {
      setBusy(false);
    }
  };

  const submitReset = async (e) => {
    e.preventDefault();
    if (password !== confirm) return say(t('reg.mismatch'));
    setMsg({ kind: '', text: '' });
    setBusy(true);
    try {
      const { data: { session }, error: sessionError } = await supabase.auth.getSession();
      if (sessionError && !missingSession(sessionError)) throw sessionError;
      if (!session || !recoveryUserId || session.user.id !== recoveryUserId || sessionError) {
        sessionStorage.removeItem('pw-recovery');
        setRecoveryUserId(null);
        return say(t('reset.expired'));
      }
      const { error } = await supabase.auth.updateUser({ password });
      if (missingSession(error)) {
        sessionStorage.removeItem('pw-recovery');
        setRecoveryUserId(null);
        return say(t('reset.expired'));
      }
      if (error) return say(error.message);
      sessionStorage.removeItem('pw-recovery');
      setRecoveryUserId(null);
      say(t('reset.done'), 'success');
      onAuthed('dashboard');
    } catch (err) {
      if (missingSession(err)) {
        sessionStorage.removeItem('pw-recovery');
        setRecoveryUserId(null);
        return say(t('reset.expired'));
      }
      say(err?.message || t('les.failed'));
    } finally {
      setBusy(false);
    }
  };

  const switchView = (v) => {
    if (recovering) onCancelRecovery();
    setRecoveryUserId(null);
    sessionStorage.removeItem('pw-recovery');
    setMsg({ kind: '', text: '' });
    setView(v);
  };

  return (
    <motion.main
      initial={{ opacity: 0.7 }} animate={{ opacity: 1 }}
      transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
      className="auth-shell relative z-10 mx-auto flex w-full max-w-6xl flex-1 items-center px-4 py-8 sm:px-6 sm:py-12"
    >
      <div className="auth-layout grid w-full gap-6 lg:gap-12">
        <aside className="auth-promo" aria-label={t('auth.side.title')}>
          <span className="auth-promo-mark" aria-hidden="true">
            <svg viewBox="0 0 48 48" fill="none"><path d="M9 13.5c0-2.5 2-4.5 4.5-4.5H38v30H13.5A4.5 4.5 0 0 1 9 34.5v-21Z" stroke="currentColor" strokeWidth="2"/><path d="M9 14h25M16 20h14M16 26h10M16 32h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg>
          </span>
          <p className="auth-promo-eyebrow">{t('auth.side.eyebrow')}</p>
          <h2>{t('auth.side.title')}</h2>
          <p className="auth-promo-copy">{t('auth.side.sub')}</p>
          <ol className="auth-promo-steps">
            {[1, 2, 3].map((step) => (
              <li key={step}>
                <span className="auth-promo-step-number">0{step}</span>
                <span><strong>{t(`auth.side.step${step}.title`)}</strong><small>{t(`auth.side.step${step}.sub`)}</small></span>
              </li>
            ))}
          </ol>
          <p className="auth-promo-footer">{t('auth.side.footer')}</p>
          <span className="auth-promo-orbit auth-promo-orbit-one" aria-hidden="true" />
          <span className="auth-promo-orbit auth-promo-orbit-two" aria-hidden="true" />
        </aside>
        <div className="auth-header flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <img src="/img/logo-linguadeck.svg" alt="" className="h-8 w-8 rounded-lg" />
            <span className="text-sm font-semibold tracking-tight">LinguaDeck</span>
          </div>
          {(view === 'login' || view === 'register') ? (
            <div role="tablist" aria-label={t('auth.switch.label')} className="flex w-fit rounded-lg bg-[var(--fill)] p-1">
              {[
                { id: 'login', label: t('auth.switch.signIn') },
                { id: 'register', label: t('auth.switch.signUp') },
              ].map((option) => (
                <motion.button
                  key={option.id}
                  type="button"
                  role="tab"
                  aria-selected={view === option.id}
                  onClick={() => view !== option.id && switchView(option.id)}
                  className={`relative rounded-lg px-4 py-2 text-sm transition-colors ${view === option.id ? 'font-semibold text-[var(--on-primary)]' : 'text-[var(--text-secondary)] hover:text-[var(--text)]'}`}
                >
                  {view === option.id && <motion.span initial={{ opacity: 0.7 }} animate={{ opacity: 1 }} className="absolute inset-0 rounded-lg bg-[var(--primary)]" transition={{ duration: 0.16 }} />}
                  <span className="relative z-10">{option.label}</span>
                </motion.button>
              ))}
            </div>
          ) : <span className="flex-1" aria-hidden="true" />}
          <div className="flex items-center gap-1">
            <label title={`${t('set.language')}: ${UI_LANGS.find(option => option.code === interfaceLang)?.label || interfaceLang}`} className="relative grid h-10 w-10 cursor-pointer place-items-center rounded-lg text-[var(--text-secondary)] transition-colors hover:bg-[var(--fill)] hover:text-[var(--text)]">
              <span className="sr-only">{t('set.language')}</span>
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15.3 15.3 0 0 1 0 20M12 2a15.3 15.3 0 0 0 0 20"/></svg>
              <select id="auth-interface-language" value={interfaceLang} onChange={changeInterfaceLanguage} aria-label={t('set.language')} className="absolute inset-0 h-full w-full cursor-pointer opacity-0">
                {UI_LANGS.map(option => <option key={option.code} value={option.code}>{option.label}</option>)}
              </select>
            </label>
            <label title={`${t('set.theme')}: ${t(`set.theme.${theme}`)}`} className="relative grid h-10 w-10 cursor-pointer place-items-center rounded-lg text-[var(--text-secondary)] transition-colors hover:bg-[var(--fill)] hover:text-[var(--text)]">
              <span className="sr-only">{t('set.theme')}</span>
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8m-4-4v4"/></svg>
              <select id="auth-theme" value={theme} onChange={changeTheme} aria-label={t('set.theme')} className="absolute inset-0 h-full w-full cursor-pointer opacity-0">
                {['system', 'light', 'dark'].map(option => <option key={option} value={option}>{t(`set.theme.${option}`)}</option>)}
              </select>
            </label>
          </div>
        </div>
        <div className="auth-form-wrap grid min-w-0">
          <section className="auth-card grid min-w-0 content-start gap-5 rounded-2xl border border-[var(--border-secondary)] bg-[var(--bg-container)] p-5 sm:p-7">
            <AnimatePresence mode="wait" initial={false}>
      {view === 'login' && (
        <motion.section key="login" initial={{ opacity: 0.7 }} animate={{ opacity: 1 }} exit={{ opacity: 1, transition: { duration: 0 } }} transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }} className="grid gap-5">
          <header className="auth-form-heading"><h1>{t('auth.login.title')}</h1><p>{t('auth.login.sub')}</p></header>
          <Msg text={msg.kind === 'error' ? msg.text : ''} />
          <form onSubmit={submitLogin} className="grid gap-4">
            <Field label={t('field.email')}>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t('ph.email')} autoComplete="email" required
                className="w-full border-0 border-b-2 border-[var(--text)] bg-transparent px-0 py-3 text-sm text-[var(--text)] outline-none focus:ring-0 placeholder:text-[var(--text-tertiary)]" />
            </Field>
            <PwField id="login-password" label={t('field.password')} placeholder={t('ph.password')} value={password} onChange={setPassword} autoComplete="current-password" />
            <div className="flex items-center justify-between text-sm">
              <span />
              <button type="button" onClick={() => switchView('forgot')} className="text-[var(--text-secondary)] hover:text-[var(--text)]">
                {t('login.forgot')}
              </button>
            </div>
            <div className="text-center text-xs text-[var(--text-tertiary)]">{t('common.or')}</div>
            <div className="grid gap-3">
              <BtnPrimary disabled={busy} className="!rounded-lg !py-2.5">{t('login.submit')}</BtnPrimary>
              <GoogleBtn type="button" onClick={google} disabled={busy} className="!rounded-lg !py-2.5">{t('login.google')}</GoogleBtn>
            </div>
          </form>
        </motion.section>
      )}

      {view === 'register' && (
        <motion.section key="register" initial={{ opacity: 0.7 }} animate={{ opacity: 1 }} exit={{ opacity: 1, transition: { duration: 0 } }} transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }} className="grid gap-3">
          <header className="auth-form-heading"><h1>{t('auth.register.title')}</h1><p>{t('auth.register.sub')}</p></header>
          <Msg text={msg.kind === 'error' ? msg.text : ''} />
          {msg.kind === 'success' && <p className="text-sm text-[var(--ok-text)]">{msg.text}</p>}
          <form onSubmit={submitRegister} className="grid gap-3">
            <Field label={t('field.fullName')}>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t('ph.fullName')} autoComplete="name" required
                className="w-full border-0 border-b-2 border-[var(--text)] bg-transparent px-0 py-3 text-sm text-[var(--text)] outline-none focus:ring-0 placeholder:text-[var(--text-tertiary)]" />
            </Field>
            <Field label={t('field.email')}>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t('ph.email')} autoComplete="email" required
                className="w-full border-0 border-b-2 border-[var(--text)] bg-transparent px-0 py-3 text-sm text-[var(--text)] outline-none focus:ring-0 placeholder:text-[var(--text-tertiary)]" />
            </Field>
            <PwField id="reg-password" label={t('field.password')} placeholder={t('ph.min8')} value={password} onChange={setPassword} autoComplete="new-password" minLength={8} />
            <PwField id="reg-confirm" label={t('field.confirmPassword')} placeholder={t('ph.repeatPassword')} value={confirm} onChange={setConfirm} autoComplete="new-password" />
            <p className="text-xs text-[var(--text-tertiary)]">{t('reg.terms')}</p>
            <div className="text-center text-xs text-[var(--text-tertiary)]">{t('common.or')}</div>
            <div className="grid gap-3">
              <BtnPrimary disabled={busy} className="!rounded-lg !py-2.5">{t('reg.submit')}</BtnPrimary>
              <GoogleBtn type="button" onClick={google} disabled={busy} className="!rounded-lg !py-2.5">{t('login.google')}</GoogleBtn>
            </div>
          </form>
        </motion.section>
      )}

      {view === 'forgot' && !recoveryUserId && (
        <motion.section key="forgot" initial={{ opacity: 0.7 }} animate={{ opacity: 1 }} exit={{ opacity: 1, transition: { duration: 0 } }} transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }} className="grid gap-5">
          <Msg text={msg.kind === 'error' ? msg.text : ''} />
          {msg.kind === 'success' && <p className="text-sm text-[var(--ok-text)]">{msg.text}</p>}
          <form onSubmit={submitForgot} className="grid gap-4">
            <Field label={t('field.email')}>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t('ph.email')} autoComplete="email" required className="w-full border-0 border-b-2 border-[var(--text)] bg-transparent px-0 py-3 text-sm text-[var(--text)] outline-none focus:ring-0 placeholder:text-[var(--text-tertiary)]" />
            </Field>
            <BtnPrimary disabled={busy} className="!rounded-lg !py-2.5">{t('forgot.submit')}</BtnPrimary>
          </form>
          <BtnSecondary onClick={() => switchView('login')}>{t('reg.back')}</BtnSecondary>
        </motion.section>
      )}

      {view === 'forgot' && recoveryUserId && (
        <motion.section key="reset" initial={{ opacity: 0.7 }} animate={{ opacity: 1 }} exit={{ opacity: 1, transition: { duration: 0 } }} transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }} className="grid gap-5">
          <Msg text={msg.kind === 'error' ? msg.text : ''} />
          {msg.kind === 'success' && <p className="text-sm text-[var(--ok-text)]">{msg.text}</p>}
          <form onSubmit={submitReset} className="grid gap-4">
            <PwField id="reset-password" label={t('field.newPassword')} placeholder={t('ph.min8')} value={password} onChange={setPassword} autoComplete="new-password" minLength={8} />
            <PwField id="reset-confirm" label={t('field.confirmNewPassword')} placeholder={t('ph.repeatNewPassword')} value={confirm} onChange={setConfirm} autoComplete="new-password" />
            <BtnPrimary disabled={busy} className="!rounded-lg !py-2.5">{t('reset.submit')}</BtnPrimary>
          </form>
        </motion.section>
      )}
            </AnimatePresence>
          </section>
        </div>
      </div>
    </motion.main>
  );
}
