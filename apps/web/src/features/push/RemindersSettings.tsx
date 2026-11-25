import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { NotificationSettings } from '@muscle-dad/shared';
import { Switch } from '../../components/Switch';
import { useToast } from '../../components/Toast';
import { Button, Skeleton } from '../../components/ui';
import { keys } from '../../data/queries';
import { api, ApiError, NetworkError } from '../../lib/api';
import { useCopy } from '../../lib/copy';
import { prefs } from '../../lib/prefs';
import { disablePush, enablePush, permission, usePushSupport } from '../../lib/push';
import { usePwa } from '../../lib/pwa';
import { IosInstallGuide } from '../pwa/InstallCard';

function TimeField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="flex min-h-12 items-center justify-between gap-3">
      <span className="font-semibold">{label}</span>
      <input
        type="time"
        value={value}
        onChange={(e) => e.target.value && onChange(e.target.value)}
        className="min-h-11 rounded-[10px] border border-line bg-surface px-3"
      />
    </label>
  );
}

export function RemindersSettings() {
  const copy = useCopy();
  const toast = useToast();
  const queryClient = useQueryClient();
  const support = usePushSupport();
  const { standalone } = usePwa();
  const [busy, setBusy] = useState(false);
  const [perm, setPerm] = useState(permission());

  const settings = useQuery({
    queryKey: keys.notificationSettings,
    queryFn: () => api<NotificationSettings>('/notification-settings'),
  });
  const save = useMutation({
    mutationFn: (next: NotificationSettings) =>
      api<NotificationSettings>('/notification-settings', { method: 'PUT', body: next }),
    onMutate: (next) => queryClient.setQueryData(keys.notificationSettings, next),
    onSuccess: (res) => {
      queryClient.setQueryData(keys.notificationSettings, res);
      prefs.set({ dadVoice: res.dadVoice });
    },
    onError: (err) => {
      void queryClient.invalidateQueries({ queryKey: keys.notificationSettings });
      toast.show(
        err instanceof NetworkError
          ? 'You’re offline. Try again when connected.'
          : copy.genericError,
        'bad',
      );
    },
  });

  if (settings.isPending) return <Skeleton className="h-24" />;
  if (settings.isError) {
    return (
      <Button onClick={() => void settings.refetch()}>
        {copy.loadFailed} {copy.retry}
      </Button>
    );
  }
  const s = settings.data;
  const update = (patch: Partial<NotificationSettings>) => save.mutate({ ...s, ...patch });

  const enable = async () => {
    setBusy(true);
    try {
      const result = await enablePush(standalone);
      setPerm(permission());
      if (result === 'enabled') {
        update({ enabled: true });
        toast.show(copy.remindersOn, 'good');
      } else if (result === 'denied') toast.show(copy.remindersDenied, 'bad');
      else if (result === 'not-configured')
        toast.show('Push isn’t configured on this server yet.', 'bad');
    } catch (err) {
      toast.show(err instanceof Error ? err.message : copy.genericError, 'bad');
    } finally {
      setBusy(false);
    }
  };

  const disable = async () => {
    setBusy(true);
    await disablePush();
    update({ enabled: false });
    setBusy(false);
  };

  const sendTest = async () => {
    try {
      const r = await api<{ delivered: number }>('/push/test', { method: 'POST' });
      toast.show(
        r.delivered > 0 ? 'Test notification sent.' : 'Couldn’t deliver the test notification.',
        r.delivered > 0 ? 'good' : 'bad',
      );
    } catch (err) {
      toast.show(err instanceof ApiError ? err.message : copy.genericError, 'bad');
    }
  };

  if (support === 'unsupported') return <p className="text-muted">{copy.remindersUnsupported}</p>;
  if (support === 'needs-install') return <IosInstallGuide text={copy.iosInstallForPush} />;

  const on = s.enabled && perm === 'granted';
  return (
    <div className="flex flex-col gap-2">
      {perm === 'denied' && (
        <p role="alert" className="rounded-[10px] bg-bad-bg p-3 font-medium text-bad-ink">
          {copy.remindersDenied}
        </p>
      )}
      {!on ? (
        <Button
          variant="primary"
          disabled={busy || perm === 'denied'}
          onClick={() => void enable()}
        >
          {busy ? 'Enabling…' : 'Enable reminders'}
        </Button>
      ) : (
        <>
          <p className="font-medium text-good-ink">Reminders are on for this device.</p>
          <TimeField
            label="Reminder time"
            value={s.reminderTime}
            onChange={(v) => update({ reminderTime: v })}
          />
          <fieldset className="flex flex-col gap-1">
            <legend className="font-semibold">Quiet hours</legend>
            <TimeField
              label="From"
              value={s.quietStart}
              onChange={(v) => update({ quietStart: v })}
            />
            <TimeField label="Until" value={s.quietEnd} onChange={(v) => update({ quietEnd: v })} />
          </fieldset>
          <Switch
            label="Today’s plan"
            description="A nudge at your reminder time if something’s still unticked."
            checked={s.plannedReminder}
            onChange={(v) => update({ plannedReminder: v })}
          />
          <Switch
            label="Neglected muscle"
            description="At most one a day, for a muscle you keep missing."
            checked={s.neglectNudge}
            onChange={(v) => update({ neglectNudge: v })}
          />
          <p className="text-sm text-muted">Never more than 2 notifications a day.</p>
          <div className="grid grid-cols-2 gap-2">
            <Button onClick={() => void sendTest()}>Send test</Button>
            <Button disabled={busy} onClick={() => void disable()}>
              Turn off
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
