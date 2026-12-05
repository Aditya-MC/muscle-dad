import { useMemo, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { User } from '@muscle-dad/shared';
import { useAuth } from '../../auth/AuthProvider';
import { BottomSheet } from '../../components/BottomSheet';
import { Switch } from '../../components/Switch';
import { useToast } from '../../components/Toast';
import { Button, Card, PageHeader, TextField } from '../../components/ui';
import { keys } from '../../data/queries';
import { api, ApiError, NetworkError, tokenStore } from '../../lib/api';
import { plainCopy } from '../../lib/copy';
import { cx } from '../../lib/cx';
import { prefs, usePrefs, type Prefs } from '../../lib/prefs';
import { InstallCard } from '../pwa/InstallCard';
import { ResetCacheButton } from '../pwa/ResetCache';
import { RemindersSettings } from '../push/RemindersSettings';
import { outbox, useOutbox } from '../../offline/outbox';

function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = `settings-${title.toLowerCase().replace(/\W+/g, '-')}`;
  return (
    <section aria-labelledby={id} className="mb-6">
      <h2 id={id} className="mb-2 text-2xl">
        {title}
      </h2>
      <Card className="flex flex-col gap-2">{children}</Card>
    </section>
  );
}

function errorText(err: unknown): string {
  if (err instanceof NetworkError) return 'You’re offline. Try again when you’re connected.';
  if (err instanceof ApiError) return err.message;
  return plainCopy.genericError;
}

/** Functional settings use plain copy regardless of the Dad voice setting. */
function TimezoneSetting() {
  const { user, setUser } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const zones = useMemo(() => {
    try {
      return Intl.supportedValuesOf('timeZone');
    } catch {
      return [];
    }
  }, []);
  const device = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const [saving, setSaving] = useState(false);

  const update = async (timezone: string) => {
    setSaving(true);
    try {
      const next = await api<User>('/me', { method: 'PATCH', body: { timezone } });
      setUser(next);
      await queryClient.invalidateQueries();
      toast.show(`Timezone set to ${timezone}.`, 'good');
    } catch (err) {
      toast.show(errorText(err), 'bad');
    } finally {
      setSaving(false);
    }
  };

  const current = user?.timezone ?? 'UTC';
  const options = zones.includes(current) ? zones : [current, ...zones];
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor="tz" className="font-semibold">
        Timezone
      </label>
      <p className="text-sm text-muted">
        Used to decide what “today” is and when reminders arrive.
      </p>
      <select
        id="tz"
        value={current}
        disabled={saving}
        onChange={(e) => void update(e.target.value)}
        className="min-h-12 rounded-xl border border-line bg-surface px-3"
      >
        {options.map((z) => (
          <option key={z} value={z}>
            {z.replaceAll('_', ' ')}
          </option>
        ))}
      </select>
      {device && device !== current && (
        <Button onClick={() => void update(device)} disabled={saving}>
          Use this device’s timezone ({device.replaceAll('_', ' ')})
        </Button>
      )}
    </div>
  );
}

