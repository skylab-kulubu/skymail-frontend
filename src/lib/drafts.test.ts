import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  composeDefaultsFrom,
  draftFieldsOf,
  draftFrom,
  draftListFrom,
  draftPaths,
  draftProblemText,
  draftSaveRequest,
  draftSummary,
  draftWire,
  hasContent,
  isLostSave,
  newDraftRequest,
  ownFiles,
  savedFieldsOf,
  saysTheSame,
  textWritten,
} from './drafts';
import { textAsHtml } from '@/components/mail/compose';

const DETAIL = {
  id: 12,
  revision: 3,
  from: 'ali.veli@yildizskylab.com',
  to: [{ name: 'Ece Ak', address: 'ece@ornek.com' }],
  cc: [],
  bcc: [{ address: 'mert@ornek.com' }],
  subject: 'RE: Sponsorluk',
  kind: 'reply',
  original_id: 1002,
  quote: 'reply',
  attachment_count: 1,
  size_bytes: 4000,
  created_at: '2026-12-04T08:00:00Z',
  updated_at: '2026-12-04T08:05:00Z',
  updated_by: '11111111-1111-4111-8111-111111111111',
  body: { content_type: 'html', content: '<p>Merhaba</p>' },
  attachments: [{ id: 'AAMk-1', name: 'rapor‮fdp.exe', content_type: 'application/pdf', size: 3000 }],
};

describe('a draft as the window reads it', () => {
  it('reads a draft opened: what it says, its body and its files', () => {
    const draft = draftFrom(DETAIL);
    assert.ok(draft);
    assert.equal(draft.id, '12');
    assert.equal(draft.revision, 3);
    assert.deepEqual(draft.to, [{ name: 'Ece Ak', address: 'ece@ornek.com' }]);
    assert.deepEqual(draft.bcc, [{ address: 'mert@ornek.com' }]);
    assert.equal(draft.kind, 'reply');
    // The quote is the send's, never the draft's: what it answers is named.
    assert.equal(draft.quote, 'reply');
    assert.equal(draft.originalId, '1002');
    assert.equal(draft.bodyHtml, DETAIL.body.content);
    // A name that could read as another type loses its format characters.
    assert.deepEqual(draft.attachments, [{ id: 'AAMk-1', name: 'raporfdp.exe', contentType: 'application/pdf', size: 3000 }]);
  });

  it('refuses what is not a draft, and keeps a text body as lines', () => {
    assert.equal(draftFrom(null), null);
    assert.equal(draftFrom({ ...DETAIL, id: '12' }), null);
    assert.equal(draftFrom({ ...DETAIL, revision: 0 }), null);
    assert.equal(draftFrom({ ...DETAIL, body: { content_type: 'text', content: 'a <b>\n\nb' } })?.bodyHtml, '<div>a &lt;b&gt;</div><div><br></div><div>b</div>');
    assert.equal(textAsHtml(''), '<div><br></div>');
    // A draft made before quotes went to the send, or a new message: nothing quoted.
    assert.equal(draftFrom({ ...DETAIL, quote: undefined })?.quote, 'none');
    assert.equal(draftFrom({ ...DETAIL, quote: 'all' })?.quote, 'none');
  });

  it('passes the browser only the fields it reads', () => {
    const wire = draftWire(DETAIL);
    assert.ok(wire);
    assert.equal('updated_by' in wire, false);
    assert.equal(wire.original_id, 1002);
    assert.equal(wire.quote, 'reply');
    assert.deepEqual(draftFrom(wire), draftFrom(DETAIL));
    assert.equal(draftWire({ code: 'mail.draft_not_found' }), null);
  });

  it('lists drafts as rows of the drafts view', () => {
    const page = draftListFrom({ items: [DETAIL, { nope: true }], page: 2, page_size: 50, has_more: true });
    assert.deepEqual(page && { count: page.items.length, page: page.page, more: page.hasMore }, { count: 1, page: 2, more: true });
    const row = draftSummary(page!.items[0]);
    assert.equal(row.draft, true);
    assert.equal(row.id, '12');
    assert.equal(row.preview, 'Yanıt');
    assert.equal(draftSummary({ ...page!.items[0], lastSendId: '6f0e5c9a-1b2c-4d3e-8f90-a1b2c3d4e5f6' }).preview, 'Gönderilemedi');
    assert.equal(row.hasAttachments, true);
    assert.equal(row.date, DETAIL.updated_at);
  });

  it("reads a reply's defaults", () => {
    assert.deepEqual(composeDefaultsFrom({ from: 'a@yildizskylab.com', to: [{ address: 'b@ornek.com' }], subject: 'RE: x', extra: 1 }), {
      from: 'a@yildizskylab.com',
      to: [{ address: 'b@ornek.com' }],
      cc: [],
      subject: 'RE: x',
      attachments: [],
    });
    assert.equal(composeDefaultsFrom({ to: [] }), null);
  });
});

