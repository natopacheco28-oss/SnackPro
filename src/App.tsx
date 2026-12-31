import React, { useCallback, useEffect, useState } from 'react';
import {
  LayoutDashboard, ShoppingCart, Package, Boxes, Truck, HandCoins, BarChart3, Settings, LogOut, Lock, Users, Bell,
} from 'lucide-react';
import { AppShell } from '@astryxdesign/core/AppShell';
import { SideNav, SideNavHeading, SideNavItem, SideNavSection } from '@astryxdesign/core/SideNav';
import { Heading } from '@astryxdesign/core/Heading';
import { Text } from '@astryxdesign/core/Text';
import { Button } from '@astryxdesign/core/Button';
import { invoke } from './api';
import { formatClockEs } from './lib';
import Login from './pages/Login';
import PosPage from './pages/Pos';
import WaitersPage from './pages/Waiters';
import ProductsPage from './pages/Products';
import { DashboardPage, InventoryPage, PurchasesPage, SuppliersPage, CashPage, ReportsPage } from './pages/Others';
import SettingsPage from './pages/SettingsPage';
import { MasterKeyPrompt, SecretPanel, UserAdmin } from './pages/SecretPanels';
import { Modal } from './components/ui';

type PageKey = 'dashboard' | 'pos' | 'products' | 'inventory' | 'purchases' | 'suppliers' | 'cash' | 'waiters' | 'reports' | 'settings';

const NAV: Array<{ key: PageKey; label: string; icon: any; sub: string; group: string }> = [
  { key: 'dashboard', label: 'Resumen', icon: LayoutDashboard, sub: 'Indicadores comerciales y alertas de operación', group: 'Operación' },
  { key: 'pos', label: 'Punto de venta', icon: ShoppingCart, sub: 'Busca productos, arma la venta actual y cobra con rapidez', group: 'Operación' },
  { key: 'products', label: 'Productos', icon: Package, sub: 'Catálogo de productos del negocio', group: 'Operación' },
  { key: 'inventory', label: 'Inventario', icon: Boxes, sub: 'Movimientos de entradas y salidas', group: 'Operación' },
  { key: 'purchases', label: 'Compras', icon: Truck, sub: 'Recepción de mercancía y proveedores', group: 'Administración' },
  { key: 'suppliers', label: 'Proveedores', icon: HandCoins, sub: 'Contactos de proveedores', group: 'Administración' },
  { key: 'cash', label: 'Caja', icon: Lock, sub: 'Apertura, movimientos y corte de caja', group: 'Administración' },
  { key: 'waiters', label: 'Meseros', icon: Users, sub: 'Meseros, mesas y comandas vinculadas por código QR', group: 'Administración' },
  { key: 'reports', label: 'Reportes', icon: BarChart3, sub: 'Ventas, exportación y cancelaciones', group: 'Administración' },
  { key: 'settings', label: 'Configuración', icon: Settings, sub: 'Negocio, ticket, impresora, impuestos y respaldos', group: 'Administración' },
];
const GROUPS = ['Operación', 'Administración'];

function roleLabel(role: string) {
  return ({ developer: 'Administrador', admin: 'Administrador', cashier: 'Cajero' } as any)[role] || role;
}

