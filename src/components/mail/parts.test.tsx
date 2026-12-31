import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AppShell, SkylcnProvider, TooltipProvider } from '@skylab-kulubu/skylcn-ui';
import { AddressChip, addressTone } from './AddressChip';
import { AttachmentChip, isPreviewable } from './AttachmentChip';
import { Composer, linkHref } from './Composer';
import { countText, MailFolderNav } from './MailFolderNav';
import { MessageList, selectAllState } from './MessageList';
import { MessageRow, rowPerson } from './MessageRow';
import { messageCommands, ReadingPane } from './ReadingPane';
import { parseRecipients } from './addresses';
import { RecipientInput } from './RecipientInput';
import { SafeHtmlFrame } from './SafeHtmlFrame';
import { initiallyExpanded, ThreadView, visibleThread } from './ThreadView';
import type { MailMessage, MessageSummary } from './types';

const render = (node: ReactNode) =>
  renderToStaticMarkup(
    <SkylcnProvider locale="tr">
      <TooltipProvider>{node}</TooltipProvider>
    </SkylcnProvider>,
  );

const now = new Date('2026-12-03T14:30:00+03:00');

const summary: MessageSummary = {
  id: 'm1',
  from: { name: 'Ece Ak', address: 'ece@ornek.com' },
  to: [{ name: 'Ali Veli', address: 'ali.veli@yildizskylab.com' }],
  subject: 'Takvim',
  preview: 'Salı uygun mu?',
  date: '2026-12-03T13:42:00+03:00',
  unread: true,
  starred: true,
  hasAttachments: true,
  threadCount: 3,
};

const message = (id: string, patch: Partial<MailMessage> = {}): MailMessage => ({
  id,
  from: { name: 'Ece Ak', address: 'ece@ornek.com' },
  to: [{ address: 'info@yildizskylab.com' }],
  subject: 'Takvim',
  date: '2026-12-01T10:00:00+03:00',
  preview: `ileti ${id}`,
  text: `ileti ${id}`,
  ...patch,
});

describe('MessageRow', () => {
  it('says unread, the thread size, the attachment and the time to a screen reader', () => {
    const html = render(<MessageRow message={summary} now={now} onOpen={() => undefined} onSelectedChange={() => undefined} onStarredChange={() => undefined} current />);
    assert.match(html, /<span class="sr-only">Okunmadı, <\/span>/);
    assert.match(html, /, 3 ileti/);
    assert.match(html, /, ekli/);
    assert.match(html, /<time dateTime="2026-12-03T13:42:00\+03:00" title="3 Aralık 2026 13:42"[^>]*>13:42<\/time>/);
    assert.match(html, /aria-current="true"/);
    assert.match(html, /aria-label="Seç: Takvim"/);
    assert.match(html, /aria-pressed="true" aria-label="Yıldız: Takvim"/);
  });

  it('names the recipients in the sent view and fills an empty subject', () => {
    assert.equal(rowPerson(summary, true), 'Kime: Ali Veli');
    assert.equal(rowPerson({ ...summary, to: [] }, true), 'Alıcı yok');
    assert.equal(rowPerson(summary, false), 'Ece Ak');
    assert.match(render(<MessageRow message={{ ...summary, subject: ' ' }} now={now} href="/x" />), /\(Konu yok\)/);
  });

  it('is a link when given an address and shows the team hint and assignment', () => {
    const html = render(<MessageRow message={{ ...summary, hint: 'bcc', assignedTo: ['Zeynep Arslan'] }} now={now} href="/ekip/open/m1" />);
    assert.match(html, /<a [^>]*href="\/ekip\/open\/m1"/);
    assert.match(html, /Bcc ile geldi/);
    assert.match(html, /Atanan: Zeynep Arslan/);
  });
});

