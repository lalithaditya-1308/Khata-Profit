import { useNavigate } from 'react-router-dom';
import { LANGS, LANG_NAMES, useI18n } from '../i18n';
import { useAuth } from '../lib/auth';
import { Icon } from '../components/Icon';

export function Login() {
  const { t, lang, setLang } = useI18n();
  const { signIn } = useAuth();
  const navigate = useNavigate();

  const enter = (role: 'shopkeeper' | 'customer') => {
    signIn(role);
    navigate(role === 'shopkeeper' ? '/shopkeeper/dashboard' : '/customer/store', { replace: true });
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background px-4 py-10">
      <div className="card w-full max-w-md p-6 sm:p-8">
        <div className="mb-5 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary text-white">
              <Icon name="leaf" className="h-6 w-6" />
            </span>
            <div>
              <p className="text-lg font-extrabold leading-tight text-ink">KhataProfit</p>
              <p className="text-xs text-ink-muted">{t('app.tagline')}</p>
            </div>
          </div>
          <label className="flex items-center gap-1.5 text-xs text-ink-muted">
            <Icon name="globe" className="h-4 w-4" />
            <select
              aria-label={t('nav.language')}
              className="max-w-[116px] rounded-lg border border-border bg-field px-2 py-1.5 text-sm text-ink"
              value={lang}
              onChange={(e) => setLang(e.target.value as (typeof LANGS)[number])}
            >
              {LANGS.map((l) => (
                <option key={l} value={l}>
                  {LANG_NAMES[l]}
                </option>
              ))}
            </select>
          </label>
        </div>

        <h1 className="text-2xl font-bold leading-snug text-ink">{t('login.title')}</h1>
        <p className="mt-2 text-sm text-ink-muted">{t('login.subtitle')}</p>

        <div className="mt-6 space-y-3">
          <button type="button" className="btn-primary w-full !py-3.5 text-base" onClick={() => enter('shopkeeper')}>
            <Icon name="store" className="h-5 w-5" />
            {t('login.shopkeeper')}
          </button>
          <button type="button" className="btn-outline w-full !py-3.5 text-base" onClick={() => enter('customer')}>
            <Icon name="cart" className="h-5 w-5" />
            {t('login.customer')}
          </button>
        </div>

        <p className="mt-5 flex items-start gap-2 rounded-xl bg-background px-3 py-2.5 text-xs text-ink-muted">
          <Icon name="alert" className="mt-0.5 h-4 w-4 shrink-0" />
          {t('login.note')}
        </p>
      </div>
    </div>
  );
}
