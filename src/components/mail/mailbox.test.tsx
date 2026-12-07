import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AppRouterContext, type AppRouterInstance } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { SkylcnProvider, TooltipProvider } from '@skylab-kulubu/skylcn-ui';
import { draftFrom } from '@/lib/drafts';
import { EMPTY_QUERY } from '@/lib/mail-query';
import { bulkActionsFor, MailboxView, type MailActions, type MailboxCompose, type MailboxViewProps } from './MailboxView';
import { activeFilters } from './MailFilters';
import type { MailMessage, MessageSummary } from './types';

const router: AppRouterInstance = {
  back: () => undefined,
  forward: () => undefined,
  refresh: () => undefined,
  push: () => undefined,
  replace: () => undefined,
  prefetch: () => undefined,
} as unknown as AppRouterInstance;

const render = (node: ReactNode) =>
  renderToStaticMarkup(
    <AppRouterContext.Provider value={router}>
      <SkylcnProvider locale="tr">
        <TooltipProvider>{node}</TooltipProvider>
      </SkylcnProvider>
    </AppRouterContext.Provider>,
  );

const row: MessageSummary = {
  id: '7',
  from: { name: 'Ece Ak', address: 'ece@ornek.com' },
  subject: 'Sponsorluk <b>görüşmesi</b>',
  preview: 'Salı uygun mu? <img src=x onerror=alert(1)>',
  date: '2026-12-03T10:42:00Z',
  unread: true,
  starred: false,
  hasAttachments: true,
};

const message: MailMessage = {
  id: '42',
  from: row.from,
  to: [{ address: 'ayse.yilmaz@yildizskylab.com' }],
  subject: row.subject,
  date: row.date,
  preview: row.preview,
  unread: true,
  html: '<p>Merhaba</p>',
  attachments: [{ id: 'a', name: 'sunum.pdf', size: 1000, contentType: 'application/pdf', href: '/api/mail/v1/me/messages/42/attachments/a' }],
};

const actions: MailActions = { change: async () => ({ ok: true }), emptyTrash: async () => ({ ok: true }) };
const compose: MailboxCompose = { box: 'personal', fromOptions: [{ address: 'ayse.yilmaz@yildizskylab.com' }], signatures: {} };

const props = (patch: Partial<MailboxViewProps> = {}): MailboxViewProps => ({
  label: 'Gelen',
  view: 'inbox',
  path: '/inbox',
  query: { ...EMPTY_QUERY, thread: '7' },
  list: { items: [row], total: 1, page: 1, pageSize: 50 },
  conversation: { id: '7', messages: [message] },
  messagesPath: '/api/mail/v1/me/messages',
  ...patch,
});

const WRITE_LABELS = ['Arşivle', 'Çöpe at', 'Yıldızla', 'Okunmadı yap', 'Tümünü seç', 'Çöpü boşalt', 'Çöpten çıkar', 'Gelen kutusuna taşı'];