describe('MessageList', () => {
  it('ticks the select-all box for all, half for some', () => {
    assert.deepEqual(selectAllState(0, 3), { checked: false, indeterminate: false });
    assert.deepEqual(selectAllState(2, 3), { checked: false, indeterminate: true });
    assert.deepEqual(selectAllState(3, 3), { checked: true, indeterminate: false });
    assert.deepEqual(selectAllState(0, 0), { checked: false, indeterminate: false });
  });

  it('is a named region with a list, or says it is empty', () => {
    const html = render(<MessageList label="Gelen" messages={[summary]} onOpen={() => undefined} onSelectedChange={() => undefined} now={now} />);
    assert.match(html, /<section aria-label="Gelen"/);
    assert.match(html, /<ul aria-label="İletiler"/);
    assert.match(html, /aria-label="Tümünü seç"/);
    assert.match(render(<MessageList label="Çöp" messages={[]} onOpen={() => undefined} />), /Burada ileti yok/);
  });
});

describe('MailFolderNav', () => {
  it('lists the views of each box this person may open, with unread counts', () => {
    const html = render(<AppShell storageKey={null} sidebar={<MailFolderNav boxes={{ personal: { inbox: 2 }, team: { open: 120 } }} active={{ box: 'team', view: 'open' }} />}>-</AppShell>);
    assert.match(html, /Benim postalarım/);
    assert.match(html, /info@ \/ Sahipsiz/);
    for (const label of ['Gelen', 'Yıldızlı', 'Gönderilmiş', 'Taslaklar', 'Arşiv', 'Gereksiz', 'Çöp', 'Açık', 'Atanan']) assert.ok(html.includes(label), label);
    assert.match(html, /\(2 okunmamış\)/);
    assert.match(html, /\(120 okunmamış\)/);
    assert.match(html, /aria-current="page"/);
  });

  it('shows DK the team box only', () => {
    const html = render(<AppShell storageKey={null} sidebar={<MailFolderNav boxes={{ team: {} }} />}>-</AppShell>);
    assert.ok(!html.includes('Benim postalarım'));
    assert.ok(!html.includes('okunmamış'));
  });

  it('caps the count at 99+', () => {
    assert.equal(countText(5), '5');
    assert.equal(countText(100), '99+');
  });
});

describe('ReadingPane', () => {
  it('offers the commands in order; the team box adds Ata; DK gets none', () => {
    assert.deepEqual(
      messageCommands({ box: 'personal', starred: false }).map((command) => command.label),
      ['Yanıtla', 'Tümünü yanıtla', 'İlet', 'Arşivle', 'Çöpe at', 'Yıldızla', 'Okunmadı yap'],
    );
    assert.deepEqual(
      messageCommands({ box: 'team', starred: true, inTrash: true }).map((command) => command.action),
      ['reply', 'assign', 'replyAll', 'forward', 'restore', 'unstar', 'markUnread'],
    );
    assert.deepEqual(
      messageCommands({ box: 'personal', starred: false, inArchive: true, replies: false }).map((command) => command.action),
      ['unarchive', 'trash', 'star', 'markUnread'],
    );
    assert.deepEqual(messageCommands({ box: 'team', starred: false, readOnly: true }), []);
    assert.deepEqual(
      messageCommands({ box: 'team', starred: false, replies: false, assigns: false }).map((command) => command.action),
      ['archive', 'trash', 'star', 'markUnread'],
    );
  });

  it('says when nothing is chosen', () => {
    assert.match(render(<ReadingPane messages={null} state={{ box: 'personal', starred: false }} onAction={() => undefined} />), /İleti seçilmedi/);
  });

  it('heads the conversation with its subject, the hint and a back button', () => {
    const html = render(
      <ReadingPane
        messages={[message('a')]}
        state={{ box: 'team', starred: false, readOnly: true }}
        hint="released-address"
        onAction={() => undefined}
        onBack={() => undefined}
        now={now}
      />,
    );
    assert.match(html, /<h2 id="[^"]+"[^>]*>Takvim<\/h2>/);
    assert.match(html, /Bırakılmış adres/);
    assert.match(html, /Salt okur/);
    assert.match(html, /aria-label="Listeye dön"/);
    assert.ok(!html.includes('İleti işlemleri'));
  });
});