export default function App() {
  const [user, setUser] = useState<any>(null);
  const [page, setPage] = useState<PageKey>('dashboard');
  const [settings, setSettings] = useState<any>(null);
  const [editMode] = useState(true);
  const [refreshToken, setRefreshToken] = useState(0);
  const [checkoutSignal, setCheckoutSignal] = useState(0);
  const [masterState, setMasterState] = useState<any>(null); // null=cargando, {mode:'init'|'enter', purpose:'secret'|'users'} o false=cerrado
  const [secretOpen, setSecretOpen] = useState(false);
  const [usersOpen, setUsersOpen] = useState(false);
  const [configLogo, setConfigLogo] = useState('');
  const [aboutOpen, setAboutOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifs, setNotifs] = useState<any[]>([]);

  const loadNotifs = useCallback(async () => {
    try {
      const prods = await invoke('store:listProducts', '').catch(() => []);
      const low = (prods || []).filter((p: any) => Number(p.stock || 0) <= Number(p.min_stock || 0));
      const exp = await invoke('store:expiryAlerts', 30).catch(() => []);
      const items: any[] = [];
      for (const p of low) items.push({ type: 'stock', text: `Stock bajo: ${p.name} (${p.stock}/${p.min_stock})` });
      for (const e of (exp || [])) items.push({ type: 'expiry', text: `Caducidad: ${e.name} (${e.expiry_date}, ${e.days_left} días)` });
      setNotifs(items);
    } catch { /* noop */ }
  }, []);
  useEffect(() => { if (user) loadNotifs(); }, [user, refreshToken, loadNotifs]);

  const loadSettings = useCallback(async () => {
    try {
      const s = await invoke('settings:get');
      setSettings(s);
      const lp = s?.business?.logo_path || '';
      setConfigLogo(lp ? `file:///${String(lp).replaceAll('\\', '/')}` : '');
    } catch { /* noop */ }
  }, []);

  useEffect(() => { if (user) loadSettings(); }, [user, loadSettings]);

  const isSystemUser = !!user && (user.is_system || user.role === 'developer');

  const openUserAdmin = useCallback(() => {
    if (!isSystemUser) { window.alert('Esta función no está disponible.'); return; }
    (async () => {
      try {
        const st = await invoke('security:masterState');
        setMasterState({ mode: st?.initialized ? 'enter' : 'init', purpose: 'users' });
      } catch { setMasterState({ mode: 'enter', purpose: 'users' }); }
    })();
  }, [isSystemUser]);

  const askMaster = useCallback(async () => {
    if (!isSystemUser) { window.alert('Esta función no está disponible.'); return; }
    try {
      const st = await invoke('security:masterState');
      setMasterState({ mode: st?.initialized ? 'enter' : 'init', purpose: 'secret' });
    } catch { setMasterState({ mode: 'enter', purpose: 'secret' }); }
  }, [isSystemUser]);

  useEffect(() => {
    if (!user) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'm') { e.preventDefault(); openUserAdmin(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') { e.preventDefault(); askMaster(); }
      else if (e.key === 'F10' && !typing) { e.preventDefault(); setPage('pos'); setCheckoutSignal(n => n + 1); }
      else if (e.key === 'F5' && !typing) { e.preventDefault(); loadSettings(); setRefreshToken(n => n + 1); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [user, openUserAdmin, askMaster, loadSettings]);

  async function logout() {
    if (!window.confirm('¿Deseas cerrar sesión?')) return;
    try { await invoke('auth:logout'); } catch { /* noop */ }
    setUser(null);
    setPage('dashboard');
  }

  if (!user) {
    return <Login onLogin={(u) => setUser(u)} />;
  }

  const current = NAV.find(n => n.key === page)!;

  const logoSrc = configLogo || './assets/logo-snack-pro.svg';

  return (
    <>
    <AppShell
      height="fill"
      variant="surface"
      contentPadding={0}
      sideNav={(
        <SideNav
          header={(
            <SideNavHeading
              heading="SNACK PRO"
              subheading="Sistema punto de venta"
              icon={(
                <img
                  src={logoSrc}
                  alt="Snack Pro"
                  className="h-10 w-auto max-w-[160px] rounded-lg object-contain"
                  onError={(e: any) => { e.currentTarget.style.display = 'none'; }}
                />
              )}
            />
          )}
          footer={(
            <div className="flex flex-col gap-2 px-1 pb-1">
              <div className="rounded-lg border border-border bg-muted px-3 py-2">
                <div className="truncate text-[13px] font-semibold text-primary">{user.display_name || user.username}</div>
                <div className="text-xs text-secondary">{roleLabel(user.role)}</div>
              </div>
              <Button
                variant="ghost"
                size="sm"
                label="Cerrar sesión"
                icon={<LogOut size={16} />}
                onClick={logout}
                width="100%"
              />
            </div>
          )}
        >
          {GROUPS.map(group => (
            <SideNavSection key={group} title={group}>
              {NAV.filter(n => n.group === group).map(item => {
                const Icon = item.icon;
                return (
                  <SideNavItem
                    key={item.key}
                    label={item.label}
                    icon={<Icon size={18} />}
                    isSelected={page === item.key}
                    onClick={() => setPage(item.key)}
                  />
                );
              })}
            </SideNavSection>
          ))}
        </SideNav>
      )}
    >
      <div className="flex h-full min-h-0 flex-col">
        <header className="flex items-center gap-3 border-b border-border bg-surface px-5 py-3">
          <div className="min-w-0">
            <Heading level={1} className="truncate text-[22px] leading-tight">{current.label}</Heading>
            <Text type="supporting" color="secondary" display="block" maxLines={1}>{current.sub}</Text>
          </div>
          <span className="flex-1" />
          <div className="relative">
            <button onClick={() => setNotifOpen(o => !o)} className="relative rounded-full border border-border bg-surface px-3 py-2 text-primary hover:bg-tint-hover" title="Notificaciones">
              <Bell size={16} />
              {notifs.length > 0 && <span className="absolute -right-1 -top-1 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-error px-1 text-[10px] font-bold text-white">{notifs.length}</span>}
            </button>
            {notifOpen && (
              <div className="absolute right-0 top-12 z-40 w-80 rounded-xl border border-border bg-surface p-3 shadow-lg">
                <div className="mb-2 text-[13px] font-bold text-primary">Avisos del programa</div>
                {notifs.length === 0 ? <div className="text-[13px] text-secondary">Sin avisos.</div> : (
                  <div className="max-h-72 overflow-auto space-y-1">
                    {notifs.map((n, i) => <div key={i} className="rounded-lg bg-muted px-3 py-2 text-[12px] text-primary">{n.text}</div>)}
                  </div>
                )}
              </div>
            )}
          </div>
          <Clock />
        </header>

        <section className="min-h-0 flex-1 overflow-hidden">
          {page === 'dashboard' && <DashboardPage refreshToken={refreshToken} settings={settings} />}
          {page === 'pos' && (
            <PosPage user={user} settings={settings} refreshToken={refreshToken}
              checkoutSignal={checkoutSignal}
              onSaleDone={() => { setRefreshToken(n => n + 1); loadSettings(); }} />
          )}
          {page === 'products' && <ProductsPage user={user} refreshToken={refreshToken} />}
          {page === 'inventory' && <InventoryPage user={user} refreshToken={refreshToken} />}
          {page === 'purchases' && <PurchasesPage user={user} refreshToken={refreshToken} />}
          {page === 'suppliers' && <SuppliersPage user={user} refreshToken={refreshToken} />}
          {page === 'cash' && <CashPage refreshToken={refreshToken} />}
          {page === 'waiters' && <WaitersPage user={user} settings={settings} refreshToken={refreshToken} />}
          {page === 'reports' && <ReportsPage user={user} refreshToken={refreshToken} onChanged={() => setRefreshToken(n => n + 1)} />}
          {page === 'settings' && <SettingsPage onSettingsChanged={loadSettings} />}
        </section>
      </div>

      {masterState && (
        <MasterKeyPrompt
          mode={masterState.mode}
          onClose={() => setMasterState(null)}
          onOk={() => { const p = masterState?.purpose; setMasterState(null); if (p === 'users') setUsersOpen(true); else setSecretOpen(true); }}
        />
      )}
      {secretOpen && (
        <SecretPanel
          user={user}
          editMode={editMode}
          onToggleEdit={() => {}}
          onClose={() => setSecretOpen(false)}
          onOpenUsers={() => setUsersOpen(true)}
          onResetDone={() => { setRefreshToken(n => n + 1); loadSettings(); }}
        />
      )}
      {usersOpen && <UserAdmin onClose={() => setUsersOpen(false)} />}
    </AppShell>
      {aboutOpen && (
        <Modal title="Acerca de Snack Pro" onClose={() => setAboutOpen(false)}>
          <div className="flex flex-col items-center gap-3 py-2 text-center">
            <img src="./assets/logo-snack-pro.svg" alt="Snack Pro" className="h-16 w-auto object-contain" />
            <Heading level={2}>Snack Pro</Heading>
            <Text color="secondary">Sistema punto de venta</Text>
            <Text size="sm" color="secondary">Versi�n 1.0.3</Text>
          </div>
        </Modal>
      )}
    </>
  );
}

function Clock() {
  const [clock, setClock] = React.useState(formatClockEs());
  React.useEffect(() => {
    const t = window.setInterval(() => setClock(formatClockEs()), 1000);
    return () => window.clearInterval(t);
  }, []);
  return (
    <span className="rounded-full border border-[#DCE5F0] bg-[#F8FAFC] px-3.5 py-2 text-[13px] font-extrabold whitespace-nowrap text-[#0F1E33]">
      {clock}
    </span>
  );
}