describe('a mail view', () => {
  it('for DK (no actions handed down) draws no write control and says "Salt okur"', () => {
    for (const view of ['inbox', 'archive', 'trash'] as const) {
      const html = render(<MailboxView {...props({ view, path: `/people/s/${view}` })} />);
      for (const label of WRITE_LABELS) assert.ok(!html.includes(`>${label}<`) && !html.includes(`"${label}"`), `${view}: ${label}`);
      assert.ok(!html.includes('role="checkbox"') && !html.includes('Seç: ') && !html.includes('Yıldız: '), view);
      assert.ok(html.includes('Salt okur'), view);
    }
  });

  it('for the person themselves offers filing, the star, selection and, in the trash, emptying it', () => {
    const inbox = render(<MailboxView {...props({ actions })} />);
    for (const label of ['Arşivle', 'Çöpe at', 'Yıldızla', 'Okunmadı yap', 'Tümünü seç', 'Yıldız: ']) assert.ok(inbox.includes(label), label);
    assert.ok(!inbox.includes('Salt okur'));
    // Without whom to send as (no active address) there is no writing window, so no reply.
    assert.ok(!inbox.includes('Yanıtla'));
    const trash = render(<MailboxView {...props({ view: 'trash', path: '/trash', actions })} />);
    assert.ok(trash.includes('Çöpü boşalt'));
    assert.ok(trash.includes('Çöpten çıkar'));
  });

  it('offers Yanıtla, Tümünü yanıtla and İlet with the writing window, never to DK', () => {
    const own = render(<MailboxView {...props({ actions, compose })} />);
    for (const label of ['Yanıtla', 'Tümünü yanıtla', 'İlet']) assert.ok(own.includes(label), label);
    const dk = render(<MailboxView {...props({ view: 'inbox', path: '/people/s/inbox' })} />);
    for (const label of ['Yanıtla', 'Tümünü yanıtla', 'İlet']) assert.ok(!dk.includes(`>${label}<`) && !dk.includes(`"${label}"`), label);
  });

  it('lists drafts without selection, star or filters, and opens the one the address names in the writing window', () => {
    const draft = draftFrom({ id: 12, revision: 2, from: 'ayse.yilmaz@yildizskylab.com', to: [{ address: 'ece@ornek.com' }], subject: 'Bütçe', kind: 'new', body: { content_type: 'html', content: '<p>Merhaba</p>' }, attachments: [] })!;
    const list = { items: [{ ...row, id: '12', draft: true, unread: false, to: [{ address: 'ece@ornek.com' }] }], total: 1, page: 1, pageSize: 50 };
    const html = render(
      <MailboxView {...props({ view: 'drafts', label: 'Taslaklar', path: '/drafts', query: { ...EMPTY_QUERY, draft: '12' }, list, conversation: null, actions, compose, draft })} />,
    );
    assert.ok(html.includes('Kime: ece@ornek.com'));
    assert.ok(html.includes('Yeni posta'), 'the window titled by the draft');
    assert.ok(html.includes('value="Bütçe"'), 'the draft’s subject in the window');
    assert.ok(html.includes('Taslağı sil'));
    assert.ok(!html.includes('Tümünü seç') && !html.includes('Yıldız: ') && !html.includes('Süz'));
    const missing = render(<MailboxView {...props({ view: 'drafts', path: '/drafts', query: { ...EMPTY_QUERY, draft: '99' }, list, conversation: null, actions, compose, draftFailure: 404 })} />);
    assert.ok(missing.includes('Taslak bulunamadı.'));
    // A send that went out from another address is warned of in the panel too, not only on /compose.
    assert.ok(!html.includes('Bir gönderin beklenen adresten çıkmadı.'));
    const warned = render(
      <MailboxView
        {...props({ view: 'drafts', label: 'Taslaklar', path: '/drafts', query: { ...EMPTY_QUERY, draft: '12' }, list, conversation: null, actions, compose: { ...compose, fromMismatch: true }, draft })}
      />,
    );
    assert.ok(warned.includes('Bir gönderin beklenen adresten çıkmadı.'));
  });

  it('writes the subject, preview and names as text, never as markup', () => {
    const html = render(<MailboxView {...props({ actions })} />);
    assert.ok(html.includes('Sponsorluk &lt;b&gt;görüşmesi&lt;/b&gt;'));
    assert.ok(!html.includes('<b>görüşmesi</b>'));
    assert.ok(!html.includes('<img src=x'));
  });

  it('downloads a PDF and never previews it', () => {
    const html = render(<MailboxView {...props()} />);
    assert.ok(html.includes('İndir: sunum.pdf'));
    assert.ok(!html.includes('Ön izle: sunum.pdf'));
  });

  it('says when the list could not be read and when a search found nothing', () => {
    assert.ok(render(<MailboxView {...props({ list: null })} />).includes('Postalar okunamadı.'));
    const none = render(<MailboxView {...props({ list: { items: [], total: 0, page: 1, pageSize: 50 }, query: { ...EMPTY_QUERY, q: 'yok' }, conversation: null })} />);
    assert.ok(none.includes('Eşleşen ileti yok'));
    assert.ok(none.includes('Arama: yok'));
    // The drafts are searched by nothing: a search in the address says nothing there, nor a search box.
    const drafts = render(<MailboxView {...props({ view: 'drafts', label: 'Taslaklar', path: '/drafts', list: { items: [], total: 0, page: 1, pageSize: 50 }, query: { ...EMPTY_QUERY, q: 'yok' }, conversation: null })} />);
    assert.ok(!drafts.includes('Arama: yok'));
    assert.ok(!drafts.includes('Eşleşen ileti yok'));
    assert.ok(!drafts.includes('Bu görünümde ara'));
  });

  it('offers each view the bulk actions that fit it', () => {
    assert.deepEqual(bulkActionsFor('inbox'), ['archive', 'markRead', 'star', 'trash']);
    assert.deepEqual(bulkActionsFor('archive'), ['unarchive', 'markRead', 'star', 'trash']);
    assert.deepEqual(bulkActionsFor('trash'), ['restore', 'markRead']);
  });

  it('names each filter that is on', () => {
    const labels = activeFilters({ ...EMPTY_QUERY, q: 'bütçe', unread: true, hasAttachments: true, from: 'ece', after: '2026-12-01' }, () => undefined).map(({ label }) => label);
    assert.deepEqual(labels, ['Arama: bütçe', 'Okunmamış', 'Ekli', 'Kimden: ece', 'Başlangıç: 1 Ara 2026']);
  });
});
