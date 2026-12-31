import React, { useEffect, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { Card } from '@astryxdesign/core/Card';
import { Modal, Field, inputCls } from '../components/ui';
import { Btn } from '../components/ui';
import { Heading } from '@astryxdesign/core/Heading';
import { Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput';
import { Button } from '@astryxdesign/core/Button';
import { invoke } from '../api';

export default function Login({ onLogin }: { onLogin: (u: any) => void }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [remember, setRemember] = useState(false);
  const [msg, setMsg] = useState(' ');
  const [busy, setBusy] = useState(false);
  const [fails, setFails] = useState(0);
  const [nextAllowed, setNextAllowed] = useState(0);
  const [restoreKeyOpen, setRestoreKeyOpen] = useState(false);
  const [restoreKey, setRestoreKey] = useState('');
  const [restoreErr, setRestoreErr] = useState('');
  const [recoverOpen, setRecoverOpen] = useState(false);
  const [recoverKey, setRecoverKey] = useState('');
  const [recoverUser, setRecoverUser] = useState('nato');
  const [recoverPw1, setRecoverPw1] = useState('');
  const [recoverPw2, setRecoverPw2] = useState('');
  const [recoverErr, setRecoverErr] = useState('');
  const [recoverBusy, setRecoverBusy] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const saved = await invoke('auth:savedLogin');
        if (saved) {
          setRemember(!!saved.remember);
          if (saved.remember) {
            if (saved.username) setUsername(saved.username);
            if (saved.password) setPassword(saved.password);
          }
        } else {
          const s = await invoke('settings:get').catch(() => null);
          const login = s?.login || {};
          setRemember(!!login.remember);
          if (login.remember && login.saved_username) setUsername(login.saved_username);
        }
      } catch { /* noop */ }
    })();
  }, []);

  async function submit(e?: React.FormEvent) {
    e?.preventDefault();
    setMsg(' ');
    if (Date.now() < nextAllowed) {
      setMsg('Espera unos segundos antes de intentar de nuevo.');
      return;
    }
    if (!username.trim() || !password) { setMsg('Ingresa usuario y contraseña.'); return; }
    setBusy(true);
    try {
      const u = await invoke('auth:login', username.trim(), password, remember);
      setFails(0);
      onLogin(u);
    } catch (err: any) {
      const nf = fails + 1;
      const delay = Math.min(60, 2 ** Math.min(nf - 1, 6));
      setFails(nf);
      setNextAllowed(Date.now() + delay * 1000);
      setMsg(String(err?.message || err));
    } finally { setBusy(false); }
  }

  async function submitRestoreKey() {
    setRestoreErr('');
    if (restoreKey !== '1208') { setRestoreErr('Clave de programador incorrecta.'); return; }
    const dir = await invoke('dialog:folder').catch(() => null);
    if (!dir) return;
    if (!window.confirm('Esto reemplazará todos los datos actuales por el respaldo seleccionado. ¿Continuar?')) return;
    try {
      await invoke('store:restoreFullByMaster', restoreKey, dir);
      window.alert('Usuario restablecido con respaldo.');
      window.location.reload();
    } catch (e: any) { setRestoreErr(String(e?.message || e)); }
  }

  async function submitRecover() {
    setRecoverErr('');
    if (recoverPw1 !== recoverPw2) { setRecoverErr('Las contraseñas no coinciden.'); return; }
    setRecoverBusy(true);
    try {
      await invoke('auth:recoverPassword', recoverKey, recoverUser, recoverPw1);
      window.alert('Contraseña restablecida. Inicia sesión con la nueva contraseña.');
      setRecoverOpen(false);
    } catch (e: any) { setRecoverErr(String(e?.message || e)); }
    finally { setRecoverBusy(false); }
  }

  return (
    <div className="flex h-full items-center justify-center bg-body p-4">
      <div className="w-full max-w-[420px]">
        <div className="mb-5 flex flex-col items-center text-center">
          <img src="./assets/logo-snack-pro.svg" alt="Snack Pro" className="mb-3 h-24 w-auto rounded-2xl object-contain"
            onError={(e: any) => { e.currentTarget.outerHTML = '<div style="display:flex;height:64px;width:64px;align-items:center;justify-content:center;border-radius:16px;background:#C2410C;color:white;font-weight:800;font-size:22px">SP</div>'; }} />
          <Heading level={1} className="text-[28px] leading-tight">Snack Pro</Heading>
          <Text color="secondary">Sistema punto de venta</Text>
        </div>

        <Card padding={6}>
          <form onSubmit={submit} className="flex flex-col gap-4">
            <TextInput
              label="Usuario"
              value={username}
              onChange={(v) => setUsername(v)}
              placeholder="Usuario"
              autoComplete="username"
              width="100%"
              hasAutoFocus
            />

            <div className="flex items-end gap-2">
              <div className="min-w-0 flex-1">
                <TextInput
                  label="Contraseña"
                  type={show ? 'text' : 'password'}
                  value={password}
                  onChange={(v) => setPassword(v)}
                  placeholder="Contraseña"
                  autoComplete="current-password"
                  width="100%"
                />
              </div>
              <Button
                variant="secondary"
                size="md"
                label={show ? 'Ocultar' : 'Mostrar'}
                icon={show ? <EyeOff size={15} /> : <Eye size={15} />}
                onClick={() => setShow(!show)}
              />
            </div>

            <CheckboxInput
              label="Recordar usuario en este equipo"
              value={remember}
              onChange={(checked) => setRemember(checked)}
            />

            <div className="min-h-[20px] text-[13px] font-semibold text-error" role="alert">{msg}</div>

            <Button
              type="submit"
              variant="primary"
              size="lg"
              label={busy ? 'Verificando...' : 'Iniciar sesión'}
              isLoading={busy}
              width="100%"
            />
          </form>
        </Card>

        <div className="mt-3 flex flex-wrap justify-center gap-2">
          <button className="text-[13px] font-semibold text-accent hover:underline" onClick={() => setRestoreKeyOpen(true)}>Restablecer usuario con respaldo</button>
          <span className="text-secondary">·</span>
          <button className="text-[13px] font-semibold text-accent hover:underline" onClick={() => setRecoverOpen(true)}>¿Olvidaste tu contraseña?</button>
        </div>
      </div>

      {restoreKeyOpen && (
        <Modal title="Restablecer usuario con respaldo" onClose={() => setRestoreKeyOpen(false)}>
          <Field label="Clave de programador">
            <input type="password" className={inputCls} value={restoreKey} onChange={e => setRestoreKey(e.target.value)} />
          </Field>
          {restoreErr && <div className="mt-3 rounded-lg bg-error-muted px-3 py-2 text-[13px] font-bold text-status-error">{restoreErr}</div>}
          <div className="mt-5 flex justify-end gap-2">
            <Btn variant="secondary" onClick={() => setRestoreKeyOpen(false)}>Cancelar</Btn>
            <Btn variant="success" onClick={submitRestoreKey}>Continuar</Btn>
          </div>
        </Modal>
      )}

      {recoverOpen && (
        <Modal title="Recuperar contraseña" onClose={() => setRecoverOpen(false)}>
          <div className="grid gap-3">
            <Field label="Clave de programador"><input type="password" className={inputCls} value={recoverKey} onChange={e => setRecoverKey(e.target.value)} /></Field>
            <Field label="Usuario"><input className={inputCls} value={recoverUser} onChange={e => setRecoverUser(e.target.value)} /></Field>
            <Field label="Nueva contraseña"><input type="password" className={inputCls} value={recoverPw1} onChange={e => setRecoverPw1(e.target.value)} /></Field>
            <Field label="Confirmar contraseña"><input type="password" className={inputCls} value={recoverPw2} onChange={e => setRecoverPw2(e.target.value)} /></Field>
          </div>
          {recoverErr && <div className="mt-3 rounded-lg bg-error-muted px-3 py-2 text-[13px] font-bold text-status-error">{recoverErr}</div>}
          <div className="mt-5 flex justify-end gap-2">
            <Btn variant="secondary" onClick={() => setRecoverOpen(false)}>Cancelar</Btn>
            <Btn variant="success" disabled={recoverBusy} onClick={submitRecover}>{recoverBusy ? 'Guardando...' : 'Guardar'}</Btn>
          </div>
        </Modal>
      )}
    </div>
  );
}