function ThemeSetting() {
  const { theme } = usePrefs();
  const options: Array<[Prefs['theme'], string]> = [
    ['system', 'System'],
    ['light', 'Light'],
    ['dark', 'Dark'],
  ];
  return (
    <fieldset>
      <legend className="mb-2 font-semibold">Theme</legend>
      <div className="grid grid-cols-3 gap-1 rounded-xl border border-line bg-surface-2 p-1">
        {options.map(([value, label]) => (
          <label
            key={value}
            className={cx(
              'flex min-h-11 cursor-pointer items-center justify-center rounded-[8px] font-semibold has-[:focus-visible]:outline has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-accent',
              theme === value ? 'bg-surface text-ink shadow-sm' : 'text-muted',
            )}
          >
            <input
              type="radio"
              name="theme"
              value={value}
              checked={theme === value}
              onChange={() => prefs.set({ theme: value })}
              className="sr-only"
            />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

async function downloadExport(): Promise<void> {
  const res = await fetch('/api/v1/export', {
    headers: { authorization: `Bearer ${tokenStore.get() ?? ''}` },
    credentials: 'same-origin',
  });
  if (!res.ok) throw new ApiError(res.status, 'export_failed', 'Export failed. Try again.');
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `muscle-dad-export-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function DeleteAccount() {
  const { logout, user } = useAuth();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const matches = confirm.trim().toLowerCase() === (user?.email ?? '').toLowerCase();

  const remove = async () => {
    setBusy(true);
    try {
      await api('/me', { method: 'DELETE', retries: 0 });
      setOpen(false);
      await logout();
    } catch (err) {
      toast.show(errorText(err), 'bad');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button variant="danger" onClick={() => setOpen(true)}>
        Delete account
      </Button>
      <BottomSheet open={open} onClose={() => setOpen(false)} title="Delete account">
        <p className="mb-3">
          This permanently deletes your account, plan history, logs and reminders. It can’t be
          undone. Export your data first if you want a copy.
        </p>
        <TextField
          label={`Type your email (${user?.email ?? ''}) to confirm`}
          type="email"
          autoComplete="off"
          autoCapitalize="none"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
        />
        <div className="mt-4 grid grid-cols-2 gap-2">
          <Button onClick={() => setOpen(false)}>Cancel</Button>
          <Button variant="danger" disabled={!matches || busy} onClick={() => void remove()}>
            {busy ? 'Deleting…' : 'Delete forever'}
          </Button>
        </div>
      </BottomSheet>
    </>
  );
}

/** Logging out wipes this device's copy of your data, including unsynced changes: warn first. */
function LogoutButton({ onLogout }: { onLogout: () => void }) {
  const { pending, failed } = useOutbox();
  const unsynced = pending + failed.length;
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => (unsynced > 0 ? setOpen(true) : onLogout())}>Log out</Button>
      <BottomSheet open={open} onClose={() => setOpen(false)} title="Unsynced changes">
        <p className="mb-4">
          {unsynced} change{unsynced === 1 ? '' : 's'} haven’t reached the server yet. Logging out
          removes them from this device.
        </p>
        <div className="grid grid-cols-2 gap-2">
          <Button
            variant="primary"
            onClick={() => {
              setOpen(false);
              void outbox.flush();
            }}
          >
            Sync now
          </Button>
          <Button variant="danger" onClick={onLogout}>
            Log out anyway
          </Button>
        </div>
      </BottomSheet>
    </>
  );
}

export default function SettingsPage() {
  const { user, logout } = useAuth();
  const p = usePrefs();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [exporting, setExporting] = useState(false);

  const setDadVoice = (dadVoice: boolean) => {
    prefs.set({ dadVoice });
    // Keep the server copy in sync so notifications use the same voice (best effort).
    void api('/notification-settings', { method: 'GET' })
      .then((current) =>
        api('/notification-settings', {
          method: 'PUT',
          body: { ...(current as object), dadVoice },
        }),
      )
      .then(() => queryClient.invalidateQueries({ queryKey: keys.notificationSettings }))
      .catch(() => undefined);
  };

  return (
    <>
      <PageHeader title="Settings" />

      <Section title="Account">
        <p className="text-muted">
          Signed in as <span className="font-semibold text-ink">{user?.email}</span>
        </p>
        <TimezoneSetting />
      </Section>

      <Section title="Appearance">
        <ThemeSetting />
        <Switch
          label="Dad voice"
          description="Jokes from Muscle Dad next to your numbers. Off means plain wording."
          checked={p.dadVoice}
          onChange={setDadVoice}
        />
        <Switch
          label="Use rest days for catch-ups"
          description="Let the catch-up plan add missed muscles to your rest days."
          checked={p.catchUpRestDays}
          onChange={(catchUpRestDays) => prefs.set({ catchUpRestDays })}
        />
        <Switch
          label="Haptics"
          description="A small tick when you mark a muscle. Off when reduced motion is on."
          checked={p.haptics}
          onChange={(haptics) => prefs.set({ haptics })}
        />
      </Section>

      <Section title="Reminders">
        <RemindersSettings />
      </Section>

      <Section title="App">
        <InstallCard />
        <ResetCacheButton />
      </Section>

      <Section title="Your data">
        <Button
          disabled={exporting}
          onClick={() => {
            setExporting(true);
            downloadExport()
              .then(() => toast.show('Export downloaded.', 'good'))
              .catch((err: unknown) => toast.show(errorText(err), 'bad'))
              .finally(() => setExporting(false));
          }}
        >
          {exporting ? 'Preparing export…' : 'Export data (JSON)'}
        </Button>
        <LogoutButton onLogout={() => void logout()} />
        <DeleteAccount />
      </Section>
    </>
  );
}
