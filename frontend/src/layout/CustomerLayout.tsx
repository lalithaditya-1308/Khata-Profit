import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { LANGS, LANG_NAMES, useI18n } from '../i18n';
import { useAuth } from '../lib/auth';
import { useShop } from '../data/store';
import type { Lang } from '../types';
import { Icon } from '../components/Icon';

export function CustomerLayout() {
  const { t, lang, setLang } = useI18n();
  const { session, signOut } = useAuth();
  const { state } = useShop();
  const navigate = useNavigate();

  const tabCls = ({ isActive }: { isActive: boolean }) =>
    `flex min-h-[44px] items-center gap-2 rounded-xl px-3.5 text-sm font-semibold transition-colors ${
      isActive ? 'bg-primary text-white' : 'bg-surface text-ink-muted hover:text-ink'
    }`;

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-30 border-b border-border bg-background/95 backdrop-blur">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-2 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary text-white">
              <Icon name="store" className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-ink">{state.settings.name}</p>
              <p className="text-[11px] text-ink-muted">{session?.name}</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <label className="flex items-center gap-1 rounded-xl border border-border bg-surface px-2 py-1.5">
              <Icon name="globe" className="h-4 w-4 text-ink-muted" />
              <select
                aria-label={t('nav.language')}
                className="min-h-[34px] max-w-[116px] bg-transparent text-sm font-medium text-ink focus:outline-none"
                value={lang}
                onChange={(e) => setLang(e.target.value as Lang)}
              >
                {LANGS.map((l) => (
                  <option key={l} value={l}>
                    {LANG_NAMES[l]}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="btn-ghost !min-h-[44px] !px-2.5"
              aria-label={t('nav.signOut')}
              onClick={() => {
                signOut();
                navigate('/login', { replace: true });
              }}
            >
              <Icon name="logout" className="h-5 w-5" />
            </button>
          </div>
        </div>
        <div className="mx-auto flex max-w-4xl gap-2 px-4 pb-3">
          <NavLink to="/customer/store" className={tabCls}>
            <Icon name="store" className="h-4 w-4" />
            {t('nav.store')}
          </NavLink>
          <NavLink to="/customer/orders" className={tabCls}>
            <Icon name="clipboard" className="h-4 w-4" />
            {t('nav.myOrders')}
          </NavLink>
        </div>
      </header>
      <main className="mx-auto max-w-4xl px-4 py-5 pb-12">
        <Outlet />
      </main>
    </div>
  );
}
