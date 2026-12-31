import React from 'react';
import { Search, Plus, Pencil, Trash2, Save, X, Printer, Download, Minus } from 'lucide-react';
import { Button } from '@astryxdesign/core/Button';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Card as ACard } from '@astryxdesign/core/Card';
import { Dialog } from '@astryxdesign/core/Dialog';
import { DialogHeader } from '@astryxdesign/core/Dialog';
import { Heading } from '@astryxdesign/core/Heading';
import { money, num, formatDatetimeEs } from '../lib';

const BTN_VARIANTS: Record<string, 'primary' | 'secondary' | 'ghost' | 'destructive'> = {
  primary: 'primary', success: 'primary', orange: 'primary', gold: 'secondary',
  secondary: 'secondary', danger: 'destructive',
};

export function Btn({ variant = 'primary', size = 'md', icon, children, className = '', disabled, ...rest }: any) {
  const label = typeof children === 'string' ? children : '';
  return (
    <Button
      {...rest}
      variant={BTN_VARIANTS[variant] || 'primary'}
      size={size}
      icon={icon}
      label={label}
      isDisabled={!!disabled}
      className={className}
    >
      {children}
    </Button>
  );
}

export function IconBtn({ icon, label, onClick, danger }: any) {
  return (
    <IconButton
      label={label}
      icon={icon}
      variant={danger ? 'destructive' : 'secondary'}
      size="sm"
      tooltip={label}
      onClick={onClick}
    />
  );
}

export { Search, Plus, Pencil, Trash2, Save, X, Printer, Download, Minus };

export function Field({ label, children, hint }: any) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[13px] font-semibold text-primary">{label}</span>
      {children}
      {hint ? <span className="mt-1 block text-xs text-secondary">{hint}</span> : null}
    </label>
  );
}

export const inputCls = 'sp-field';
export const selectCls = inputCls;

export function Card({ children, className = '', style }: any) {
  return <ACard style={style} padding={0} className={className}>{children}</ACard>;
}

export function SectionTitle({ children }: any) {
  return <Heading level={3} className="text-lg font-bold text-primary">{children}</Heading>;
}

// Acento → clases respaldadas por tokens de Astryx (sin colores escritos a mano).
const ACCENTS: Record<string, { bar: string; text: string }> = {
  '#15803D': { bar: 'bg-success', text: 'text-status-success' },
  '#0F766E': { bar: 'bg-info', text: 'text-status-info' },
  '#7C3AED': { bar: 'bg-purple-vivid', text: 'text-purple-vivid' },
  '#C2410C': { bar: 'bg-accent-bg', text: 'text-accent' },
  '#B91C1C': { bar: 'bg-error', text: 'text-status-error' },
  '#6B625A': { bar: 'bg-secondary', text: 'text-primary' },
  '#64748B': { bar: 'bg-secondary', text: 'text-secondary' },
};

export function KpiCard({ label, value, accent, icon }: any) {
  const a = ACCENTS[String(accent || '')] || ACCENTS['#C2410C'];
  return (
    <ACard padding={4} className="relative overflow-hidden">
      <div className={`absolute inset-x-0 top-0 h-1 ${a.bar}`} />
      <div className="flex items-start justify-between gap-2">
        <span className="text-[11px] font-bold tracking-wide text-secondary uppercase">{label}</span>
        <span className={a.text}>{icon}</span>
      </div>
      <div className={`mt-2 truncate text-2xl font-bold ${a.text}`} title={String(value)}>{value}</div>
    </ACard>
  );
}