describe('ThreadView', () => {
  const thread = ['1', '2', '3', '4', '5', '6'].map((id) => message(id));

  it('opens the last message and the unread ones', () => {
    assert.deepEqual([...initiallyExpanded([message('a', { unread: true }), message('b'), message('c')])].sort(), ['a', 'c']);
    assert.deepEqual([...initiallyExpanded([])], []);
  });

  it('folds the middle of a long conversation until asked', () => {
    const folded = visibleThread(thread, new Set(['6']), false);
    assert.deepEqual(folded.head.map((m) => m.id), ['1']);
    assert.equal(folded.hidden, 3);
    assert.deepEqual(folded.tail.map((m) => m.id), ['5', '6']);
    assert.equal(visibleThread(thread, new Set(['6']), true).hidden, 0);
    assert.equal(visibleThread(thread, new Set(['3', '6']), false).hidden, 0);
    assert.equal(visibleThread(thread.slice(0, 4), new Set(), false).hidden, 0);
  });

  it('gives each header a button that says whether it is open', () => {
    const html = render(<ThreadView messages={thread.slice(0, 2)} now={now} renderBody={(m) => <p>gövde {m.id}</p>} />);
    assert.match(html, /aria-expanded="false" aria-controls="[^"]+"/);
    assert.match(html, /aria-expanded="true"/);
    assert.match(html, /<p>gövde 2<\/p>/);
    assert.ok(!html.includes('gövde 1'));
    assert.match(render(<ThreadView messages={thread} now={now} />), /3 ileti daha/);
  });
});

