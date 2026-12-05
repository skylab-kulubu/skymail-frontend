'use client';

import { AppShellFill, buttonVariants, cn, PageHeader, StateCard } from '@skylab-kulubu/skylcn-ui';
import { ChevronLeft, ChevronRight, CircleAlert, ScrollText } from 'lucide-react';
import Link from 'next/link';
import { formatFullDate } from '@/components/mail/format';
import { accessActionLabel, accessDetail, accessWhere, type AccessPage } from '@/lib/audit-log';

export type AuditLogScreenProps = Readonly<{
  /** null when the log could not be read. */
  log: AccessPage | null;
}>;

const pageHref = (page: number) => (page > 1 ? `/audit?page=${page}` : '/audit');

/**
 * "Denetim kaydı" (SPEC §4): every time DK read someone else's mail (an
 * address holder's "Benim postalarım" or info@ / Sahipsiz), newest first:
 * who, when, whose, what. Read-only for YK and DK alike; never the mail's
 * content. Every value is written as text.
 */
export function AuditLogScreen({ log }: AuditLogScreenProps) {
  return (
    <AppShellFill className="mx-auto w-full max-w-4xl gap-4">
      <PageHeader title="Denetim kaydı" description="DK'nın başkasının postasını okuması: kim, ne zaman, neyi açtı." />
      {log === null ? (
        <StateCard icon={CircleAlert} tone="warning" level={2} title="Denetim kaydı okunamadı." description="Biraz sonra yeniden dene." className="py-16" />
      ) : log.items.length === 0 ? (
        <StateCard icon={ScrollText} level={2} title={log.page > 1 ? 'Bu sayfada kayıt yok.' : 'Henüz kayıt yok.'} description={log.page > 1 ? undefined : 'DK bir kişinin postasını ya da info@ kutusunu açınca burada görünür.'} className="py-16" />
      ) : (
        <ol aria-label="Kayıtlar" className="flex flex-col divide-y divide-border-subtle rounded-md border border-border">
          {log.items.map((line) => {
            const detail = accessDetail(line);
            return (
              <li key={line.id} className="flex flex-col gap-0.5 px-3 py-2.5 sm:flex-row sm:items-baseline sm:gap-4">
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-foreground">
                    <span className="font-medium">{line.actorName ?? 'Adı okunamayan DK üyesi'}</span> · {accessActionLabel(line.action)}
                  </p>
                  <p className="truncate text-xs text-muted-foreground" title={detail ? `${accessWhere(line)} · ${detail}` : accessWhere(line)}>
                    {accessWhere(line)}
                    {detail ? ` · ${detail}` : null}
                  </p>
                </div>
                <time dateTime={line.at} className="shrink-0 text-xs text-muted-foreground tabular-nums">
                  {formatFullDate(line.at)}
                </time>
              </li>
            );
          })}
        </ol>
      )}
      {log && (log.page > 1 || log.hasMore) ? (
        <nav aria-label="Sayfalar" className="flex items-center justify-between gap-2">
          {log.page > 1 ? (
            <Link href={pageHref(log.page - 1)} className={cn(buttonVariants({ variant: 'outline', size: 'sm' }))}>
              <ChevronLeft aria-hidden /> Daha yeni
            </Link>
          ) : (
            <span />
          )}
          <span className="text-xs text-muted-foreground">Sayfa {log.page}</span>
          {log.hasMore ? (
            <Link href={pageHref(log.page + 1)} className={cn(buttonVariants({ variant: 'outline', size: 'sm' }))}>
              Daha eski <ChevronRight aria-hidden />
            </Link>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </AppShellFill>
  );
}