export function Table({ headers, rows, empty = 'Sin registros.' }: { headers: string[]; rows: any[][]; empty?: string }) {
  return (
    <div className="overflow-auto rounded-lg border border-border">
      <table className="w-full border-collapse text-left text-[13px]">
        <thead>
          <tr className="bg-muted">
            {headers.map((h, i) => (
              <th key={i} className="px-2.5 py-2.5 text-[11px] font-bold tracking-wider text-secondary uppercase">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr><td colSpan={headers.length} className="px-3 py-8 text-center text-secondary">{empty}</td></tr>
          ) : rows.map((r, i) => (
            <tr key={i} className="border-b border-border bg-surface hover:bg-tint-hover">
              {r.map((c: any, j: number) => (
                <td key={j} className={`max-w-[320px] truncate px-2.5 py-2 ${j > 0 && typeof c === 'object' && c?.right ? 'text-right' : ''} ${c && typeof c === 'object' ? c.cls || '' : ''}`}>
                  {c && typeof c === 'object' ? c.node : c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function cell(v: any, right = false) {
  if (v instanceof Date) return { node: formatDatetimeEs(v), right };
  if (typeof v === 'number') {
    return { node: right ? money(v) : num(v), right };
  }
  return { node: v === null || v === undefined ? '' : String(v), right };
}
export function moneyCell(v: any) { return { node: money(Number(v || 0)), right: true }; }
export function dateCell(v: any) { return { node: v ? formatDatetimeEs(v) : '', right: false }; }

export function BarChart({ data }: { data: Array<{ label: string; value: number; color: string }> }) {
  const max = Math.max(1, ...data.map(d => Math.abs(d.value || 0)));
  const fmt = (v: number) => (Math.abs(v) >= 1000 ? `$${v.toLocaleString('en-US', { maximumFractionDigits: 0 })}` : `$${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
  if (!data.length || data.every(d => !d.value)) {
    return <div className="flex h-full min-h-[150px] items-center justify-center text-sm font-semibold text-disabled">Sin datos todavía</div>;
  }
  return (
    <div className="flex h-full min-h-[150px] items-end justify-around gap-3 px-4 pt-6 pb-2">
      {data.map((d, i) => (
        <div key={i} className="flex w-full max-w-[90px] flex-col items-center gap-1.5">
          <div className="text-[11px] font-semibold whitespace-nowrap text-primary">{fmt(d.value || 0)}</div>
          <div className="w-full rounded-t-md" style={{ height: `${Math.max(6, ((d.value || 0) / max) * 120)}px`, background: d.color }} />
          <div className="text-[11px] font-semibold text-secondary">{d.label}</div>
        </div>
      ))}
    </div>
  );
}

export function DonutChart({ parts, centerTop, centerBottom }: { parts: Array<{ label: string; value: number; color: string }>; centerTop?: string; centerBottom?: string }) {
  const total = parts.reduce((s, p) => s + Math.max(0, p.value || 0), 0);
  if (total <= 0) {
    return (
      <div className="flex h-full min-h-[150px] flex-col items-center justify-center gap-2">
        <div className="flex h-28 w-28 items-center justify-center rounded-full border-[14px] border-muted text-center text-[11px] font-semibold text-disabled">Sin movimientos todavía</div>
      </div>
    );
  }
  let acc = -90;
  const segs = parts.map(p => {
    const span = (Math.max(0, p.value) / total) * 360;
    const from = acc; acc += span;
    return { ...p, from, span };
  });
  const conic = segs.map(s => `${s.color} ${s.from + 90}deg ${(s.from + 90 + s.span)}deg`).join(', ');
  return (
    <div className="flex h-full min-h-[150px] flex-col items-center justify-center gap-2 py-2">
      <div className="relative flex h-32 w-32 items-center justify-center rounded-full" style={{ background: `conic-gradient(${conic})` }}>
        <div className="flex h-[76px] w-[76px] flex-col items-center justify-center rounded-full bg-surface">
          <div className="max-w-[72px] truncate text-[13px] font-bold text-primary" title={centerTop}>{centerTop || ''}</div>
          <div className="text-[8px] font-semibold tracking-wider text-secondary">{centerBottom || ''}</div>
        </div>
      </div>
    </div>
  );
}

/* Modal basado en Dialog de Astryx (encabezado con título y botón de cierre). */
export function Modal({ title, onClose, children, wide }: any) {
  const setOpen = (open: boolean) => { if (!open) onClose(); };
  return (
    <Dialog
      isOpen
      onOpenChange={setOpen}
      width={wide ? 1080 : 720}
      maxHeight="92dvh"
      padding={0}
      purpose="form"
    >
      <DialogHeader title={title} onOpenChange={setOpen} hasDivider />
      <div className="p-6">{children}</div>
    </Dialog>
  );
}

export function toastConfirm(message: string): boolean {
  return window.confirm(message);
}
export { money, num };
