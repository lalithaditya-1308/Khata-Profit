import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { LANGS, LANG_NAMES, useI18n } from '../i18n';
import { useAuth } from '../lib/auth';
import { useShop } from '../data/store';
import type { Lang } from '../types';
import { Icon, type IconName } from '../components/Icon';
import { AgentPanel } from '../components/AgentPanel';

interface NavItem {
  to: string;
  key: string;
  icon: IconName;
}

// Each page shows the thing its name says.
const NAV: NavItem[] = [
  { to: '/shopkeeper/dashboard', key: 'nav.dashboard', icon: 'home' },
  { to: '/shopkeeper/products', key: 'nav.products', icon: 'box' },
  { to: '/shopkeeper/sales', key: 'nav.sales', icon: 'receipt' },
  { to: '/shopkeeper/purchases', key: 'nav.purchases', icon: 'cart' },
  { to: '/shopkeeper/expenses', key: 'nav.expenses', icon: 'wallet' },
  { to: '/shopkeeper/orders', key: 'nav.orders', icon: 'clipboard' },
  { to: '/shopkeeper/settings', key: 'nav.settings', icon: 'gear' },
];

const MORE_ITEMS = NAV.filter((n) =>
  ['/shopkeeper/purchases', '/shopkeeper/expenses', '/shopkeeper/orders', '/shopkeeper/settings'].includes(n.to),
);

