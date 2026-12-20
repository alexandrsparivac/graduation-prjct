import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import {
  t, getLang, setLang, languageName, domainName, topicName, UI_LANGS,
  loadCatalogTranslations, saveProfileLanguage,
  getPrefs, setPref, resetPrefs,
  BUILDER_SECTIONS, BUILDER_PRESETS,
  buildAccountExport,
} from '../lib/legacy.js';
import { speak, stopSpeaking, toLocale } from '../lib/speech.js';
import { signOut } from '../lib/auth.js';
import { applyThemePrefs } from '../lib/theme.js';
import { rememberActiveLanguage, resolveActiveLanguage } from '../lib/lang.js';
import { resolveAvatarImage } from '../../../shared/profile-avatar.js';
import { FilePicker, BtnSecondary, inputCls, useToast } from '../components/ui.jsx';
import LoadingIndicator from '../components/LoadingIndicator.jsx';


const RATES = ['slow', 'normal', 'fast'];
const X_SVG = (
  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
);
const SLIDERS_SVG = (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3" /><path d="M1 14h6M9 8h6M17 16h6" /></svg>
);

const iconBtnCls =
  'grid h-10 w-10 flex-none place-items-center rounded-[10px] border border-[var(--border)] bg-[var(--bg-container)] text-[var(--text-secondary)] transition-colors hover:text-[var(--text)] hover:border-[var(--text-tertiary)]';

const icons = {
  profile: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2 M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  study: 'M2 5h12M8 2v3M4 9c1.5 3.5 4.5 6 8 7M12 5c-1 5-4 9-10 12M13 21l4.5-11L22 21M15 17h5',
  lessons: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  data: 'M4 6a8 3 0 1 0 16 0 8 3 0 1 0-16 0v12a8 3 0 0 0 16 0V6M4 12a8 3 0 0 0 16 0',
};

function Choices({ label, options, value, onChange }) {
  return (
    <div className="settings-row">
      <span>{t(label)}</span>
      <div role="group" aria-label={t(label)} className="flex max-w-full flex-wrap gap-1 rounded-xl bg-[var(--fill)] p-1">
        {options.map(option => (
          <button key={option} type="button" aria-pressed={value === option} onClick={() => onChange(option)}
            className="rounded-lg px-3 py-2 text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text)] aria-pressed:bg-[var(--primary)] aria-pressed:text-[var(--on-primary)]">
            {t(label + '.' + option)}
          </button>
        ))}
      </div>
    </div>
  );
}

function SettingsSection({ children }) {
  return <section className="grid min-w-0 content-start gap-5">{children}</section>;
}

function Toggle({ label, hint, checked, onChange }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 py-2.5">
      <span className="grid gap-0.5">
        <span className="text-sm font-medium">{label}</span>
        {hint && <span className="text-xs text-[var(--text-tertiary)]">{hint}</span>}
      </span>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="settings-switch" />
    </label>
  );
}

