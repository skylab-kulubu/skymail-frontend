'use client';

import { AppShellFill, PageHeader } from '@skylab-kulubu/skylcn-ui';
import { saveOwnSignature, saveTeamSignature } from '@/lib/signature-actions';
import { SignatureEditor } from './SignatureEditor';

export type SettingsScreenProps = Readonly<{
  /** The person's own signature, when they write from an address of their own. */
  own: Readonly<{ address: string; html: string }> | null;
  /** info@'s signature, for YK (skymail:manage); null for anyone else. */
  team: string | null;
}>;

/**
 * Ayarlar (ticket 24): the person's signature and, for YK, info@'s. The
 * notification preference comes with skymail-backend ticket 19
 * (FEATURES.notificationSettings); until then it is not drawn.
 */
export function SettingsScreen({ own, team }: SettingsScreenProps) {
  return (
    <AppShellFill className="mx-auto w-full max-w-3xl gap-4">
      <PageHeader title="Ayarlar" />
      {own ? <SignatureEditor title="İmza" description={own.address} initialHtml={own.html} save={saveOwnSignature} /> : null}
      {team !== null ? <SignatureEditor title="info@ imzası" description="Bütün YK düzenler." initialHtml={team} save={saveTeamSignature} /> : null}
    </AppShellFill>
  );
}