export function ShopLayout() {
  const { t, lang, setLang } = useI18n();
  const { session, signOut } = useAuth();
  const { state } = useShop();
  const navigate = useNavigate();
  const [agentOpen, setAgentOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  const linkCls = ({ isActive }: { isActive: boolean }) =>
    `flex min-h-[44px] items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors ${
      isActive ? 'bg-accent text-white shadow-sm' : 'text-white/75 font-medium hover:bg-white/10 hover:text-white'
    }`;

  const tabCls = ({ isActive }: { isActive: boolean }) =>
    `flex min-h-[60px] flex-col items-center justify-center gap-1 px-1 text-[11px] font-medium ${
      isActive ? 'text-primary' : 'text-ink-muted'
    }`;

  const go = (to: string) => {
    setMoreOpen(false);
    navigate(to);
  };

  return (
    <div className="min-h-screen bg-background">
      {/* Laptop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-56 flex-col bg-gradient-to-b from-sidebar to-sidebar-hover text-white lg:flex print:hidden">
        <div className="flex items-center gap-2.5 px-5 pb-3 pt-5">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15">
            <Icon name="leaf" className="h-6 w-6" />
          </span>
          <div>
            <p className="text-base font-extrabold leading-tight">KhataProfit</p>
            <p className="text-[11px] text-white/70">{t('app.tagline')}</p>
          </div>
        </div>
        <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 py-2" aria-label="Main">
          {NAV.map((item) => (
            <NavLink key={item.to} to={item.to} className={linkCls}>
              <Icon name={item.icon} className="h-5 w-5 shrink-0" />
              {t(item.key)}
            </NavLink>
          ))}
        </nav>
        <div className="m-3 rounded-xl bg-white/10 p-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-accent text-sm font-bold text-white">
              {(session?.name ?? 'R').slice(0, 1)}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{session?.name}</p>
              <p className="text-xs text-white/70">{t('role.shopkeeper')}</p>
            </div>
          </div>
          <button
            type="button"
            className="mt-2 flex min-h-[40px] w-full items-center gap-2 rounded-lg px-2 text-sm text-white/80 hover:bg-white/10 hover:text-white"
            onClick={() => {
              signOut();
              navigate('/login', { replace: true });
            }}
          >
            <Icon name="logout" className="h-4 w-4" />
            {t('nav.signOut')}
          </button>
        </div>
      </aside>

      {/* Top bar */}
      <header className="sticky top-0 z-30 border-b border-border bg-background/95 backdrop-blur lg:ml-56 print:hidden">
        <div className="flex items-center justify-between gap-2 px-4 py-3 sm:px-6 lg:px-8">
          <button
            type="button"
            className="flex min-w-0 items-center gap-2 rounded-xl border border-border bg-surface px-3 py-2 text-left"
            onClick={() => navigate('/shopkeeper/settings')}
            title={t('nav.settings')}
          >
            <Icon name="store" className="h-5 w-5 shrink-0 text-primary" />
            <span className="max-w-[130px] truncate text-sm font-semibold text-ink sm:max-w-[240px]">
              {state.settings.name}
            </span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              className={`${agentOpen ? 'btn-danger' : 'btn-primary'} !px-3 sm:!px-4`}
              onClick={() => setAgentOpen((v) => !v)}
              aria-pressed={agentOpen}
              title={agentOpen ? t('agent.voiceOn') : t('agent.title')}
            >
              <Icon name={agentOpen ? 'stop' : 'mic'} className="h-5 w-5" />
              {agentOpen && <span className="h-2 w-2 animate-pulse rounded-full bg-white" />}
              <span className="hidden sm:inline">{agentOpen ? t('agent.voiceOn') : t('agent.title')}</span>
            </button>

            <label className="flex items-center gap-1 rounded-xl border border-border bg-surface px-2 py-1.5">
              <Icon name="globe" className="h-4 w-4 shrink-0 text-ink-muted" />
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
          </div>
        </div>
      </header>

      {/* Main content */}
      <main className="px-4 py-5 pb-28 sm:px-6 lg:ml-56 lg:px-8 lg:pb-10 lg:pt-7 print:m-0 print:p-0">
        <Outlet />
      </main>

      {/* Phone bottom tabs and More sheet */}
      <nav
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden print:hidden"
        aria-label="Main"
      >
        <NavLink to="/shopkeeper/dashboard" className={tabCls}>
          <Icon name="home" className="h-5 w-5" />
          {t('nav.dashboard')}
        </NavLink>
        <NavLink to="/shopkeeper/products" className={tabCls}>
          <Icon name="box" className="h-5 w-5" />
          {t('nav.products')}
        </NavLink>
        <button
          type="button"
          className={`flex min-h-[60px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
            agentOpen ? 'text-danger' : 'text-primary'
          }`}
          onClick={() => setAgentOpen((v) => !v)}
          aria-pressed={agentOpen}
        >
          <span
            className={`relative flex h-9 w-9 items-center justify-center rounded-full text-white shadow ${
              agentOpen ? 'bg-danger' : 'bg-primary'
            }`}
          >
            <Icon name={agentOpen ? 'stop' : 'mic'} className="h-5 w-5" />
            {agentOpen && (
              <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 animate-pulse rounded-full border-2 border-surface bg-danger" />
            )}
          </span>
          {agentOpen ? t('agent.voiceOn') : t('agent.title')}
        </button>
        <NavLink to="/shopkeeper/sales" className={tabCls}>
          <Icon name="receipt" className="h-5 w-5" />
          {t('nav.sales')}
        </NavLink>
        <button
          type="button"
          className="flex min-h-[60px] flex-col items-center justify-center gap-1 px-1 text-[11px] font-medium text-ink-muted"
          onClick={() => setMoreOpen(true)}
        >
          <Icon name="menu" className="h-5 w-5" />
          {t('nav.more')}
        </button>
      </nav>

      {moreOpen && (
        <div className="fixed inset-0 z-50 flex items-end bg-ink/35 lg:hidden print:hidden" onClick={() => setMoreOpen(false)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t('nav.more')}
            className="w-full rounded-t-2xl bg-surface p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <p className="text-base font-bold text-ink">{t('nav.more')}</p>
              <button type="button" className="btn-ghost !min-h-[40px] !px-2" onClick={() => setMoreOpen(false)} aria-label={t('common.close')}>
                <Icon name="close" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {MORE_ITEMS.map((item) => (
                <button
                  key={item.to}
                  type="button"
                  className="flex min-h-[52px] items-center gap-2 rounded-xl border border-border bg-background px-3 text-sm font-medium text-ink hover:bg-surface"
                  onClick={() => go(item.to)}
                >
                  <Icon name={item.icon} className="h-5 w-5 text-primary" />
                  {t(item.key)}
                </button>
              ))}
            </div>
            <div className="mt-3 flex items-center justify-between rounded-xl bg-background px-3 py-2.5">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-accent text-sm font-bold text-white">
                  {(session?.name ?? 'R').slice(0, 1)}
                </span>
                <div>
                  <p className="text-sm font-semibold text-ink">{session?.name}</p>
                  <p className="text-xs text-ink-muted">{t('role.shopkeeper')}</p>
                </div>
              </div>
              <button
                type="button"
                className="btn-outline btn-sm"
                onClick={() => {
                  setMoreOpen(false);
                  signOut();
                  navigate('/login', { replace: true });
                }}
              >
                <Icon name="logout" className="h-4 w-4" />
                {t('nav.signOut')}
              </button>
            </div>
          </div>
        </div>
      )}

      <AgentPanel open={agentOpen} onOpen={() => setAgentOpen(true)} onClose={() => setAgentOpen(false)} />
    </div>
  );
}
