/**
 * What the shell writes in its header for a place (pure, for the tests), and
 * whether that place is read-only for the person ("Salt okur").
 */
import { canRead, canWrite, type Access } from '@/lib/access';
import type { Person } from '@/lib/access-outcome';
import type { MailLocation } from '@/lib/mail-routes';
import { BOX_LABEL, viewLabel } from '@/components/mail/views';

/** The address holder `sub` is, as DK's list names them; the subject itself when unknown. */
export function personLabel(sub: string, people: readonly Person[] | null): string {
  return people?.find((person) => person.sub === sub)?.address ?? sub;
}

/** "Benim postalarım · Gelen", "kagan.kivanc@… · Gönderilmiş", "Adresler"… */
export function locationTitle(location: MailLocation | null, people: readonly Person[] | null): string {
  if (!location) return '';
  switch (location.page) {
    case 'view': {
      const box = location.scope.kind === 'person' ? personLabel(location.scope.sub, people) : BOX_LABEL[location.scope.kind];
      const view = viewLabel(location.scope.kind === 'team' ? 'team' : 'personal', location.view);
      return view ? `${box} · ${view}` : box;
    }
    case 'people':
      return 'Kişiler';
    case 'thread':
      return 'İleti';
    case 'compose':
      return 'Yeni posta';
    case 'addresses':
      return 'Adresler';
    case 'settings':
      return 'Ayarlar';
    case 'home':
      return '';
  }
}

/** Whether the place on screen is one the person may only read: DK in the team box and in Kişiler. */
export function isReadOnlyPlace(location: MailLocation | null, access: Access): boolean {
  if (location?.page === 'people') return true;
  return location?.page === 'view' && canRead(access, location.scope) && !canWrite(access, location.scope);
}
