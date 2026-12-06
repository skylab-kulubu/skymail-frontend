'use client';

import { Card, CardContent, CardDescription, CardHeader, CardTitle, Radio, RadioGroup, SaveStatus, type SaveState } from '@skylab-kulubu/skylcn-ui';
import { useId, useState } from 'react';
import { NOTIFICATION_MODES, isNotificationMode, notificationFailureText, type NotificationMode, type NotificationOutcome } from '@/lib/notifications';

export type NotificationPreferenceProps = Readonly<{
  initialMode: NotificationMode;
  /** YK: info@'s daily count follows the choice too (off stops it). */
  teamDigest?: boolean;
  /** Keeps it (a server action). */
  save: (mode: NotificationMode) => Promise<NotificationOutcome>;
}>;

/**
 * New mail notices (SPEC §9): a daily digest (the default), at once, or
 * none, to the account's e-mail. Saved as soon as it is chosen; a save that
 * fails puts the last kept choice back.
 */
export function NotificationPreference({ initialMode, teamDigest = false, save }: NotificationPreferenceProps) {
  const id = useId();
  const [mode, setMode] = useState<NotificationMode>(initialMode);
  const [kept, setKept] = useState<NotificationMode>(initialMode);
  const [state, setState] = useState<SaveState>('idle');
  const [error, setError] = useState<string | undefined>();

  const choose = async (next: unknown) => {
    if (!isNotificationMode(next) || next === mode) return;
    setMode(next);
    setState('saving');
    setError(undefined);
    let outcome: NotificationOutcome;
    try {
      outcome = await save(next);
    } catch {
      outcome = { ok: false, status: 0 };
    }
    if (outcome.ok) {
      setKept(outcome.mode);
      setMode(outcome.mode);
      setState('saved');
      return;
    }
    setMode(kept);
    setState('error');
    setError(notificationFailureText(outcome.status));
  };

  return (
    <Card>
      <CardHeader>
        <div className="min-w-0">
          <CardTitle id={`${id}-title`}>Yeni posta bildirimi</CardTitle>
          <CardDescription>
            Kulüp adresine gelen postalar, hesabının e-posta adresine bildirilir.{teamDigest ? " info@'nun günlük özeti de bu seçime uyar." : null}
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <RadioGroup aria-labelledby={`${id}-title`} value={mode} onValueChange={(value) => void choose(value)} disabled={state === 'saving'} className="flex flex-col gap-3">
          {NOTIFICATION_MODES.map((option) => (
            <Radio key={option.mode} value={option.mode} label={option.label} description={option.description} />
          ))}
        </RadioGroup>
        {/* Said under the choices only once something was saved: no empty strip while idle. */}
        {state !== 'idle' ? <SaveStatus state={state} error={error} /> : null}
      </CardContent>
    </Card>
  );
}
