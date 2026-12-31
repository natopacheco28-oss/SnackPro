import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Trash2, Save, RefreshCw } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { invoke } from '../api';
import { Btn, Card, SectionTitle, Field, Modal, inputCls } from '../components/ui';

export default function WaitersPage({ user, settings, refreshToken }: any) {
  const [tab, setTab] = useState<'waiters' | 'tables' | 'network' | 'comandas'>('waiters');
  const [waiters, setWaiters] = useState<any[]>([]);
  const [tables, setTables] = useState<any[]>([]);
  const [comandas, setComandas] = useState<any[]>([]);
  const [net, setNet] = useState<any>({ port: 5510, token: '1208' });
  const [localIp, setLocalIp] = useState('127.0.0.1');
  const [status, setStatus] = useState<any>(null);
  const [msg, setMsg] = useState('');
  const [wForm, setWForm] = useState<any>(null);
  const [tForm, setTForm] = useState<any>(null);
  const [chargeOpen, setChargeOpen] = useState<any>(null);
  const [pay, setPay] = useState('Efectivo');
  const [recv, setRecv] = useState('');

  const flash = (t: string) => { setMsg(t); window.setTimeout(() => setMsg(''), 2600); };

  const load = useCallback(async () => {
    try {
      setWaiters(await invoke('waiters:list').catch(() => []));
      setTables(await invoke('tables:list').catch(() => []));
      setComandas(await invoke('comandas:list', { exclude_delivered: true }).catch(() => []));
      setNet(await invoke('network:get').catch(() => ({ port: 5510, token: '1208' })));
      setLocalIp(await invoke('app:localIp').catch(() => '127.0.0.1'));
      setStatus(await invoke('network:status').catch(() => null));
    } catch { /* noop */ }
  }, []);
  useEffect(() => { load(); (async () => { try { const st = await invoke('network:status').catch(() => null); if (!st?.running) { await invoke('network:start').catch(() => null); setStatus(await invoke('network:status').catch(() => null)); } } catch { /* noop */ } })(); }, [load, refreshToken]);
  useEffect(() => { const id = window.setInterval(() => { load(); }, 5000); return () => window.clearInterval(id); }, [load]);

  async function saveWaiter() {
    try {
      await invoke('waiters:save', wForm);
      setWForm(null);
      await load();
      flash('Mesero guardado.');
    } catch (e: any) { flash(String(e?.message || e)); }
  }
  async function delWaiter(id: number) {
    if (!window.confirm('¿Desactivar este mesero?')) return;
    try { await invoke('waiters:delete', id); await load(); flash('Mesero desactivado.'); }
    catch (e: any) { flash(String(e?.message || e)); }
  }
  async function saveTable() {
    try {
      await invoke('tables:save', tForm);
      setTForm(null);
      await load();
      flash('Mesa guardada.');
    } catch (e: any) { flash(String(e?.message || e)); }
  }
  async function saveNet() {
    try {
      const r = await invoke('network:save', net);
      setNet(r);
      flash('Configuración de red guardada.');
    } catch (e: any) { flash(String(e?.message || e)); }
  }
  async function startServer() {
    try {
      const r = await invoke('network:start');
      setStatus(await invoke('network:status'));
      flash(r?.msg || 'Servidor iniciado.');
    } catch (e: any) { flash(String(e?.message || e)); }
  }
  async function stopServer() {
    try {
      await invoke('network:stop');
      setStatus(await invoke('network:status'));
      flash('Servidor detenido.');
    } catch (e: any) { flash(String(e?.message || e)); }
  }
  async function chargeComanda() {
    if (!chargeOpen) return;
    try {
      const r = await invoke('comandas:charge', chargeOpen.id, pay, parseFloat(recv || '0') || 0);
      setChargeOpen(null);
      await load();
      flash(`Comanda cobrada. Ticket ${r?.sale?.ticket || ''}`);
    } catch (e: any) { flash(String(e?.message || e)); }
  }
  async function changeComandaStatus(id: number, st: string) {
    try { await invoke('comandas:setStatus', id, st); await load(); }
    catch (e: any) { flash(String(e?.message || e)); }
  }

  const connUrl = `http://${localIp}:${net.port || 5510}`;
  const qrData = JSON.stringify({ ip: localIp, port: net.port || 5510, token: net.token || '1208', app: 'SnackPro' });

  return (
    <div className="flex h-full flex-col p-4 gap-3">
      <div className="flex items-center gap-2">
        <SectionTitle>Meseros y comandas</SectionTitle>
        <span className="flex-1" />
        {msg && <span className="rounded-full bg-success-muted px-3 py-1.5 text-xs font-extrabold text-status-success">{msg}</span>}
      </div>
      <div className="flex gap-1.5">
        {(['waiters', 'tables', 'network', 'comandas'] as const).map(t => (
          <button key={t} onClick={() => setTab(t)} className={`rounded-t-xl border px-4 py-2 text-[13px] font-extrabold cursor-pointer ${tab === t ? 'border-accent bg-accent-bg text-white' : 'border-border-control bg-muted text-primary hover:bg-tint-hover'}`}>
            {t === 'waiters' ? 'Meseros' : t === 'tables' ? 'Mesas' : t === 'network' ? 'Red y QR' : 'Comandas'}
          </button>
        ))}
      </div>
      <Card className="min-h-0 flex-1 overflow-auto p-4">
        {tab === 'waiters' && (
          <div>
            <div className="mb-3 flex gap-2">
              <Btn icon={<Plus size={16} />} onClick={() => setWForm({ name: '', role: 'mesero', pin: '' })}>Nuevo mesero</Btn>
            </div>
            <div className="overflow-auto rounded-lg border border-border">
              <table className="w-full border-collapse text-left text-[13px]">
                <thead><tr className="bg-muted">{['ID', 'Nombre', 'Rol', 'PIN', 'Activo', ''].map(h => <th key={h} className="px-2.5 py-2 text-[11px] font-bold tracking-wider text-secondary uppercase">{h}</th>)}</tr></thead>
                <tbody>
                  {waiters.length === 0 && <tr><td colSpan={6} className="px-3 py-8 text-center text-secondary">Sin meseros.</td></tr>}
                  {waiters.map(w => (
                    <tr key={w.id} className="border-b border-border bg-surface hover:bg-tint-hover">
                      <td className="px-2.5 py-2">{w.id}</td>
                      <td className="px-2.5 py-2 font-bold">{w.name}</td>
                      <td className="px-2.5 py-2">{w.role}</td>
                      <td className="px-2.5 py-2">{w.pin_hash ? 'Sí' : 'No'}</td>
                      <td className="px-2.5 py-2">{w.active ? 'Sí' : 'No'}</td>
                      <td className="px-2.5 py-2 flex gap-1">
                        <Btn size="sm" variant="secondary" icon={<Plus size={13} />} onClick={() => setWForm({ id: w.id, name: w.name, role: w.role, pin: '' })}>Editar</Btn>
                        <Btn size="sm" variant="danger" icon={<Trash2 size={13} />} onClick={() => delWaiter(w.id)}>Borrar</Btn>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
        {tab === 'tables' && (
          <div>
            <div className="mb-3 flex gap-2">
              <Btn icon={<Plus size={16} />} onClick={() => setTForm({ name: '', seats: 4 })}>Nueva mesa</Btn>
            </div>
            <div className="overflow-auto rounded-lg border border-border">
              <table className="w-full border-collapse text-left text-[13px]">
                <thead><tr className="bg-muted">{['ID', 'Nombre', 'Asientos', 'Activa', ''].map(h => <th key={h} className="px-2.5 py-2 text-[11px] font-bold tracking-wider text-secondary uppercase">{h}</th>)}</tr></thead>
                <tbody>
                  {tables.length === 0 && <tr><td colSpan={5} className="px-3 py-8 text-center text-secondary">Sin mesas.</td></tr>}
                  {tables.map(t => (
                    <tr key={t.id} className="border-b border-border bg-surface hover:bg-tint-hover">
                      <td className="px-2.5 py-2">{t.id}</td>
                      <td className="px-2.5 py-2 font-bold">{t.name}</td>
                      <td className="px-2.5 py-2">{t.seats}</td>
                      <td className="px-2.5 py-2">{t.active ? 'Sí' : 'No'}</td>
                      <td className="px-2.5 py-2"><Btn size="sm" variant="secondary" onClick={() => setTForm({ id: t.id, name: t.name, seats: t.seats, active: !!t.active })}>Editar</Btn></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
        {tab === 'network' && (
          <div className="max-w-[720px]">
            <SectionTitle>Conexión local (WiFi)</SectionTitle>
            <p className="mt-1 mb-4 text-[13px] text-secondary">Los meseros y cocina se conectan a esta caja mediante el mismo WiFi del negocio. Escanea el código QR con la app Android para vincular. El servidor TCP se inicia automáticamente al abrir la app; no es necesario iniciarlo manualmente.</p>
            <div className="grid gap-3">
              <Field label="Puerto TCP"><input type="number" className={inputCls} value={net.port} onChange={e => setNet((p: any) => ({ ...p, port: e.target.value }))} /></Field>
              <Field label="Token (PIN de red)"><input className={inputCls} value={net.token} onChange={e => setNet((p: any) => ({ ...p, token: e.target.value }))} /></Field>
            </div>
            <div className="mt-3 flex gap-2">
              <Btn icon={<Save size={16} />} onClick={saveNet}>Guardar</Btn>
              <Btn variant="secondary" icon={<RefreshCw size={16} />} onClick={startServer}>Iniciar servidor</Btn>
              <Btn variant="danger" onClick={stopServer}>Detener</Btn>
            </div>
            <div className="mt-2 text-[13px] text-secondary">Estado: {status?.running ? `En ejecución en puerto ${status.port}` : 'Detenido'} · IP local: {localIp}</div>
            <div className="mt-4 flex flex-col items-center gap-3 rounded-xl border border-border bg-muted p-4">
              <QRCodeSVG value={qrData} size={200} />
              <div className="text-[12px] font-mono text-primary break-all">{qrData}</div>
              <div className="text-[12px] text-secondary">URL: {connUrl}</div>
            </div>
          </div>
        )}
        {tab === 'comandas' && (
          <div>
            <div className="mb-3 flex gap-2">
              <Btn variant="secondary" icon={<RefreshCw size={16} />} onClick={load}>Actualizar</Btn>
            </div>
            <div className="overflow-auto rounded-lg border border-border">
              <table className="w-full border-collapse text-left text-[13px]">
                <thead><tr className="bg-muted">{['Folio', 'Mesa', 'Mesero', 'Estado', 'Total items', 'Acciones'].map(h => <th key={h} className="px-2.5 py-2 text-[11px] font-bold tracking-wider text-secondary uppercase">{h}</th>)}</tr></thead>
                <tbody>
                  {comandas.length === 0 && <tr><td colSpan={6} className="px-3 py-8 text-center text-secondary">Sin comandas activas.</td></tr>}
                  {comandas.map(c => (
                    <tr key={c.id} className="border-b border-border bg-surface hover:bg-tint-hover">
                      <td className="px-2.5 py-2 font-bold">{c.folio}</td>
                      <td className="px-2.5 py-2">{c.table_name || '-'}</td>
                      <td className="px-2.5 py-2">{c.waiter_id || '-'}</td>
                      <td className="px-2.5 py-2">{c.status}</td>
                      <td className="px-2.5 py-2">{(c.items || []).length}</td>
                      <td className="px-2.5 py-2 flex flex-wrap gap-1">
                        <Btn size="sm" variant="secondary" onClick={() => changeComandaStatus(c.id, 'en_preparacion')}>Prep.</Btn>
                        <Btn size="sm" variant="secondary" onClick={() => changeComandaStatus(c.id, 'lista')}>Lista</Btn>
                        <Btn size="sm" variant="success" onClick={() => setChargeOpen(c)}>Cobrar</Btn>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Card>

      {wForm && (
        <Modal title={wForm.id ? 'Editar mesero' : 'Nuevo mesero'} onClose={() => setWForm(null)}>
          <div className="grid gap-3">
            <Field label="Nombre"><input className={inputCls} value={wForm.name} onChange={e => setWForm((p: any) => ({ ...p, name: e.target.value }))} /></Field>
            <Field label="Rol"><select className={inputCls} value={wForm.role} onChange={e => setWForm((p: any) => ({ ...p, role: e.target.value }))}><option value="mesero">Mesero</option><option value="cocina">Cocina</option></select></Field>
            <Field label="PIN (dejar vacío para sin PIN)"><input type="password" className={inputCls} value={wForm.pin} onChange={e => setWForm((p: any) => ({ ...p, pin: e.target.value }))} /></Field>
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <Btn variant="secondary" onClick={() => setWForm(null)}>Cancelar</Btn>
            <Btn variant="success" onClick={saveWaiter}>Guardar</Btn>
          </div>
        </Modal>
      )}
      {tForm && (
        <Modal title={tForm.id ? 'Editar mesa' : 'Nueva mesa'} onClose={() => setTForm(null)}>
          <div className="grid gap-3">
            <Field label="Nombre"><input className={inputCls} value={tForm.name} onChange={e => setTForm((p: any) => ({ ...p, name: e.target.value }))} /></Field>
            <Field label="Asientos"><input type="number" className={inputCls} value={tForm.seats} onChange={e => setTForm((p: any) => ({ ...p, seats: e.target.value }))} /></Field>
            {tForm.id && <label className="flex items-center gap-2 text-[13px] font-bold text-primary"><input type="checkbox" checked={!!tForm.active} onChange={e => setTForm((p: any) => ({ ...p, active: e.target.checked }))} /> Activa</label>}
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <Btn variant="secondary" onClick={() => setTForm(null)}>Cancelar</Btn>
            <Btn variant="success" onClick={saveTable}>Guardar</Btn>
          </div>
        </Modal>
      )}
      {chargeOpen && (
        <Modal title={`Cobrar comanda ${chargeOpen.folio}`} onClose={() => setChargeOpen(null)}>
          <div className="grid gap-3">
            <Field label="Método de pago">
              <select className={inputCls} value={pay} onChange={e => setPay(e.target.value)}>
                <option>Efectivo</option><option>Tarjeta</option><option>Transferencia</option>
              </select>
            </Field>
            <Field label="Recibido"><input className={inputCls} value={recv} onChange={e => setRecv(e.target.value)} disabled={pay !== 'Efectivo'} /></Field>
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <Btn variant="secondary" onClick={() => setChargeOpen(null)}>Cancelar</Btn>
            <Btn variant="success" onClick={chargeComanda}>Cobrar</Btn>
          </div>
        </Modal>
      )}
    </div>
  );
}
