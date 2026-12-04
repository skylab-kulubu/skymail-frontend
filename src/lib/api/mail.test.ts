import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  attachmentFrom,
  backendPathKind,
  cleanFileName,
  conversationAccess,
  fileRequest,
  mapBodyPaths,
  messageFrom,
  siteFilePath,
  summaryFrom,
  teamHintOf,
  type BackendMessage,
} from './mail';

const SUB = '6f1c2b0e-8a52-4a3e-9d0e-1f2a3b4c5d6e';

describe("the backend's paths become this site's", () => {
  it('passes a message, an attachment and a remote image of a view, and nothing else', () => {
    assert.equal(backendPathKind('/v1/me/messages/42'), 'message');
    assert.equal(backendPathKind(`/v1/people/${SUB}/messages/42/attachments/AAMkAD%2Fx%3D`), 'attachment');
    assert.equal(backendPathKind('/v1/me/messages/42/remote-images/3'), 'remoteImage');
    // A Graph id may carry dots and encoded slashes, as long as no segment is a dot one.
    assert.equal(backendPathKind('/v1/me/messages/42/attachments/AAMk.AD%2Fx.y=='), 'attachment');
    for (const path of [
      '/v1/me/threads/7',
      '/v1/me/messages/0',
      '/v1/me/messages/42/read',
      '/v1/people/x/messages/42',
      '/v1/me/messages/42/attachments/../../counts',
      '/v1/me/messages/42/attachments/a/b',
      '/v1/me/messages/42/remote-images/x',
      '/v1/me/trash/empty',
      '/v1/addresses',
      // Dot segments, plain or encoded, which fetch or the backend would resolve.
      '/v1/me/messages/42/attachments/.',
      '/v1/me/messages/42/attachments/..',
      '/v1/me/messages/42/attachments/%2e',
      '/v1/me/messages/42/attachments/%2e%2e',
      '/v1/me/messages/42/attachments/%2E%2e',
      '/v1/me/messages/42/attachments/.%2e',
      '/v1/me/messages/42/attachments/%252e%252e',
      '/v1/me/messages/42/attachments/..%2f..',
      '/v1/me/messages/42/attachments/AAA%2f..%2fBBB',
      '/v1/me/messages/42/attachments/%zz',
    ]) {
      assert.equal(backendPathKind(path), null, path);
    }
  });

  it('maps an attachment (inline=1 kept) and a remote image, refuses any other query', () => {
    assert.equal(siteFilePath('/v1/me/messages/42/attachments/AAA'), '/api/mail/v1/me/messages/42/attachments/AAA');
    assert.equal(siteFilePath('/v1/me/messages/42/attachments/AAA?inline=1'), '/api/mail/v1/me/messages/42/attachments/AAA?inline=1');
    assert.equal(siteFilePath('/v1/me/messages/42/remote-images/0'), '/api/mail/v1/me/messages/42/remote-images/0');
    assert.equal(siteFilePath('/v1/me/messages/42/attachments/AAA?inline=0'), null);
    assert.equal(siteFilePath('/v1/me/messages/42/remote-images/0?x=1'), null);
    assert.equal(siteFilePath('/v1/me/messages/42'), null);
    assert.equal(siteFilePath('https://evil.example/v1/me/messages/42/remote-images/0'), null);
  });

  it("rewrites a body's cid: and held-back image paths and drops any other /v1 path", () => {
    const html = [
      '<img src="/v1/me/messages/42/attachments/AAA?inline=1" alt="logo">',
      '<img alt="x" data-skymail-remote-src="/v1/me/messages/42/remote-images/0">',
      '<img src="/v1/me/counts">',
      '<a href="https://ornek.com/v1/me">bağ</a>',
      '<img data-skymail-remote-src="https://a.example/x.png">',
      '<img src="/v1/me/messages/42/remote-images/1">',
      '<img data-skymail-remote-src="/v1/me/messages/42/attachments/AAA">',
    ].join('');
    assert.equal(
      mapBodyPaths(html),
      [
        '<img src="/api/mail/v1/me/messages/42/attachments/AAA?inline=1" alt="logo">',
        '<img alt="x" data-skymail-remote-src="/api/mail/v1/me/messages/42/remote-images/0">',
        '<img>',
        '<a href="https://ornek.com/v1/me">bağ</a>',
        '<img>',
        '<img>',
        '<img>',
      ].join(''),
    );
  });

  it('reads a request to the file route', () => {
    assert.deepEqual(fileRequest('/api/mail/v1/me/messages/42', ''), { path: '/v1/me/messages/42', kind: 'message' });
    assert.deepEqual(fileRequest('/api/mail/v1/me/messages/42/attachments/A%2FB', '?inline=1'), {
      path: '/v1/me/messages/42/attachments/A%2FB?inline=1',
      kind: 'attachment',
    });
    assert.equal(fileRequest('/api/mail/v1/me/messages/42', '?inline=1'), null);
    assert.equal(fileRequest('/api/mail/v1/me/messages/42/remote-images/1', '?a=b'), null);
    assert.equal(fileRequest('/api/mail/v1/me/messages/42/read', ''), null);
    assert.equal(fileRequest('/api/other/v1/me/messages/42', ''), null);
  });
});

const message: BackendMessage = {
  id: 42,
  thread_id: 7,
  received_at: '2026-12-03T10:42:00Z',
  subject: 'Takvim',
  preview: 'Salı uygun mu?',
  from: { name: 'Ece Ak', address: 'ece@ornek.com' },
  to: [{ address: 'ayse.yilmaz@yildizskylab.com' }],
  cc: null,
  has_attachments: true,
  state: { read: false, starred: true, archived: false, trashed: false },
};