describe('SafeHtmlFrame', () => {
  it('draws the body in a sandboxed, titled frame and holds remote images back', () => {
    const remote = '<img data-skymail-remote-src="/api/mail/v1/me/messages/1/remote-images/0">';
    const html = render(<SafeHtmlFrame title="İleti: Takvim" html={`<p>x</p>${remote}`} />);
    assert.match(html, /<iframe title="İleti: Takvim" sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"/);
    assert.ok(!html.includes('allow-scripts'));
    assert.match(html, /Uzak görseller gösterilmiyor \(1\)/);
    assert.match(html, /Görselleri göster/);
    // The held-back image has no src in the frame until the reader asks.
    assert.ok(!/<img[^&]*src=&quot;\/api/.test(html));
    assert.ok(!render(<SafeHtmlFrame title="t" html={remote} defaultAllowRemoteImages />).includes('gösterilmiyor'));
  });
});

describe('AttachmentChip', () => {
  const file = { name: 'sunum.pdf', size: 2_480_000, contentType: 'application/pdf', href: '/ek/1' };

  it('previews images only: never SVG, and a PDF downloads (this site cannot be framed)', () => {
    assert.equal(isPreviewable('image/png'), true);
    assert.equal(isPreviewable('image/JPEG; name=x'), true);
    assert.equal(isPreviewable('application/pdf'), false);
    assert.equal(isPreviewable('image/svg+xml'), false);
    assert.equal(isPreviewable('application/zip'), false);
  });

  it('offers download for a received PDF, and preview for an image', () => {
    const html = render(<AttachmentChip attachment={file} onPreview={() => undefined} />);
    assert.ok(!html.includes('Ön izle'));
    assert.match(render(<AttachmentChip attachment={{ ...file, name: 'afis.png', contentType: 'image/png' }} onPreview={() => undefined} />), /aria-label="Ön izle: afis.png"/);
    assert.match(html, /href="\/ek\/1"[^>]*download="sunum.pdf"|download="sunum.pdf"[^>]*href="\/ek\/1"/);
    assert.match(html, /2,4 MB/);
  });

  it('shows an upload with its progress, and a failure with a retry', () => {
    assert.match(render(<AttachmentChip attachment={file} status="uploading" progress={42} />), /aria-label="sunum.pdf yükleniyor"/);
    const failed = render(<AttachmentChip attachment={file} status="error" error="Bağlantı koptu." onRetry={() => undefined} onRemove={() => undefined} />);
    assert.match(failed, /role="alert"[^>]*>Bağlantı koptu\./);
    assert.match(failed, /Yeniden dene: sunum.pdf/);
    assert.match(failed, /Kaldır: sunum.pdf/);
    assert.ok(!failed.includes('İndir'));
  });
});

describe('addresses', () => {
  it('tints info@, club addresses and invalid ones apart', () => {
    assert.equal(addressTone('INFO@yildizskylab.com'), 'team');
    assert.equal(addressTone('ali.veli@yildizskylab.com'), 'club');
    assert.equal(addressTone('ece@ornek.com'), 'other');
    assert.equal(addressTone('ece@', true), 'invalid');
    const html = render(<AddressChip address={{ address: 'yanlis@' }} invalid onRemove={() => undefined} />);
    assert.match(html, /\(geçersiz adres\)/);
    assert.match(html, /aria-label="Kaldır: yanlis@"/);
  });

  it('wires the recipient box as a combobox and says which address is wrong', () => {
    const html = render(
      <RecipientInput label="Kime" value={[{ address: 'ece@ornek.com', valid: true }, { address: 'yanlis@', valid: false }]} onChange={() => undefined} />,
    );
    assert.match(html, /role="combobox"/);
    assert.match(html, /aria-autocomplete="list" aria-expanded="false"/);
    assert.match(html, /aria-invalid="true"/);
    assert.match(html, /Geçersiz adres: yanlis@/);
  });
});

describe('an address spelled anew', () => {
  it('is written out beside its name before the message goes', () => {
    const box = (typed: string) => render(<RecipientInput label="Kime" value={parseRecipients(typed)} onChange={() => undefined} />).replaceAll('<!-- -->', '');
    assert.match(box('İrem İnce <İREM@ornek.com>'), /İrem İnce<span[^>]*> &lt;irem@ornek.com&gt;/);
    assert.match(box('BİLGİ@ornek.com'), />bilgi@ornek.com</);
    assert.ok(!box('Ece Ak <Ece@ornek.com>').includes('&lt;ece@ornek.com&gt;'));
  });
});

describe('Composer', () => {
  it('turns a typed link into a safe address', () => {
    assert.equal(linkHref('ornek.com/a'), 'https://ornek.com/a');
    assert.equal(linkHref('https://ornek.com'), 'https://ornek.com');
    assert.equal(linkHref('ece@ornek.com'), 'mailto:ece@ornek.com');
    assert.equal(linkHref('javascript:alert(1)'), null);
    assert.equal(linkHref('  '), null);
  });

  it('has Kimden, Kime, Konu, the formatting bar, the text box and Gönder', () => {
    const html = render(
      <Composer
        title="Yeni posta"
        fromOptions={[{ name: 'Ayşe Yılmaz', address: 'ayse.yilmaz@yildizskylab.com' }]}
        initial={{ from: 'ayse.yilmaz@yildizskylab.com', subject: 'Konu' }}
        onSend={() => undefined}
        onDiscard={() => undefined}
      />,
    );
    assert.match(html, /Ayşe Yılmaz &lt;ayse.yilmaz@yildizskylab.com&gt;/);
    assert.match(html, /role="combobox"/);
    assert.match(html, /value="Konu"/);
    assert.match(html, /role="toolbar" aria-label="Biçim"/);
    for (const label of ['Kalın', 'İtalik', 'Madde listesi', 'Bağlantı']) assert.ok(html.includes(`aria-label="${label}"`), label);
    assert.match(html, /role="textbox" aria-multiline="true" aria-label="İleti metni"/);
    assert.match(html, /Gönder/);
    assert.match(html, /aria-label="Taslağı sil"/);
    // One tab stop in the formatting bar.
    assert.equal((html.match(/tabindex="0" aria-label="(Kalın|İtalik|Madde listesi|Bağlantı)"/g) ?? []).length, 1);
  });
});