describe('saving a draft', () => {
  const fields = draftFieldsOf({
    from: 'ali.veli@yildizskylab.com',
    to: [
      { address: 'ece@ornek.com', valid: true },
      { address: 'yanlis@', valid: false },
    ],
    cc: [],
    bcc: [],
    subject: 'Konu',
    bodyHtml: '<div>Metin</div>',
  });

  it('keeps only the addresses it can save', () => {
    assert.deepEqual(fields.to, [{ address: 'ece@ornek.com' }]);
  });

  it('makes a new draft from everything the window says', () => {
    assert.deepEqual(newDraftRequest(fields), {
      from: 'ali.veli@yildizskylab.com',
      to: [{ address: 'ece@ornek.com' }],
      cc: [],
      bcc: [],
      subject: 'Konu',
      body: { content_type: 'html', content: '<div>Metin</div>' },
    });
  });

  it('saves only what changed, with the revision it changes; nothing when nothing did', () => {
    assert.equal(draftSaveRequest(fields, fields, 4), null);
    assert.deepEqual(draftSaveRequest(fields, { ...fields, subject: 'Yeni' }, 4), { subject: 'Yeni', revision: 4 });
    assert.deepEqual(draftSaveRequest(fields, { ...fields, bodyHtml: '<div>Metin 2</div>', cc: [{ address: 'x@ornek.com' }] }, 5), {
      cc: [{ address: 'x@ornek.com' }],
      body: { content_type: 'html', content: '<div>Metin 2</div>' },
      revision: 5,
    });
    // Kimden is never changed by a save.
    assert.equal(draftSaveRequest(fields, { ...fields, from: 'info@yildizskylab.com' }, 4), null);
    // A name added to an address is a change.
    assert.deepEqual(draftSaveRequest(fields, { ...fields, to: [{ name: 'Ece', address: 'ece@ornek.com' }] }, 4), { to: [{ name: 'Ece', address: 'ece@ornek.com' }], revision: 4 });
  });

  it('compares a draft read back with the window as saved', () => {
    const saved = savedFieldsOf(draftFrom(DETAIL)!);
    assert.equal(saved.bodyHtml, DETAIL.body.content);
    assert.deepEqual(draftSaveRequest(saved, saved, 3), null);
  });

  it("tells a reply's written text from its given recipients", () => {
    assert.equal(textWritten({ bodyHtml: '<div><br></div><div data-signature="">--<br>Ali</div>' }), false);
    assert.equal(textWritten({ bodyHtml: '<div>Olur.</div><div data-signature="">--<br>Ali</div>' }), true);
  });

  it('does not keep an empty window: the signature alone is not a text', () => {
    const empty = { from: 'a@yildizskylab.com', to: [], cc: [], bcc: [], subject: '', bodyHtml: '<div><br></div><div data-signature="">--<br><b>Ali</b></div>' };
    assert.equal(hasContent(empty), false);
    assert.equal(hasContent({ ...empty, bodyHtml: `<div>Merhaba</div>${empty.bodyHtml}` }), true);
    assert.equal(hasContent({ ...empty, subject: ' x ' }), true);
    assert.equal(hasContent({ ...empty, to: [{ address: 'b@ornek.com' }] }), true);
  });
});

describe("a box's calls", () => {
  it('are the same under /v1/me and /v1/team', () => {
    const me = draftPaths('personal');
    const team = draftPaths('team');
    assert.equal(me.drafts, '/v1/me/drafts');
    assert.equal(team.drafts, '/v1/team/drafts');
    assert.equal(me.send('12', 3), '/v1/me/drafts/12/send?revision=3');
    assert.equal(team.remove('12', 3), '/v1/team/drafts/12?revision=3');
    assert.equal(me.answer('1002', 'reply-all'), '/v1/me/messages/1002/reply-all');
    assert.equal(me.composeDefaults('1002', 'forward'), '/v1/me/messages/1002/compose?mode=forward');
    assert.equal(me.attachment('12', 'AA/Mk=='), '/v1/me/drafts/12/attachments/AA%2FMk%3D%3D');
    assert.equal(team.sendRecord('6f0e5c9a-1b2c-4d3e-8f90-a1b2c3d4e5f6'), '/v1/team/sends/6f0e5c9a-1b2c-4d3e-8f90-a1b2c3d4e5f6');
  });

  it('say their refusals in Turkish', () => {
    assert.equal(draftProblemText('mail.too_many_drafts', 409), 'En çok 200 taslak olabilir; Taslaklar’dan eskileri sil.');
    assert.equal(draftProblemText('mail.draft_changed', 409), 'Taslak başka bir pencerede değişti.');
    assert.equal(draftProblemText('mail.original_gone', 409), 'Yanıtlanan ileti artık yok.');
    assert.equal(draftProblemText('mail.original_gone', 409, 'forward'), 'İletilen ileti artık yok.');
    assert.equal(draftProblemText('', 0), 'Taslak kaydedilemedi; bağlantı geri gelince yeniden denenecek.');
    assert.equal(draftProblemText('', 401), 'Oturumun sona erdi. Sayfayı yenileyip yeniden gir.');
  });
});