describe('the answers as the parts draw them', () => {
  it('makes a list row of a conversation', () => {
    const row = summaryFrom({
      id: 7,
      latest_message_id: 42,
      subject: 'Takvim',
      preview: 'Salı',
      from: null,
      to: [{ name: 'Ali', address: 'ali@yildizskylab.com' }],
      last_message_at: '2026-12-03T10:42:00Z',
      message_count: 3,
      unread_count: 1,
      starred: false,
      has_attachments: true,
    });
    assert.deepEqual(row, {
      id: '7',
      from: { name: '(Gönderen yok)', address: '' },
      to: [{ name: 'Ali', address: 'ali@yildizskylab.com' }],
      subject: 'Takvim',
      preview: 'Salı',
      date: '2026-12-03T10:42:00Z',
      unread: true,
      starred: false,
      hasAttachments: true,
      threadCount: 3,
      draft: undefined,
    });
  });

  it('keeps a message without its body until the detail brings it, then maps its paths', () => {
    const bare = messageFrom(message);
    assert.equal(bare.html, undefined);
    assert.equal(bare.text, undefined);
    assert.equal(bare.unread, true);
    const full = messageFrom(message, {
      ...message,
      html: '<p>Merhaba</p><img data-skymail-remote-src="/v1/me/messages/42/remote-images/0">',
      remote_images: ['/v1/me/messages/42/remote-images/0'],
      attachments: [
        { id: 'A1', name: 'sunum.pdf', content_type: 'application/pdf', size: 10, url: '/v1/me/messages/42/attachments/A1' },
        { id: 'A2', name: 'foto.png', content_type: 'image/png', size: 10, url: '/v1/me/messages/42/attachments/A2' },
        { id: 'A3', name: 'kötü', content_type: 'image/png', size: 10, url: 'https://evil.example/x' },
        { id: 'A4', name: 'logo.png', content_type: 'image/png', size: 10, inline: true, url: '/v1/me/messages/42/attachments/A4' },
      ],
    });
    assert.equal(full.html, '<p>Merhaba</p><img data-skymail-remote-src="/api/mail/v1/me/messages/42/remote-images/0">');
    assert.equal(full.text, undefined);
    assert.equal(full.remoteImages, 1);
    assert.deepEqual(
      full.attachments?.map(({ name, href, previewHref }) => ({ name, href, previewHref })),
      [
        { name: 'sunum.pdf', href: '/api/mail/v1/me/messages/42/attachments/A1', previewHref: undefined },
        { name: 'foto.png', href: '/api/mail/v1/me/messages/42/attachments/A2', previewHref: '/api/mail/v1/me/messages/42/attachments/A2?inline=1' },
      ],
    );
    const plain = messageFrom(message, { ...message, text: 'düz', body_unavailable: true });
    assert.equal(plain.text, 'düz');
    assert.equal(plain.bodyUnavailable, true);
  });

  it("reads the team box's hint and whom a message or a row was given to", () => {
    const team = messageFrom({ ...message, hint: 'released_address', assigned_to: [{ address: 'ali@yildizskylab.com', assigned_at: 'x' }, { address: 'ali@yildizskylab.com' }] });
    assert.equal(team.hint, 'released-address');
    assert.deepEqual(team.assignedTo, ['ali@yildizskylab.com']);
    assert.equal(messageFrom(message).hint, undefined);
    assert.equal(messageFrom(message).assignedTo, undefined);
    assert.equal(teamHintOf('info'), 'to-info');
    assert.equal(teamHintOf('bcc'), 'bcc');
    assert.equal(teamHintOf('toString'), undefined);
    assert.equal(teamHintOf(null), undefined);
    const row = summaryFrom({ id: 7, latest_message_id: 42, subject: '', preview: '', last_message_at: 'x', message_count: 1, unread_count: 0, starred: false, has_attachments: false, assigned_to: ['a@yildizskylab.com', 'b@yildizskylab.com'] });
    assert.deepEqual(row.assignedTo, ['a@yildizskylab.com', 'b@yildizskylab.com']);
  });

  it('marks a message the person hid by emptying the trash (DK sees it)', () => {
    assert.equal(messageFrom({ ...message, state: { ...message.state, hidden: true } }).hidden, true);
    assert.equal(messageFrom(message).hidden, undefined);
  });

  it("cleans an attachment's name of bidirectional and control characters", () => {
    assert.equal(cleanFileName('fatura‮fdp.exe'), 'faturafdp.exe');
    assert.equal(cleanFileName('a‎b⁦c\u0007'), 'abc');
    assert.equal(cleanFileName('‮'), 'ek');
    assert.equal(attachmentFrom({ id: 'x', name: 'x‮gpj.exe', content_type: 'application/octet-stream', size: 1, url: '/v1/me/messages/1/attachments/x' })?.name, 'xgpj.exe');
  });

  it('lets the reader write only when the answer says so, and says "Salt okur" only when it says not', () => {
    assert.deepEqual(conversationAccess({ id: 7, messages: [] }), { writable: false, readOnly: false });
    assert.deepEqual(conversationAccess({ id: 7, messages: [], writable: true }), { writable: true, readOnly: false });
    assert.deepEqual(conversationAccess({ id: 7, messages: [], writable: false }), { writable: false, readOnly: true });
    assert.deepEqual(conversationAccess({ writable: 'yes' }), { writable: false, readOnly: false });
    assert.deepEqual(conversationAccess(null), { writable: false, readOnly: false });
  });
});
