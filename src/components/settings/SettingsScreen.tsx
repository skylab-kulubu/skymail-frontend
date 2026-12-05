'use client';

import { AppShellFill, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Notice, PageHeader } from '@skylab-kulubu/skylcn-ui';
import { RotateCw } from 'lucide-react';
import { useRouter } from 'next/navigation';
import type { SettingsData } from '@/lib/mail-server';
import { saveNotificationMode } from '@/lib/notification-actions';
import { saveOwnSignature, saveTeamSignature } from '@/lib/signature-actions';
import { NotificationPreference } from './NotificationPreference';
import { SignatureEditor } from './SignatureEditor';

export type SettingsScreenProps = SettingsData &
  Readonly<{
    /** YK: info@'s daily count follows the person's choice too. */
    teamDigest?: boolean;
  }>;

/** A setting that could not be read: said so, with a reload, and nothing to save over it. */
function Unread({ title, description, what }: { title: string; description?: string; what: string }) {
  const router = useRouter();
  return (
    <Card>
      <CardHeader>
        <div className="min-w-0">
          <CardTitle>{title}</CardTitle>
          {description ? <CardDescription>{description}</CardDescription> : null}
        </div>
      </CardHeader>
      <CardContent className="flex flex-col items-start gap-3">
        <Notice tone="warning" role="alert">
          {what} okunamadı. Kayıtlı olanın üstüne yazılmasın diye şimdilik değiştirilemez.
        </Notice>
        <Button size="sm" variant="outline" onClick={() => router.refresh()}>
          <RotateCw aria-hidden /> Yeniden dene
        </Button>
      </CardContent>
    </Card>
  );
}

/**
 * Ayarlar (tickets 19, 24): the person's signature and new mail notices
 * (with an active address) and, for YK, info@'s signature. What cannot be
 * read is said so and cannot be saved over.
 */
export function SettingsScreen({ own, team, teamDigest = false }: SettingsScreenProps) {
  return (
    <AppShellFill className="mx-auto w-full max-w-3xl gap-4">
      <PageHeader title="Ayarlar" />
      {own ? (
        own.notification ? (
          <NotificationPreference initialMode={own.notification} teamDigest={teamDigest} save={saveNotificationMode} />
        ) : (
          <Unread title="Yeni posta bildirimi" what="Bildirim tercihin" />
        )
      ) : null}
      {own ? (
        own.signature !== null ? (
          <SignatureEditor title="İmza" description={own.address} initialHtml={own.signature} save={saveOwnSignature} />
        ) : (
          <Unread title="İmza" description={own.address} what="İmzan" />
        )
      ) : null}
      {team ? (
        team.signature !== null ? (
          <SignatureEditor title="info@ imzası" description="Bütün YK düzenler." initialHtml={team.signature} save={saveTeamSignature} />
        ) : (
          <Unread title="info@ imzası" description="Bütün YK düzenler." what="info@ imzası" />
        )
      ) : null}
    </AppShellFill>
  );
}
