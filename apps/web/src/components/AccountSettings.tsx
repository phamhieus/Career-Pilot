import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../lib/api';
import { useMe } from '../lib/hooks';
import { initials } from './Layout';
import { Button, cx } from './ui';

const card = 'card flex flex-col rounded-[24px] p-6';
const h2 = 'font-display text-[19px] font-bold';
const lbl = 'flex flex-col gap-1.5 text-[13px] font-semibold text-muted';
const box = 'h-[46px] rounded-[12px] border border-line bg-canvas px-3.5 text-[15px] font-normal text-ink focus:border-primary focus:outline-none';
const errText = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong');

/** Settings → Account: editable display name, read-only sign-in email, and a change-password form. */
export function AccountSettings() {
  const me = useMe();
  const qc = useQueryClient();
  const [name, setName] = useState<string | null>(null);
  const [nameState, setNameState] = useState<{ saving?: boolean; saved?: boolean; error?: string }>({});
  const shownName = name ?? me.data?.displayName ?? '';
  const dirty = name !== null && name.trim() !== '' && name.trim() !== me.data?.displayName;

  const saveName = async () => {
    if (!dirty) return;
    setNameState({ saving: true });
    try {
      const r = await api.patch<{ user: { id: number; email: string; displayName: string } }>('/auth/me', { displayName: name!.trim() });
      qc.setQueryData(['me'], r.user);
      setName(null);
      setNameState({ saved: true });
    } catch (e) { setNameState({ error: errText(e) }); }
  };

  const [pwOpen, setPwOpen] = useState(false);
  const [pw, setPw] = useState({ current: '', next: '', confirm: '' });
  const [pwState, setPwState] = useState<{ saving?: boolean; done?: boolean; error?: string }>({});
  const pwError = pw.next && pw.next.length < 8 ? 'Use at least 8 characters.' : pw.confirm && pw.confirm !== pw.next ? 'The two new passwords don’t match.' : '';
  const changePw = async () => {
    if (pwError || !pw.current || !pw.next || pw.next !== pw.confirm) return;
    setPwState({ saving: true });
    try {
      await api.post('/auth/password', { currentPassword: pw.current, newPassword: pw.next });
      setPw({ current: '', next: '', confirm: '' });
      setPwOpen(false);
      setPwState({ done: true });
    } catch (e) { setPwState({ error: errText(e) }); }
  };

  return (
    <section aria-label="Account" className={cx(card, 'gap-[18px]')}>
      <div className="flex flex-col gap-1"><h2 className={h2}>Account</h2><span className="text-muted">How you sign in and what we call you.</span></div>
      <div className="flex flex-wrap items-center gap-4">
        <span aria-hidden className="inline-flex size-16 shrink-0 items-center justify-center rounded-full bg-accent-soft font-display text-[22px] font-extrabold text-accent-ink">{initials(shownName || me.data?.email)}</span>
        <div className="grid flex-[1_1_360px] grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-3">
          <label className={lbl}>
            Display name
            <input value={shownName} maxLength={80} onChange={(e) => { setName(e.target.value); setNameState({}); }} onBlur={() => void saveName()} onKeyDown={(e) => e.key === 'Enter' && void saveName()} className={box} />
          </label>
          <label className={lbl}>
            Email
            <input type="email" value={me.data?.email ?? ''} readOnly aria-describedby="email-note" className={cx(box, 'text-ink-2')} />
          </label>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-caption text-muted">
        <span id="email-note">Your sign-in email can’t be changed here.</span>
        {nameState.saving && <span>Saving…</span>}
        {nameState.saved && <span role="status" className="font-semibold text-success">Name saved</span>}
        {nameState.error && <span role="alert" className="font-semibold text-vermillion">{nameState.error}</span>}
      </div>

      <div className="flex flex-col gap-3 rounded-[16px] bg-canvas p-3.5">
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex flex-[1_1_240px] flex-col"><span className="font-semibold">Password</span><span className="text-[13px] text-muted">{pwState.done ? 'Changed. Other devices were signed out.' : 'Changing it signs you out on other devices.'}</span></span>
          {!pwOpen && <Button variant="outline" onClick={() => { setPwOpen(true); setPwState({}); }}>Change password</Button>}
        </div>
        {pwOpen && (
          <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); void changePw(); }}>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-3">
              <label className={lbl}>Current password<input type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} className={cx(box, 'bg-surface')} /></label>
              <label className={lbl}>New password<input type="password" autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} className={cx(box, 'bg-surface')} /></label>
              <label className={lbl}>Repeat new password<input type="password" autoComplete="new-password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} className={cx(box, 'bg-surface')} /></label>
            </div>
            {(pwError || pwState.error) && <span role="alert" className="text-body-sm font-semibold text-vermillion">{pwError || pwState.error}</span>}
            <div className="flex flex-wrap gap-2">
              <Button type="submit" variant="primary" loading={pwState.saving} disabled={!pw.current || !pw.next || pw.next !== pw.confirm || !!pwError}>Update password</Button>
              <Button type="button" variant="text" onClick={() => { setPwOpen(false); setPw({ current: '', next: '', confirm: '' }); setPwState({}); }}>Cancel</Button>
            </div>
          </form>
        )}
      </div>
    </section>
  );
}
