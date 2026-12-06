import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SkylcnProvider, TooltipProvider } from '@skylab-kulubu/skylcn-ui';
import { MessageList } from '@/components/mail/MessageList';
import { ReadingPane } from '@/components/mail/ReadingPane';
import type { MailMessage, MessageSummary } from '@/components/mail/types';
import { accessOf, canWrite, ROLE, type MailScope } from '@/lib/access';
import { locate } from '@/lib/mail-routes';
import { isReadOnlyPlace, locationTitle, personLabel } from './shell-labels';

const render = (node: ReactNode) =>
  renderToStaticMarkup(
    <SkylcnProvider locale="tr">
      <TooltipProvider>{node}</TooltipProvider>
    </SkylcnProvider>,
  );

const ACTIVE = { address: 'ayse.yilmaz@yildizskylab.com', state: 'active' } as const;
const yk = accessOf({ roles: [ROLE.use, ROLE.manage], address: ACTIVE });
const ykWithoutAddress = accessOf({ roles: [ROLE.use, ROLE.manage], address: null });
const dk = accessOf({ roles: [ROLE.read], address: null });
const people = [{ sub: 's-1', address: 'kagan.kivanc@yildizskylab.com' }];

describe('the shell header', () => {
  it('names the place on screen', () => {
    assert.equal(locationTitle(locate('/inbox'), null), 'Benim postalarım · Gelen');
    assert.equal(locationTitle(locate('/team/assigned'), null), 'info@ / Sahipsiz · Atanan');
    assert.equal(locationTitle(locate('/people/s-1/sent'), people), 'kagan.kivanc@yildizskylab.com · Gönderilmiş');
    assert.equal(locationTitle(locate('/addresses'), null), 'Adresler');
    assert.equal(personLabel('unknown', people), 'Kişi');
    assert.equal(locationTitle(locate('/people/Hesab%C4%B1n%20kapat%C4%B1ld%C4%B1/inbox'), people), 'Kişi · Gelen');
  });

  it('says "Salt okur" where DK reads, and nowhere YK writes', () => {
    assert.equal(isReadOnlyPlace(locate('/team/open'), dk), true);
    assert.equal(isReadOnlyPlace(locate('/people'), dk), true);
    assert.equal(isReadOnlyPlace(locate('/addresses'), dk), true);
    assert.equal(isReadOnlyPlace(locate('/people/s-1/inbox'), dk), true);
    assert.equal(isReadOnlyPlace(locate('/team/open'), yk), false);
    assert.equal(isReadOnlyPlace(locate('/people'), yk), false);
    assert.equal(isReadOnlyPlace(locate('/inbox'), yk), false);
    // No address yet is not read-only: the page says the address is missing.
    assert.equal(isReadOnlyPlace(locate('/inbox'), ykWithoutAddress), false);
    // ADMIN changes Adresler (skymail:addresses): not read-only.
    assert.equal(isReadOnlyPlace(locate('/addresses'), accessOf({ roles: [ROLE.addresses], address: null })), false);
  });
});

const summary: MessageSummary = {
  id: 'm1',
  from: { name: 'Ece Ak', address: 'ece@ornek.com' },
  subject: 'Takvim',
  preview: 'Salı uygun mu?',
  date: '2026-12-03T13:42:00+03:00',
  unread: true,
  starred: true,
  hasAttachments: false,
};

const message: MailMessage = {
  id: 'm1',
  from: { name: 'Ece Ak', address: 'ece@ornek.com' },
  to: [{ address: 'info@yildizskylab.com' }],
  subject: 'Takvim',
  date: '2026-12-03T13:42:00+03:00',
  preview: 'Salı uygun mu?',
  text: 'Salı uygun mu?',
};

/** The parts wired as the pages wire them (tickets 23, 25): handlers only where access.ts allows writing. */
function view(access: typeof yk, scope: MailScope) {
  const writes = canWrite(access, scope);
  const noop = () => undefined;
  return render(
    <>
      <MessageList
        label="Açık"
        messages={[summary]}
        onOpen={noop}
        selectedIds={new Set()}
        onSelectedChange={writes ? noop : undefined}
        onStarredChange={writes ? noop : undefined}
        onBulkAction={writes ? noop : undefined}
      />
      <ReadingPane messages={[message]} state={{ box: scope.kind === 'team' ? 'team' : 'personal', starred: true, readOnly: !writes }} onAction={noop} />
    </>,
  );
}

const WRITE_LABELS = ['Yanıtla', 'Tümünü yanıtla', 'İlet', 'Arşivle', 'Çöpe at', 'Yıldızı kaldır', 'Okunmadı yap', 'Ata', 'Tümünü seç'];

describe('DK draws no write control', () => {
  it('in the team box and in a person’s box', () => {
    for (const scope of [{ kind: 'team' }, { kind: 'person', sub: 's-1' }] as const) {
      const html = view(dk, scope);
      for (const label of WRITE_LABELS) assert.ok(!html.includes(`>${label}<`) && !html.includes(`"${label}"`), `${scope.kind}: ${label}`);
      assert.ok(!html.includes('type="checkbox"') && !html.includes('role="checkbox"'), `${scope.kind}: a checkbox`);
      assert.ok(!html.includes('Seç: ') && !html.includes('Yıldız: '), `${scope.kind}: a row's selection or star`);
      assert.ok(html.includes('Salt okur'));
    }
  });

  it('while YK gets them in the team box', () => {
    const html = view(yk, { kind: 'team' });
    assert.ok(html.includes('Yanıtla'));
    assert.ok(html.includes('Ata'));
    assert.ok(html.includes('Yıldız: Takvim'));
  });
});
