import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ShoppingCart, Plus, Minus, Trash2, X, Printer, Banknote, Search } from 'lucide-react';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@astryxdesign/core/Button';
import { invoke } from '../api';
import { money, num, categoryColor } from '../lib';
import { Card, SectionTitle, Btn, Modal } from '../components/ui';

interface CartItem { id: number; name: string; price: number; quantity: number; stock: number; }

export default function PosPage({ user, settings, refreshToken, onSaleDone, checkoutSignal }: any) {
  const [search, setSearch] = useState('');
  const [allProducts, setAllProducts] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [category, setCategory] = useState('Todos');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [selected, setSelected] = useState(0);
  const [payment, setPayment] = useState('Efectivo');
  const [received, setReceived] = useState('');
  const [discount, setDiscount] = useState('');
  const [msg, setMsg] = useState('');
  const [ticket, setTicket] = useState<any>(null);
  const [printing, setPrinting] = useState(false);
  const [busy, setBusy] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const receivedRef = useRef<HTMLInputElement>(null);
  const busyRef = useRef(false);
  const cartRef = useRef<CartItem[]>([]);
  cartRef.current = cart;

  const taxCfg = settings?.tax || {};
  const subtotal = cart.reduce((s, x) => s + x.price * x.quantity, 0);
  const discNum = Math.min(Math.max(0, parseFloat(discount || '0') || 0), subtotal);
  const taxable = Math.max(0, subtotal - discNum);
  const taxRate = taxCfg.enabled ? Number(taxCfg.rate || 0) / 100 : 0;
  let tax = 0;
  let total = taxable;
  if (taxCfg.enabled && taxRate > 0) {
    if (taxCfg.included_in_price !== false) { tax = taxable - taxable / (1 + taxRate); total = taxable; }
    else { tax = taxable * taxRate; total = taxable + tax; }
  }
  total = Math.round(total * 100) / 100;
  tax = Math.round(tax * 100) / 100;
  const recvNum = parseFloat(received || '0') || 0;
  const change = payment === 'Efectivo' ? Math.max(0, recvNum - total) : 0;

  const loadAll = useCallback(async () => {
    const all = await invoke('store:listProducts', '').catch(() => []);
    setAllProducts(all || []);
  }, []);
  const loadSearch = useCallback(async (term: string) => {
    const termList = await invoke('store:listProducts', term.trim()).catch(() => []);
    setProducts(termList || []);
  }, []);

  useEffect(() => { loadAll().catch(() => {}); }, [refreshToken, loadAll]);
  // Búsqueda con debounce para no consultar la BD en cada tecla.
  useEffect(() => {
    const t = window.setTimeout(() => { loadSearch(search).catch(() => {}); }, 220);
    return () => window.clearTimeout(t);
  }, [search, refreshToken, loadSearch]);

  useEffect(() => { searchRef.current?.focus(); }, []);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const p of allProducts) { const c = String(p.category || 'General').trim(); if (c) set.add(c); }
    return ['Todos', ...[...set].sort()];
  }, [allProducts]);

  useEffect(() => {
    if (!categories.includes(category)) setCategory('Todos');
  }, [categories, category]);

  const visible = useMemo(() => {
    if (category === 'Todos') return products;
    return products.filter(p => String(p.category || 'General').trim() === category);
  }, [products, category]);

  function addToCart(p: any) {
    setMsg('');
    setCart(prev => {
      const found = prev.find(x => x.id === p.id);
      if (found) {
        if (found.quantity + 1 > Number(p.stock)) { setMsg('No hay existencia suficiente.'); return prev; }
        return prev.map(x => x.id === p.id ? { ...x, quantity: x.quantity + 1 } : x);
      }
      if (Number(p.stock) <= 0) { setMsg('Producto sin existencia.'); return prev; }
      return [...prev, { id: p.id, name: p.name, price: Number(p.price), quantity: 1, stock: Number(p.stock) }];
    });
  }

  function barcodeEnter() {
    const term = search.trim();
    if (!term) return;
    const exact = products.find(p => String(p.barcode || '').toLowerCase() === term.toLowerCase() || String(p.sku || '').toLowerCase() === term.toLowerCase());
    const pick = exact || (products.length === 1 ? products[0] : null);
    if (pick) { addToCart(pick); setSearch(''); }
  }

  function incSelected() {
    const x = cart[selected];
    if (!x) return;
    if (x.quantity + 1 > x.stock) { setMsg('No hay existencia suficiente.'); return; }
    setCart(cart.map((c, i) => i === selected ? { ...c, quantity: c.quantity + 1 } : c));
  }
  function decSelected() {
    const x = cart[selected];
    if (!x) return;
    if (x.quantity > 1) setCart(cart.map((c, i) => i === selected ? { ...c, quantity: c.quantity - 1 } : c));
    else setCart(cart.filter((_, i) => i !== selected));
  }
  function removeSelected() {
    if (selected < 0 || selected >= cart.length) return;
    setCart(cart.filter((_, i) => i !== selected));
    setSelected(0);
  }
  function clearCart() { setCart([]); setDiscount(''); setReceived(''); setSelected(0); }

  const doCheckout = useCallback(async () => {
    if (busyRef.current) return;
    if (!cartRef.current.length) { setMsg('Agrega productos al carrito.'); return; }
    const recv = payment === 'Efectivo' ? (parseFloat(received || '0') || 0) : total;
    if (payment === 'Efectivo' && recv < total) {
      setMsg(`Escribe el efectivo recibido. Debe cubrir el total de ${money(total)}.`);
      receivedRef.current?.focus();
      return;
    }
    busyRef.current = true;
    setBusy(true);
    try {
      const taxRateVal = taxCfg.enabled ? Number(taxCfg.rate || 0) / 100 : 0;
      const res = await invoke('store:checkout', cartRef.current, {
        payment, received: recv, customer: null, discount: discNum,
        taxRate: taxRateVal, taxIncluded: taxCfg.included_in_price !== false, notes: '',
      });
      const freshSettings = await invoke('settings:get').catch(() => settings);
      const text = res.sale ? await invoke('ticket:build', {
        business: freshSettings?.business || settings?.business || {}, sale: res.sale, items: res.items || [],
        cashier: user?.display_name || user?.username || '', customer: '', settings: freshSettings || settings,
      }) : '';
      setTicket({ ...res, text });
      clearCart();
      onSaleDone?.();
      // Abrir el cajón en efectivo si está activado en Configuración.
      if (res.sale?.payment_method === 'Efectivo' && settings?.printer?.open_cash_drawer) {
        await invoke('printer:openDrawer').catch(() => null);
      }
      // Auto-imprimir si está configurado y hay impresora.
      const printSettingsRaw = freshSettings || settings;
      const logoPath = String(printSettingsRaw?.business?.logo_path || '').trim();
      const printSettings = { ...printSettingsRaw, printer: { ...(printSettingsRaw?.printer || {}), print_logo: logoPath ? true : printSettingsRaw?.printer?.print_logo } };
      const pr = printSettings?.printer || {};
      if (pr.auto_print && text) {
        busyRef.current = false;
        setBusy(false);
        setPrinting(true);
        try {
          const r = await invoke('printer:print', { text, settings: printSettings });
          if (r && !r.ok) setMsg(String(r.msg || 'La venta se guardó, pero el ticket no se pudo imprimir.'));
        } catch (e: any) {
          setMsg(`La venta se guardó, pero el ticket no se pudo imprimir: ${e?.message || e}`);
        }
        finally { setPrinting(false); }
      }
    } catch (e: any) {
      setMsg(String(e?.message || e));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [payment, received, total, discNum, taxCfg, settings, user, onSaleDone]);

  useEffect(() => {
    if (checkoutSignal && checkoutSignal > 0) doCheckout();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checkoutSignal]);

  async function openDrawer() {
    setMsg('');
    try {
      const r = await invoke('printer:openDrawer');
      if (r && !r.ok) setMsg(String(r.msg || 'No se pudo abrir el cajón.'));
    } catch (e: any) { setMsg(`No se pudo abrir el cajón: ${e?.message || e}`); }
  }

  async function printCurrentTicket() {
    if (!ticket?.text) return;
    setPrinting(true);
    const printSettingsRaw = await invoke('settings:get').catch(() => settings);
    const logoPath2 = String(printSettingsRaw?.business?.logo_path || '').trim();
    const printSettings = { ...(printSettingsRaw || settings), printer: { ...((printSettingsRaw || settings)?.printer || {}), print_logo: logoPath2 ? true : (printSettingsRaw || settings)?.printer?.print_logo } };
    try {
      const r = await invoke('printer:print', { text: ticket.text, settings: printSettings });
      if (r && !r.ok) window.alert(r.msg || 'No se pudo imprimir el ticket.');
    } catch (e: any) { window.alert(String(e?.message || e)); }
    finally { setPrinting(false); }
  }

  const countArticles = cart.reduce((s, x) => s + x.quantity, 0);

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-hidden p-4">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <TextInput
            ref={searchRef as any}
            label="Buscar producto"
            isLabelHidden
            value={search}
            onChange={(v) => setSearch(v)}
            onEnter={barcodeEnter}
            placeholder="Buscar producto por nombre, SKU o código de barras... (Enter = agregar)"
            startIcon={<Search size={16} />}
            width="100%"
            hasAutoFocus
          />
        </div>
        <Badge variant="orange" label={`${visible.length} productos`} />
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1">
        {categories.map(c => (
          <Button
            key={c}
            size="sm"
            variant={c === category ? 'primary' : 'secondary'}
            label={c}
            onClick={() => setCategory(c)}
            className="shrink-0"
          />
        ))}
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-[1fr_460px] gap-3 max-[1200px]:grid-cols-1">
        {/* Catálogo */}
        <Card className="flex min-h-0 flex-col gap-3 p-4">
          <div className="flex items-center justify-between gap-2">
            <SectionTitle>Catálogo de productos</SectionTitle>
            <span className="text-xs font-medium text-secondary">Toca Agregar o presiona Enter con código</span>
          </div>
          <div className="grid flex-1 content-start gap-2.5 overflow-auto pr-1" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(165px, 1fr))' }}>
            {visible.length === 0 && <div className="col-span-full py-10 text-center text-sm font-medium text-secondary">Sin productos para mostrar.</div>}
            {visible.map(p => {
              const accent = categoryColor(p.category || 'General');
              const stock = Number(p.stock || 0);
              return (
                <div key={p.id} className="flex min-h-[158px] flex-col rounded-xl border border-border bg-surface p-3 transition-colors hover:border-accent hover:bg-tint-hover">
                  <div className="mb-2 h-1 rounded-full" style={{ background: accent }} />
                  <div className="text-[10px] font-bold tracking-wider uppercase" style={{ color: accent }}>{String(p.category || 'General').toUpperCase()}</div>
                  <div className="mt-1 line-clamp-2 min-h-[36px] text-[13px] leading-snug font-semibold text-primary" title={p.name}>{p.name}</div>
                  <div className="text-[19px] font-bold text-primary">{money(p.price)}</div>
                  <div className={`text-[11px] font-medium ${stock > 0 ? 'text-status-success' : 'text-status-error'}`}>{p.barcode || p.sku} · Stock: {num(stock)} {p.unit || ''}</div>
                  <div className="flex-1" />
                  <Button
                    size="sm"
                    variant="primary"
                    label="Agregar"
                    icon={<Plus size={14} />}
                    isDisabled={stock <= 0}
                    onClick={() => addToCart(p)}
                    className="mt-2 w-full"
                  />
                </div>
              );
            })}
          </div>
        </Card>

        {/* Venta actual */}
        <Card className="flex min-h-0 flex-col gap-3 p-4">
          <div className="flex items-center justify-between gap-2">
            <SectionTitle>Venta actual</SectionTitle>
            <div className="flex items-center gap-2">
              <Badge variant="orange" label={`${num(countArticles)} artículos · ${cart.length} productos`} />
              <Btn variant="secondary" size="sm" icon={<X size={13} />} onClick={clearCart}>Vaciar</Btn>
            </div>
          </div>

          <div className="min-h-[140px] flex-1 overflow-auto rounded-lg border border-border">
            <table className="w-full border-collapse text-left text-[13px]">
              <thead className="sticky top-0"><tr className="bg-muted">{['Producto', 'Cant.', 'Precio', 'Importe'].map(h => <th key={h} className="px-2.5 py-2 text-[11px] font-bold tracking-wider text-secondary uppercase">{h}</th>)}</tr></thead>
              <tbody>
                {cart.length === 0 && <tr><td colSpan={4} className="px-3 py-8 text-center text-secondary">Agrega productos desde el catálogo.</td></tr>}
                {cart.map((x, i) => (
                  <tr key={x.id} onClick={() => setSelected(i)} onDoubleClick={() => { setSelected(i); setTimeout(removeSelected, 0); }}
                    className={`cursor-pointer border-b border-border ${i === selected ? 'bg-accent-muted' : 'bg-surface hover:bg-tint-hover'}`}>
                    <td className="max-w-[200px] truncate px-2.5 py-2 font-semibold text-primary" title={x.name}>{x.name}</td>
                    <td className="px-2.5 py-2 text-right font-semibold text-primary">{num(x.quantity)}</td>
                    <td className="px-2.5 py-2 text-right text-secondary">{money(x.price)}</td>
                    <td className="px-2.5 py-2 text-right font-bold text-primary">{money(x.price * x.quantity)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Btn variant="secondary" size="sm" icon={<Minus size={14} />} onClick={decSelected}>-1</Btn>
            <Btn variant="secondary" size="sm" icon={<Plus size={14} />} onClick={incSelected}>+1</Btn>
            <span className="flex-1" />
            <Btn variant="secondary" size="sm" icon={<Banknote size={14} />} onClick={openDrawer}>Abrir cajón</Btn>
            <Btn variant="danger" size="sm" icon={<Trash2 size={14} />} onClick={removeSelected}>Quitar seleccionado</Btn>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <label className="block">
              <span className="mb-1 block text-[11px] font-bold tracking-wide text-secondary uppercase">Pago</span>
              <select value={payment} onChange={e => { setPayment(e.target.value); if (e.target.value !== 'Efectivo') setReceived(String(total)); }}
                className="sp-field">
                <option>Efectivo</option><option>Tarjeta</option><option>Transferencia</option>
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-bold tracking-wide text-secondary uppercase">Recibido</span>
              <input ref={receivedRef} type="text" inputMode="decimal" value={received} onChange={e => setReceived(e.target.value)} placeholder="$ 0.00" disabled={payment !== 'Efectivo'}
                className="sp-field" />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-bold tracking-wide text-secondary uppercase">Descuento</span>
              <input type="number" min="0" step="0.01" value={discount} onChange={e => setDiscount(e.target.value)} placeholder="$ 0.00"
                className="sp-field" />
            </label>
          </div>

          <div className="flex items-center justify-between rounded-lg border border-border bg-muted px-3 py-2 text-[13px]">
            <span className="font-medium text-secondary">Subtotal: <b className="font-semibold text-primary">{money(subtotal)}</b></span>
            <span className="font-medium text-secondary">Impuesto: <b className="font-semibold text-primary">{money(tax)}</b></span>
            <span className="font-semibold text-status-success">Cambio: {money(change)}</span>
          </div>

          {msg && <div className="rounded-lg border border-error bg-error-muted px-3 py-2 text-[13px] font-semibold text-status-error">{msg}</div>}

          <div className="flex items-stretch gap-3">
            <div className="flex flex-1 flex-col justify-center rounded-xl bg-inverted px-4 py-2.5 text-on-dark">
              <span className="text-[10px] font-bold tracking-widest text-orange-vivid">TOTAL A COBRAR</span>
              <span className="text-[26px] leading-tight font-bold">{money(total)} <span className="text-sm text-on-dark">{settings?.business?.currency || 'MXN'}</span></span>
            </div>
            <Btn variant="success" className="min-w-[170px] text-base" icon={<ShoppingCart size={18} />} onClick={doCheckout} disabled={busy}>{busy ? 'Guardando...' : 'COBRAR (F10)'}</Btn>
          </div>
        </Card>
      </div>

      {ticket && (
        <Modal title={`Venta completada - ${ticket.sale?.ticket || ticket.ticket || ''}`} onClose={() => setTicket(null)}>
          <div className="mb-3 text-sm font-medium text-secondary">
            Ticket: <b className="text-primary">{ticket.sale?.ticket || ticket.ticket}</b> · Total: <b className="text-primary">{money(ticket.total ?? ticket.sale?.total)}</b> · Cambio: <b className="text-primary">{money(ticket.change ?? ticket.sale?.change_due)}</b> · Pago: <b className="text-primary">{ticket.sale?.payment_method || payment}</b>
          </div>
          <pre className="max-h-[46vh] overflow-auto rounded-lg border border-border bg-muted p-4 font-mono text-[16px] leading-snug whitespace-pre text-primary">{ticket.text}</pre>
          <div className="mt-4 flex gap-2">
            <Btn icon={<Printer size={16} />} className="min-h-[44px] flex-1" onClick={printCurrentTicket} disabled={printing}>{printing ? 'Imprimiendo...' : 'Imprimir ticket'}</Btn>
            <Btn variant="secondary" className="min-h-[44px]" icon={<Banknote size={16} />} onClick={openDrawer}>Abrir cajón</Btn>
            <Btn variant="secondary" className="min-h-[44px]" onClick={() => setTicket(null)}>Cerrar</Btn>
          </div>
        </Modal>
      )}
    </div>
  );
}