describe('a save whose answer never came', () => {
  const sent = { from: 'ali.veli@yildizskylab.com', to: [{ address: 'ece@ornek.com' }], cc: [], bcc: [], subject: 'Afiş', bodyHtml: '<div>Merhaba &amp; <b>selam</b></div><div data-signature="">--<br>Ali</div>' };
  const read = (patch: Record<string, unknown> = {}) =>
    draftFrom({ id: 12, revision: 4, from: sent.from, to: sent.to, cc: [], bcc: [], subject: 'Afiş', body: { content_type: 'html', content: '<html><body>\n<div>Merhaba&nbsp;&amp; <strong>selam</strong></div>\n<div>--<br/>Ali</div></body></html>' }, ...patch })!;

  it('is found on the draft: the next revision, saying what was sent, in the backend’s own markup', () => {
    assert.equal(isLostSave(read(), 3, sent), true);
  });

  it('says the same whatever the markup; another word, recipient or subject does not', () => {
    const held = savedFieldsOf(read());
    assert.equal(saysTheSame(sent, held), true);
    assert.equal(saysTheSame(sent, { ...held, bodyHtml: held.bodyHtml.replace('selam', 'selamlar') }), false);
    assert.equal(saysTheSame(sent, { ...held, cc: [{ address: 'ali@ornek.com' }] }), false);
    assert.equal(saysTheSame(sent, { ...held, subject: 'Afiş 2' }), false);
  });

  it('is not another window’s change, nor a save that never arrived', () => {
    assert.equal(isLostSave(read({ revision: 3 }), 3, sent), false);
    assert.equal(isLostSave(read({ revision: 5 }), 3, sent), false);
    assert.equal(isLostSave(read({ subject: 'Afiş 2' }), 3, sent), false);
    assert.equal(isLostSave(read({ to: [] }), 3, sent), false);
    assert.equal(isLostSave(read({ body: { content_type: 'html', content: '<div>Başka metin</div>' } }), 3, sent), false);
  });
});

describe('ownFiles', () => {
  const held = (id: string, name: string) => ({ id, name, contentType: 'application/pdf', size: 1 });
  const failed = (name: string) => ({ name, status: 'error' });

  it('keeps a file that did not upload, and drops the one the draft got after all', () => {
    const old = { name: 'eski.pdf', status: 'ready', serverId: 'g1' };
    const list = [old, failed('a.pdf'), failed('b.pdf')];
    assert.deepEqual(ownFiles(list, [held('g1', 'eski.pdf')]), [failed('a.pdf'), failed('b.pdf')]);
    assert.deepEqual(ownFiles(list, [held('g1', 'eski.pdf'), held('g2', 'a.pdf')]), [failed('b.pdf')]);
  });

  it('tells files of one name apart: a known one of the draft is not the failed one', () => {
    const list = [{ name: 'a.pdf', status: 'ready', serverId: 'g1' }, failed('a.pdf'), failed('a.pdf')];
    assert.equal(ownFiles(list, [held('g1', 'a.pdf')]).length, 2);
    assert.equal(ownFiles(list, [held('g1', 'a.pdf'), held('g2', 'a.pdf')]).length, 1);
  });

  it('keeps a file still on its way; a name written in another Unicode form is the same', () => {
    assert.deepEqual(ownFiles([{ name: 'a.pdf', status: 'uploading' }], [held('g1', 'a.pdf')]), [{ name: 'a.pdf', status: 'uploading' }]);
    assert.deepEqual(ownFiles([failed('afi\u0073\u0327.pdf')], [held('g1', 'afi\u015f.pdf')]), []);
  });
});