function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export default function Settings({ user, tab, setTab, onSignedOut, onProfileSaved, onAddStudyLanguage }) {
  const [prefs, setPrefsState] = useState(() => getPrefs());
  const [toast, toastNode] = useToast();
  const [failedPreview, setFailedPreview] = useState(null);
  const [editingAvatar, setEditingAvatar] = useState(false);
  const [savingTopics, setSavingTopics] = useState(false);
  // Profile (name + avatar)
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [avatarInput, setAvatarInput] = useState('');
  const [avatarFile, setAvatarFile] = useState(null);
  const [profileLoading, setProfileLoading] = useState(true);

  const PROFILE_AVATARS = [
    { id: 'woman-young' }, { id: 'man-young' },
    { id: 'woman-adult' }, { id: 'man-adult' },
    { id: 'woman-senior' }, { id: 'man-senior' },
  ];
  const presetUrl = (id) => `/img/avatars/${id}.svg`;
  const previewSrc = resolveAvatarImage(avatarInput.trim() || avatarUrl
    || user?.user_metadata?.avatar_url || user?.user_metadata?.picture) || '';

  useEffect(() => {
    let alive = true;
    supabase.from('profiles').select('full_name, avatar_url').eq('id', user.id).maybeSingle()
      .then(({ data }) => {
        if (!alive) return;
        const parts = String(data?.full_name || user?.user_metadata?.full_name || '').trim().split(/\s+/).filter(Boolean);
        setFirstName(parts[0] || '');
        setLastName(parts.slice(1).join(' ') || '');
        setAvatarUrl(data?.avatar_url || '');
        setProfileLoading(false);
      })
      .catch(() => { if (alive) setProfileLoading(false); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.id]);

  const persistAvatar = async (avatar) => {
    setBusy(true);
    try {
      const { error } = await supabase.from('profiles')
        .update({ avatar_url: avatar || null }).eq('id', user.id);
      if (error) throw error;
      setAvatarUrl(avatar || '');
      setAvatarInput('');
      toast(t('profile.saved'));
      onProfileSaved?.();
    } catch {
      toast(t('profile.saveFailed'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const uploadAvatar = async () => {
    if (!avatarFile || avatarFile.size > 5 * 1024 * 1024 || !avatarFile.type.startsWith('image/')) {
      toast(t('profile.avatarFileInvalid'), 'error');
      return;
    }
    setBusy(true);
    try {
      const extension = avatarFile.name.split('.').pop()?.toLowerCase() || 'jpg';
      const path = `${user.id}/${crypto.randomUUID()}.${extension}`;
      const { error: uploadError } = await supabase.storage.from('profile-avatars').upload(path, avatarFile, {
        contentType: avatarFile.type,
        upsert: false,
      });
      if (uploadError) throw uploadError;
      const { data } = supabase.storage.from('profile-avatars').getPublicUrl(path);
      await persistAvatar(data.publicUrl);
      setAvatarFile(null);
    } catch {
      toast(t('profile.avatarUploadFailed'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const saveProfile = async (nextAvatar) => {
    const full = `${firstName.trim()} ${lastName.trim()}`.trim().slice(0, 120);
    const raw = nextAvatar !== undefined ? nextAvatar : (avatarInput.trim() || avatarUrl);
    const avatar = (raw || '').slice(0, 500) || null;
    if (avatar && !resolveAvatarImage(avatar)) {
      toast(t('profile.avatarHint'), 'error');
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase.from('profiles')
        .update({ full_name: full || null, avatar_url: avatar }).eq('id', user.id);
      if (error) throw error;
      setAvatarUrl(avatar || '');
      setAvatarInput('');
      toast(t('profile.saved'));
      onProfileSaved?.();
    } catch {
      toast(t('profile.saveFailed'), 'error');
    } finally {
      setBusy(false);
    }
  };

  // Study languages
  const [studyLangs, setStudyLangs] = useState(null);
  const [activeStudy, setActiveStudy] = useState(null);
  const [catalog, setCatalog] = useState([]);
  const [managing, setManaging] = useState(null);
  const [armedDel, setArmedDel] = useState(null);

  // Voice preview
  const [preview, setPreview] = useState({ active: false, loading: false, status: '' });

  // Account deletion
  const [delOpen, setDelOpen] = useState(false);
  const [delEmail, setDelEmail] = useState('');
  const [busy, setBusy] = useState(false);

  const refreshPrefs = () => {
    setPrefsState({ ...getPrefs() });
    applyThemePrefs();
  };
  const setP = (key, value) => {
    setPref(key, value);
    refreshPrefs();
  };

  useEffect(() => {
    applyThemePrefs();
    let alive = true;
    supabase.from('user_languages').select('language_code, level').eq('user_id', user.id).order('created_at')
      .then(({ data, error }) => {
        if (!alive) return;
        if (!error) {
          setStudyLangs(data || []);
          setActiveStudy(resolveActiveLanguage(data)?.language_code ?? null);
        }
      });
    return () => { alive = false; stopSpeaking(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.id]);

  const switchStudy = (code) => {
    rememberActiveLanguage(code);
    setActiveStudy(code);
    toast(t('common.saved'));
  };

  const deleteStudy = async (code) => {
    if ((studyLangs || []).length <= 1) {
      toast(t('set.studyLanguages.lastLanguage'), 'error');
      return;
    }
    if (armedDel !== code) {
      setArmedDel(code);
      toast(t('set.studyLanguages.confirm'));
      setTimeout(() => setArmedDel((a) => (a === code ? null : a)), 4000);
      return;
    }
    setArmedDel(null);
    try {
      const { error } = await supabase.rpc('delete_language', { p_language: code });
      if (error) throw error;
      const rest = (studyLangs || []).filter((l) => l.language_code !== code);
      setStudyLangs(rest);
      if (managing?.code === code) setManaging(null);
      if (activeStudy === code && rest[0]) {
        rememberActiveLanguage(rest[0].language_code);
        setActiveStudy(rest[0].language_code);
      }
      toast(t('set.studyLanguages.deleted'));
    } catch (err) {
      toast(t('set.studyLanguages.deleteFailed'), 'error');
    }
  };

  const openManager = async (code) => {
    if (managing?.code === code) {
      setManaging(null);
      return;
    }
    const lang = (studyLangs || []).find((l) => l.language_code === code);
    if (!lang) return;
    try {
      const [udRes, catRes] = await Promise.all([
        supabase.from('user_domains').select('domain_slug, topics').eq('user_id', user.id).eq('language_code', code).order('domain_slug'),
        catalog.length ? { data: catalog } : supabase.from('domains').select('slug, name, topics').order('slug'),
      ]);
      if (udRes.error) throw udRes.error;
      if (catRes.error) throw catRes.error;
      setCatalog(catRes.data || []);
      setManaging({
        code,
        level: lang.level,
        ud: (udRes.data || []).map((d) => ({ domain_slug: d.domain_slug, topics: d.topics || [] })),
      });
    } catch (err) {
      toast(t('set.studyLanguages.deleteFailed'), 'error');
    }
  };

  const switchUiLang = async (code) => {
    if (code === getLang()) return;
    await setLang(code);
    try {
      await saveProfileLanguage(supabase, user.id);
      await loadCatalogTranslations(supabase);
    } catch (err) {
      toast(t('set.language.saveFailed'), 'error');
    }
  };

  const playVoiceSample = (voiceType) => {
    stopSpeaking();
    setPreview({ active: true, loading: true, status: '' });
    speak(t('set.speechVoice.sample'), toLocale(getLang()), {
      voiceType,
      onstart: () => setPreview({ active: true, loading: false, status: t('set.speechVoice.playing') }),
      onend: () => setPreview({ active: false, loading: false, status: t('set.speechVoice.finished') }),
      oncancel: () => setPreview({ active: false, loading: false, status: '' }),
      onerror: () => setPreview({ active: false, loading: false, status: t('audio.error') }),
    });
  };

  const previewVoice = () => {
    if (preview.active) {
      stopSpeaking();
      return;
    }
    playVoiceSample(prefs.speechVoice);
  };

  const saveSections = (sections) => {
    const picked = [...new Set(sections.filter((k) => BUILDER_SECTIONS.some((s) => s.key === k)))];
    if (!picked.length) return;
    setP('lessonSections', picked);
  };

  const doExport = async () => {
    setBusy(true);
    try {
      const payload = await buildAccountExport(supabase, user);
      const stamp = new Date().toISOString().slice(0, 10);
      download(`linguadeck-${stamp}.json`, JSON.stringify(payload, null, 2));
      toast(t('set.data.export.done'));
    } catch (err) {
      toast(t('set.data.export.failed'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const doDelete = async () => {
    if (delEmail.trim().toLowerCase() !== String(user.email || '').toLowerCase()) {
      toast(t('set.data.delete.mismatch'), 'error');
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase.rpc('delete_account');
      if (error) throw error;
      await signOut();
      onSignedOut();
    } catch (err) {
      toast(err.code === 'PGRST202' ? t('set.data.delete.needsSetup') : t('set.data.delete.failed'), 'error');
      setBusy(false);
    }
  };

  const tabs = [
    { id: 'profile', label: t('set.profile') },
    { id: 'study', label: t('set.studyLanguages') },
    { id: 'lessons', label: t('set.lessons') },
    { id: 'data', label: t('set.data') },
  ];


  const domainLabel = slug => domainName(catalog.find(d => d.slug === slug) || slug);

  async function mutateManaging(change) {
    if (!managing || savingTopics) return;
    const { code, level, ud } = managing;
    const updated = change(ud);
    setSavingTopics(true);
    try {
      const { error } = await supabase.rpc('save_onboarding', {
        p_language: code, p_level: level,
        p_domains: updated.map(({ domain_slug, topics }) => ({ domain_slug, topics })),
      });
      if (error) throw error;
      setManaging(current => current?.code === code ? { ...current, ud: updated } : current);
      toast(t('common.saved'));
    } catch {
      toast(t('common.failed'), 'error');
    } finally {
      setSavingTopics(false);
    }
  }

  return (
    <div className="settings-page mx-auto grid w-full max-w-4xl items-start gap-6 md:grid-cols-[12rem_minmax(0,1fr)] md:gap-12">
      {toastNode}
      <header className="grid min-w-0 gap-5">
        <h1 className="route-title">{t('set.title')}</h1>
        <nav aria-label={t('set.tabs')} className="grid grid-cols-2 gap-1 md:grid-cols-1">
          {tabs.map(({ id, label }) => (
            <button key={id} type="button" aria-current={tab === id ? 'page' : undefined}
              onClick={() => { setTab(id); setDelOpen(false); setDelEmail(''); setArmedDel(null); }}
              className={`flex min-h-11 items-center gap-2.5 rounded-xl px-3 py-2 text-start text-sm font-medium transition-colors ${tab === id
                ? 'bg-[var(--primary)] text-[var(--on-primary)]' : 'text-[var(--text-secondary)] hover:bg-[var(--fill)] hover:text-[var(--text)]'}`}>
              <svg className="size-[18px] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d={icons[id]} />
              </svg>
              {label}
            </button>
          ))}
        </nav>
      </header>
      <div className="min-w-0">
        <h2 className="mb-5 text-lg font-semibold tracking-tight">{tab === 'profile' ? t('profile.title') : tabs.find(item => item.id === tab)?.label}</h2>
        {tab === 'profile' && (
          <SettingsSection>
            {profileLoading ? (
              <div className="page-section grid min-h-48 place-items-center rounded-2xl border border-[var(--border-secondary)] bg-[var(--bg-container)]">
                <LoadingIndicator />
              </div>
            ) : (
              <div className="grid min-w-0 gap-5">
                <div className="flex min-w-0 items-center gap-3">
                  {previewSrc && failedPreview !== previewSrc ? (
                    <img src={previewSrc} alt="" referrerPolicy="no-referrer" onError={() => setFailedPreview(previewSrc)} className="size-14 flex-none rounded-full object-cover ring-1 ring-[var(--border-secondary)]" />
                  ) : (
                    <span aria-hidden="true" className="grid size-14 flex-none place-items-center rounded-full bg-[var(--primary)] text-2xl font-bold text-[var(--on-primary)]">
                      {((firstName || user.email || '?').trim()[0] || '?').toUpperCase()}
                    </span>
                  )}
                  <div className="grid min-w-0 flex-1 gap-1">
                    <span className="truncate text-sm font-medium text-[var(--text)]">{`${firstName} ${lastName}`.trim() || user.email}</span>
                    <span className="truncate text-xs text-[var(--text-tertiary)]">{user.email}</span>
                  </div>
                  <button type="button" aria-expanded={editingAvatar} onClick={() => setEditingAvatar(!editingAvatar)}
                    className="flex items-center gap-1.5 rounded-xl bg-[var(--fill)] px-3 py-2 text-sm font-medium hover:bg-[var(--fill-strong)]">
                    {t('profile.avatar')}
                    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true" className={editingAvatar ? 'rotate-180' : ''}><path d="m3 6 5 5 5-5" /></svg>
                  </button>
                </div>
                {editingAvatar && (
                  <div className="grid min-w-0 gap-3 border-b border-[var(--border-secondary)] pb-5">
                    <div className="flex flex-wrap gap-3">
                      {PROFILE_AVATARS.map(a => {
                        const src = presetUrl(a.id);
                        const label = t('profile.avatar.' + a.id);
                        return (
                          <button key={a.id} type="button" title={label} aria-label={label} disabled={busy}
                            aria-pressed={!avatarInput && avatarUrl === src} onClick={() => persistAvatar(src)}
                            className="size-11 rounded-full ring-[var(--primary)] ring-offset-2 ring-offset-[var(--bg-container)] hover:ring-1 aria-pressed:ring-2">
                            <img src={src} alt="" className="size-full rounded-full object-cover" />
                          </button>
                        );
                      })}
                    </div>
                    <div className="flex min-w-0 gap-2">
                      <input
                        value={avatarInput} onChange={(e) => setAvatarInput(e.target.value)}
                        placeholder={t('profile.avatarUrlPh')} inputMode="url"
                        aria-label={t('profile.avatarUrl')} className={`${inputCls} min-w-0`}
                      />
                      {(avatarUrl || avatarInput) && (
                        <BtnSecondary disabled={busy} onClick={() => persistAvatar('')} className="w-auto flex-none px-3 sm:px-4">
                          {t('profile.remove')}
                        </BtnSecondary>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <FilePicker file={avatarFile} accept="image/*" label={t('profile.avatarUpload')}
                        onChange={(event) => { setAvatarFile(event.target.files?.[0] || null); }}
                        className="min-w-0 flex-1" />
                      <BtnSecondary onClick={uploadAvatar} disabled={!avatarFile || busy} className="w-auto flex-none px-3 sm:px-4">
                        {t('profile.avatarUpload')}
                      </BtnSecondary>
                    </div>
                  </div>
                )}
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="grid gap-1.5 text-sm font-medium">{t('profile.firstName')}
                    <input value={firstName} onChange={(e) => setFirstName(e.target.value)} maxLength={60} autoComplete="given-name" className={inputCls} />
                  </label>
                  <label className="grid gap-1.5 text-sm font-medium">{t('profile.lastName')}
                    <input value={lastName} onChange={(e) => setLastName(e.target.value)} maxLength={60} autoComplete="family-name" className={inputCls} />
                  </label>
                </div>
                <div className="flex justify-end">
                  <button type="button" onClick={() => saveProfile()} disabled={busy} className="inline-flex min-h-10 items-center justify-center rounded-lg bg-[var(--primary)] px-5 text-sm font-semibold text-[var(--on-primary)] transition-opacity hover:opacity-90 disabled:cursor-wait disabled:opacity-60">
                    {busy ? '…' : t('profile.save')}
                  </button>
                </div>
              </div>
            )}
            <div className="divide-y divide-[var(--border-secondary)] border-t border-[var(--border-secondary)]">
              <Choices label="set.theme" options={['system', 'light', 'dark']} value={prefs.theme} onChange={x => setP('theme', x)} />
              <label className="settings-row">
                {t('set.language')}
                <select className="max-w-full rounded-xl border border-[var(--border)] bg-[var(--bg-container)] px-3 py-2 text-sm"
                  value={getLang()} onChange={event => switchUiLang(event.target.value)}>
                  {UI_LANGS.map(l => <option key={l.code} value={l.code} lang={l.code}>{l.label}</option>)}
                </select>
              </label>
            </div>
          </SettingsSection>
        )}

        {tab === 'study' && (
          <SettingsSection>
            {!studyLangs && <LoadingIndicator />}
            {studyLangs && studyLangs.length === 0 && <p className="text-sm text-[var(--text-secondary)]">{t('set.studyLanguages.empty')}</p>}
            <div className="grid gap-2">
              {(studyLangs || []).map((l) => {
                const on = l.language_code === activeStudy;
                return (
                  <div key={l.language_code} className="flex items-stretch gap-2">
                    <button onClick={() => switchStudy(l.language_code)} aria-pressed={on}
                      className="flex min-w-0 flex-1 items-center gap-3 rounded-xl px-3 py-2 text-start hover:bg-[var(--fill)] aria-pressed:bg-[var(--fill)]">
                      <span className="grid size-4 shrink-0 place-items-center rounded-full border border-[var(--border)]">
                        {on && <span className="size-2.5 rounded-full bg-[var(--primary)]" />}
                      </span>
                      <span className="flex-1 text-sm font-medium">{languageName(l.language_code)}</span>
                      <span className="text-xs font-semibold text-[var(--text-secondary)]">{l.level}</span>
                    </button>
                    <button onClick={() => openManager(l.language_code)} aria-expanded={managing?.code === l.language_code}
                      aria-label={`${t('set.studyLanguages.manage')}: ${languageName(l.language_code)}`} className={iconBtnCls}>{SLIDERS_SVG}</button>
                    <button onClick={() => deleteStudy(l.language_code)}
                      aria-label={`${t('set.studyLanguages.delete')}: ${languageName(l.language_code)}`}
                      className={`${iconBtnCls} ${armedDel === l.language_code ? '!border-red-500 !bg-red-600 !text-white' : 'hover:!border-[var(--danger-border)] hover:!text-[var(--danger-text)]'}`}>{X_SVG}</button>
                  </div>
                );
              })}
            </div>
            {managing && (
              <fieldset disabled={savingTopics} className="grid min-w-0 gap-4 border-y border-[var(--border-secondary)] py-4">
                <div className="flex items-center gap-2.5">
                  <strong className="text-sm">{languageName(managing.code)} · {managing.level}</strong>
                  <span className="flex-1 text-xs text-[var(--text-tertiary)]">{t('set.studyLanguages.domains')}</span>
                  <button onClick={() => setManaging(null)} aria-label={t('set.studyLanguages.close')} className={`${iconBtnCls} !h-[30px] !w-[30px]`}>{X_SVG}</button>
                </div>
                {managing.ud.map((d) => {
                  const remaining = (catalog.find((c) => c.slug === d.domain_slug)?.topics || []).filter((n) => !(d.topics || []).includes(n));
                  return (
                    <div key={d.domain_slug} className="grid gap-2 rounded-[10px] border border-[var(--border-secondary)] p-2.5">
                      <div className="flex items-center justify-between gap-2 text-sm font-semibold">
                        <span>{domainLabel(d.domain_slug)}</span>
                        <button
                          onClick={() => {
                            if (managing.ud.length <= 1) {
                              toast(t('set.studyLanguages.lastDomain'), 'error');
                              return;
                            }
                            mutateManaging(ud => ud.filter(item => item.domain_slug !== d.domain_slug));
                          }}
                          aria-label={`${t('set.studyLanguages.delDomain')}: ${domainLabel(d.domain_slug)}`}
                          className={`${iconBtnCls} !h-7 !w-7 hover:!border-red-500 hover:!text-red-400`}>{X_SVG}</button>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {(d.topics || []).map((name) => (
                          <span key={name} className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] py-1 pr-1.5 pl-2.5 text-[13px]">
                            {topicName(d.domain_slug, name)}
                            <button
                              onClick={() => {
                                const rest = d.topics.filter((x) => x !== name);
                                if (!rest.length) {
                                  if (managing.ud.length <= 1) {
                                    toast(t('set.studyLanguages.lastDomain'), 'error');
                                    return;
                                  }
                                  mutateManaging((ud) => ud.filter((x) => x.domain_slug !== d.domain_slug));
                                } else {
                                  mutateManaging((ud) => ud.map((x) => (x.domain_slug === d.domain_slug ? { ...x, topics: rest } : x)));
                                }
                              }}
                              aria-label={`${t('set.studyLanguages.delTopic')}: ${name}`}
                              className="grid h-5 w-5 place-items-center rounded-lg text-[var(--text-tertiary)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger-text)]">{X_SVG}</button>
                          </span>
                        ))}
                      </div>
                      <div className="flex gap-2">
                        <select data-topic-sel={d.domain_slug} defaultValue=""
                          aria-label={t('set.studyLanguages.chooseTopic')}
                          className="min-w-0 flex-1 rounded-[10px] border border-[var(--border)] bg-[var(--bg-container)] px-2.5 py-2 text-sm">
                          <option value="">{t('set.studyLanguages.chooseTopic')}</option>
                          {remaining.map((name) => <option key={name} value={name}>{topicName(d.domain_slug, name)}</option>)}
                        </select>
                        <button
                          onClick={(e) => {
                            const sel = e.currentTarget.parentElement.querySelector('[data-topic-sel]');
                            const name = sel?.value;
                            if (!name || d.topics.includes(name)) return;
                            mutateManaging((ud) => ud.map((x) => (x.domain_slug === d.domain_slug ? { ...x, topics: [...x.topics, name] } : x)));
                          }}
                          className="flex-none rounded-[10px] border border-[var(--border)] px-3 py-2 text-sm hover:border-[var(--text-tertiary)]">
                          {t('set.studyLanguages.addTopic')}
                        </button>
                      </div>
                    </div>
                  );
                })}
                <div className="flex gap-2">
                  <select id="study-new-domain" defaultValue="" aria-label={t('set.studyLanguages.chooseDomain')}
                    className="min-w-0 flex-1 rounded-[10px] border border-[var(--border)] bg-[var(--bg-container)] px-2.5 py-2 text-sm">
                    <option value="">{t('set.studyLanguages.chooseDomain')}</option>
                    {catalog.filter((c) => !managing.ud.some((d) => d.domain_slug === c.slug)).map((c) => (
                      <option key={c.slug} value={c.slug}>{domainLabel(c.slug)}</option>
                    ))}
                  </select>
                  <button
                    onClick={(e) => {
                      const sel = e.currentTarget.parentElement.querySelector('select');
                      const slug = sel?.value;
                      if (!slug || managing.ud.some((d) => d.domain_slug === slug)) return;
                      const first = (catalog.find((c) => c.slug === slug)?.topics || [])[0];
                      if (!first) return;
                      mutateManaging((ud) => [...ud, { domain_slug: slug, topics: [first] }]);
                    }}
                    className="flex-none rounded-[10px] border border-[var(--border)] px-3 py-2 text-sm hover:border-[var(--text-tertiary)]">
                    {t('set.studyLanguages.addDomain')}
                  </button>
                </div>
              </fieldset>
            )}
            <button onClick={onAddStudyLanguage} className="w-fit rounded-lg bg-[var(--primary)] px-4 py-2 text-sm font-semibold text-[var(--on-primary)] transition-opacity hover:opacity-90">
              + {t('dash.addLanguage')}
            </button>
          </SettingsSection>
        )}

        {tab === 'lessons' && (
          <SettingsSection>
            <Toggle label={t('set.showTranslations')} hint={t('set.showTranslations.hint')} checked={!!prefs.showTranslations} onChange={(v) => setP('showTranslations', v)} />
            <div className="border-y border-[var(--border-secondary)] pb-4">
              <Choices label="set.speechRate" options={RATES} value={prefs.speechRate}
                onChange={x => { stopSpeaking(); setP('speechRate', x); }} />
              <div className="flex items-center gap-2">
                <BtnSecondary onClick={previewVoice} className="w-auto px-4">
                  {preview.loading ? <LoadingIndicator className="h-4 w-4" /> : preview.active ? t('set.speechVoice.stop') : t('set.speechVoice.preview')}
                </BtnSecondary>
                {preview.status && <span className="text-xs text-[var(--text-secondary)]">{preview.status}</span>}
              </div>
            </div>
            <details className="settings-details">
              <summary className="cursor-pointer py-2 text-sm font-medium">
                {t('set.lessonContent')} <span className="ms-2 text-xs text-[var(--text-secondary)]">{prefs.lessonSections.length}/{BUILDER_SECTIONS.length}</span>
              </summary>
              <div className="grid gap-4 pt-3">
                <div className="flex flex-wrap gap-2">
                  {BUILDER_PRESETS.map((preset) => (
                    <button key={preset.id} onClick={() => saveSections(preset.sections)}
                      className="rounded-lg border border-[var(--border)] px-3 py-1.5 text-sm hover:border-[var(--text-tertiary)]">
                      {t(`les.builder.preset.${preset.id}`)}
                    </button>
                  ))}
                </div>
                <div className="grid gap-x-6 sm:grid-cols-2">
                  {BUILDER_SECTIONS.map(section => {
                    const on = prefs.lessonSections.includes(section.key);
                    return (
                      <label key={section.key} className="flex cursor-pointer items-center justify-between gap-3 py-2 text-sm">
                        {t(section.tab)}
                        <input className="settings-switch" type="checkbox" checked={on} disabled={on && prefs.lessonSections.length === 1}
                          onChange={() => saveSections(on ? prefs.lessonSections.filter(k => k !== section.key) : [...prefs.lessonSections, section.key])} />
                      </label>
                    );
                  })}
                </div>
              </div>
            </details>
          </SettingsSection>
        )}

        {tab === 'data' && (
          <SettingsSection>
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-secondary)] py-4">
              <span className="grid gap-0.5">
                <span className="text-sm font-medium">{t('set.data.export')}</span>
                <span className="text-xs text-[var(--text-tertiary)]">{t('set.data.export.hint')}</span>
              </span>
              <BtnSecondary onClick={doExport} className="w-auto flex-none px-4">{busy ? '…' : t('set.data.export.btn')}</BtnSecondary>
            </div>
            <div className="border-b border-[var(--border-secondary)] pb-5">
              <BtnSecondary
                onClick={() => { stopSpeaking(); resetPrefs(); setPrefsState({ ...getPrefs() }); applyThemePrefs(); toast(t('set.resetDone')); }}
                className="w-auto flex-none px-4">
                {t('set.reset')}
              </BtnSecondary>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-4 py-4">
              <span className="grid gap-0.5">
                <span className="text-sm font-medium">{t('set.data.delete')}</span>
                <span className="text-xs text-[var(--text-tertiary)]">{t('set.data.delete.hint')}</span>
              </span>
              <BtnSecondary onClick={() => setDelOpen(!delOpen)} className="w-auto flex-none px-4 !border-[var(--danger-border)] !text-[var(--danger-text)]">{t('set.data.delete.btn')}</BtnSecondary>
            </div>
            {delOpen && (
              <div className="grid gap-2.5 rounded-xl border border-[var(--danger-border)] bg-[var(--danger-bg)] p-3.5">
                <p className="text-sm">{t('set.data.delete.body')}</p>
                <label className="grid gap-1.5 text-sm">
                  <span>{t('set.data.delete.typeEmail', { email: user.email || '' })}</span>
                  <input type="email" value={delEmail} onChange={(e) => setDelEmail(e.target.value)} placeholder={user.email || ''} autoComplete="off" spellCheck="false"
                    className="rounded-lg border border-[var(--border)] bg-[var(--bg-container)] px-3 py-2 text-sm outline-none placeholder:text-[var(--text-tertiary)]" />
                </label>
                <div className="flex gap-2">
                  <BtnSecondary onClick={() => { setDelOpen(false); setDelEmail(''); }} className="w-auto flex-none px-4">{t('set.data.delete.cancel')}</BtnSecondary>
                  <button onClick={doDelete} disabled={busy} className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-500 disabled:opacity-50">
                    {t('set.data.delete.go')}
                  </button>
                </div>
              </div>
            )}
          </SettingsSection>
        )}
      </div>
    </div>
  );
}
