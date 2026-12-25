import { useEffect, useState } from 'react';
import { LANGS, LANG_NAMES, useI18n } from '../../i18n';
import { useShop } from '../../data/store';
import { useTheme, type Theme } from '../../lib/theme';
import { useVoice } from '../../lib/voice';
import { VOICE_LANGUAGES } from '../../lib/languages';
import type { Lang } from '../../types';
import { Icon } from '../../components/Icon';
import { PageHeader } from '../../components/ui';

export function Settings() {
  const { t, setLang } = useI18n();
  const { theme, setTheme } = useTheme();
  const voice = useVoice();
  const { state, updateSettings, resetDemo } = useShop();
  const s = state.settings;
  const [name, setName] = useState(s.name);
  const [phone, setPhone] = useState(s.phone);
  const [address, setAddress] = useState(s.address);
  const [deliveryEnabled, setDeliveryEnabled] = useState(s.deliveryEnabled);
  const [deliveryFee, setDeliveryFee] = useState(String(s.deliveryFeePaise / 100));
  const [threshold, setThreshold] = useState(String(s.defaultLowStockThreshold));
  const [preferred, setPreferred] = useState<Lang>(s.preferredLanguage);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [resetMsg, setResetMsg] = useState(false);

  // A voice order can change the store details. Show the new values in the boxes.
  useEffect(() => {
    setName(s.name);
    setPhone(s.phone);
    setAddress(s.address);
    setDeliveryEnabled(s.deliveryEnabled);
    setDeliveryFee(String(s.deliveryFeePaise / 100));
    setThreshold(String(s.defaultLowStockThreshold));
    setPreferred(s.preferredLanguage);
  }, [
    s.name,
    s.phone,
    s.address,
    s.deliveryEnabled,
    s.deliveryFeePaise,
    s.defaultLowStockThreshold,
    s.preferredLanguage,
  ]);

  const save = () => {
    const fee = Number(deliveryFee);
    const thr = Number(threshold);
    if (!name.trim() || !Number.isFinite(fee) || fee < 0 || !Number.isFinite(thr) || thr < 0) {
      setError(t('err.fields'));
      return;
    }
    updateSettings({
      name: name.trim(),
      phone: phone.trim(),
      address: address.trim(),
      deliveryEnabled,
      deliveryFeePaise: Math.round(fee * 100),
      defaultLowStockThreshold: thr,
      preferredLanguage: preferred,
    });
    setLang(preferred);
    setError(null);
    setSaved(true);
    window.setTimeout(() => setSaved(false), 2500);
  };

  const toggleVoiceLang = (code: string) => {
    const has = voice.langs.includes(code);
    voice.setLangs(has ? voice.langs.filter((l) => l !== code) : [...voice.langs, code]);
  };

  const themeBtn = (value: Theme, label: string, icon: 'sun' | 'moon') => (
    <button
      type="button"
      aria-pressed={theme === value}
      onClick={() => setTheme(value)}
      className={`flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl border px-3 text-sm font-semibold transition-colors ${
        theme === value
          ? 'border-primary bg-primary/10 text-primary'
          : 'border-border bg-field text-ink-muted hover:text-ink'
      }`}
    >
      <Icon name={icon} className="h-5 w-5" />
      {label}
    </button>
  );

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={t('settings.title')} subtitle={t('settings.subtitle')} />

      {saved && <p className="mb-3 rounded-xl bg-success/10 px-3 py-2 text-sm font-medium text-success">{t('settings.saved')}</p>}
      {resetMsg && <p className="mb-3 rounded-xl bg-success/10 px-3 py-2 text-sm font-medium text-success">{t('settings.resetDone')}</p>}

      {/* Store details */}
      <section className="card space-y-3 p-4 sm:p-5">
        <div>
          <label className="label" htmlFor="s-name">{t('settings.storeName')}</label>
          <input id="s-name" className="input" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="s-phone">{t('settings.phone')}</label>
            <input id="s-phone" className="input" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="s-fee">{t('settings.deliveryFee')}</label>
            <input id="s-fee" className="input" inputMode="decimal" value={deliveryFee} onChange={(e) => setDeliveryFee(e.target.value)} />
          </div>
        </div>
        <div>
          <label className="label" htmlFor="s-addr">{t('settings.address')}</label>
          <textarea id="s-addr" className="input min-h-[72px]" value={address} onChange={(e) => setAddress(e.target.value)} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="s-thr">{t('settings.lowStockThreshold')}</label>
            <input id="s-thr" className="input" inputMode="decimal" value={threshold} onChange={(e) => setThreshold(e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="s-lang">{t('settings.language')}</label>
            <select id="s-lang" className="input" value={preferred} onChange={(e) => setPreferred(e.target.value)}>
              {LANGS.map((l) => (
                <option key={l} value={l}>
                  {LANG_NAMES[l]}
                </option>
              ))}
            </select>
          </div>
        </div>
        <label className="flex min-h-[44px] items-center gap-2 text-sm font-medium text-ink">
          <input
            type="checkbox"
            className="h-4 w-4"
            style={{ accentColor: 'rgb(var(--c-primary))' }}
            checked={deliveryEnabled}
            onChange={(e) => setDeliveryEnabled(e.target.checked)}
          />
          {t('settings.deliveryEnabled')}
        </label>
        {error && <p className="text-sm font-medium text-danger">{error}</p>}
        <button type="button" className="btn-primary w-full sm:w-auto" onClick={save}>
          <Icon name="check" className="h-4 w-4" />
          {t('common.save')}
        </button>
      </section>

      {/* Appearance */}
      <section className="card mt-4 p-4 sm:p-5">
        <h2 className="section-title">{t('settings.appearance')}</h2>
        <p className="mb-3 mt-0.5 text-sm text-ink-muted">{t('settings.appearanceHint')}</p>
        <div className="flex gap-2">
          {themeBtn('light', t('settings.themeLight'), 'sun')}
          {themeBtn('dark', t('settings.themeDark'), 'moon')}
        </div>
      </section>

      {/* Voice input */}
      <section className="card mt-4 p-4 sm:p-5">
        <h2 className="section-title">{t('settings.voice')}</h2>
        <p className="mb-3 mt-0.5 text-sm text-ink-muted">{t('settings.voiceHint')}</p>

        <div className="grid gap-2 sm:grid-cols-3">
          {(
            [
              ['browser', t('settings.voiceBrowser')],
              ['wispr', t('settings.voiceWispr')],
              ['ai', t('settings.voiceAi')],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={voice.engine === id}
              onClick={() => voice.setEngine(id)}
              className={`min-h-[48px] rounded-xl border px-3 text-left text-sm font-semibold transition-colors ${
                voice.engine === id
                  ? 'border-primary bg-primary/10 text-primary'
                  : 'border-border bg-field text-ink-muted hover:text-ink'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="mt-2 text-xs text-ink-muted">
          {voice.engine === 'wispr'
            ? t('settings.voiceWisprHint')
            : voice.engine === 'ai'
              ? t('settings.voiceAiHint')
              : t('settings.voiceBrowserHint')}
        </p>

        {voice.engine === 'ai' && (
          <div className="mt-3 space-y-3">
            <div>
              <label className="label" htmlFor="s-ai-key">{t('settings.aiKey')}</label>
              <input
                id="s-ai-key"
                className="input"
                type="password"
                autoComplete="off"
                value={voice.aiKey}
                onChange={(e) => voice.setAiKey(e.target.value)}
              />
              <p className="mt-1 text-[11px] text-ink-muted">{t('settings.aiKeyHint')}</p>
            </div>
            <div>
              <label className="label" htmlFor="s-ai-url">{t('settings.aiBaseUrl')}</label>
              <input
                id="s-ai-url"
                className="input"
                autoComplete="off"
                value={voice.aiBaseUrl}
                onChange={(e) => voice.setAiBaseUrl(e.target.value)}
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="s-ai-model">{t('settings.aiModel')}</label>
                <input
                  id="s-ai-model"
                  className="input"
                  autoComplete="off"
                  value={voice.aiModel}
                  onChange={(e) => voice.setAiModel(e.target.value)}
                />
              </div>
              <div>
                <label className="label" htmlFor="s-ai-stt">{t('settings.aiSttModel')}</label>
                <input
                  id="s-ai-stt"
                  className="input"
                  autoComplete="off"
                  value={voice.aiSttModel}
                  onChange={(e) => voice.setAiSttModel(e.target.value)}
                />
              </div>
            </div>
          </div>
        )}

        {voice.engine === 'wispr' && (
          <div className="mt-3">
            <label className="label" htmlFor="s-wispr-key">{t('settings.wisprKey')}</label>
            <input
              id="s-wispr-key"
              className="input"
              type="password"
              autoComplete="off"
              value={voice.wisprKey}
              onChange={(e) => voice.setWisprKey(e.target.value)}
            />
            <p className="mt-1 text-[11px] text-ink-muted">{t('settings.wisprKeyHint')}</p>
          </div>
        )}

        <div className="mt-4">
          <p className="mb-1 text-sm font-medium text-ink-muted">{t('settings.voiceLangs')}</p>
          <p className="mb-2 text-[11px] text-ink-muted">{t('settings.voiceLangsHint')}</p>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              aria-pressed={voice.langs.length === 0}
              onClick={() => voice.setLangs([])}
              className={`chip border ${
                voice.langs.length === 0
                  ? 'border-primary bg-primary/10 text-primary'
                  : 'border-border bg-field text-ink-muted hover:text-ink'
              }`}
            >
              {t('settings.voiceAuto')}
            </button>
            {VOICE_LANGUAGES.map((l) => {
              const on = voice.langs.includes(l.code);
              return (
                <button
                  key={l.code}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggleVoiceLang(l.code)}
                  className={`chip border ${
                    on
                      ? 'border-primary bg-primary/10 text-primary'
                      : 'border-border bg-field text-ink-muted hover:text-ink'
                  }`}
                >
                  {l.name}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      <div className="card mt-4 flex flex-wrap items-center justify-between gap-3 p-4">
        <button
          type="button"
          className="btn-outline text-danger"
          onClick={() => {
            if (window.confirm(t('settings.resetConfirm'))) {
              resetDemo();
              setResetMsg(true);
              window.setTimeout(() => setResetMsg(false), 2500);
            }
          }}
        >
          <Icon name="trash" className="h-4 w-4" />
          {t('settings.reset')}
        </button>
      </div>
    </div>
  );
}
