import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { accessOf, ROLE } from './access';
import {
  fromOptions,
  keepsKey,
  retryAfterSeconds,
  sendMessageOf,
  sendOutcome,
  sendProblemFrom,
  sendProblemText,
  sendRecordFrom,
  sendSignature,
  validIdempotencyKey,
  waitText,
} from './send';

const ID = '6f0e5c9a-1b2c-4d3e-8f90-a1b2c3d4e5f6';
const own = { address: 'ali.veli@yildizskylab.com', state: 'active' as const };

describe('whom the person sends as', () => {
  it('a DK member with an address of their own: that address alone, never info@', () => {
    const dk = accessOf({ roles: [ROLE.read], address: own });
    assert.deepEqual(fromOptions(dk, { teamSend: false }), [{ address: own.address }]);
    assert.deepEqual(fromOptions(dk, { teamSend: true }), [{ address: own.address }]);
  });

  it('YK: their own address, and info@ once sending as it is there', () => {
    const yk = accessOf({ roles: [ROLE.manage], address: own });
    assert.deepEqual(fromOptions(yk, { teamSend: false }), [{ address: own.address }]);
    assert.deepEqual(
      fromOptions(yk, { teamSend: true }).map((option) => option.address),
      [own.address, 'info@yildizskylab.com'],
    );
  });

  it('in a box: "Benim postalarım" from their own address alone; "info@ / Sahipsiz" info@ first', () => {
    const yk = accessOf({ roles: [ROLE.manage], address: own });
    assert.deepEqual(fromOptions(yk, { teamSend: true }, 'personal'), [{ address: own.address }]);
    assert.deepEqual(
      fromOptions(yk, { teamSend: true }, 'team').map((option) => option.address),
      ['info@yildizskylab.com', own.address],
    );
    assert.deepEqual(fromOptions(accessOf({ roles: [ROLE.read], address: own }), { teamSend: true }, 'team'), [{ address: own.address }]);
  });

  it('nobody sends from an address that is not active, and YK without one has nothing until info@ sending', () => {
    assert.deepEqual(fromOptions(accessOf({ roles: [ROLE.use], address: { ...own, state: 'pending' } }), { teamSend: true }), []);
    assert.deepEqual(fromOptions(accessOf({ roles: [ROLE.manage], address: null }), { teamSend: false }), []);
  });
});

describe('the message as the backend takes it', () => {
  it('keeps names, trims the subject and sends the body as HTML', () => {
    const message = sendMessageOf({
      from: own.address,
      to: [{ name: 'Ece Ak', address: 'ece@ornek.com', valid: true }],
      cc: [{ address: 'mert@ornek.com', valid: true }],
      bcc: [],
      subject: '  Sponsorluk ',
      bodyHtml: '<div>Merhaba</div>',
    });
    assert.deepEqual(message, {
      from: own.address,
      to: [{ name: 'Ece Ak', address: 'ece@ornek.com' }],
      cc: [{ address: 'mert@ornek.com' }],
      bcc: [],
      subject: 'Sponsorluk',
      body: { content_type: 'html', content: '<div>Merhaba</div>' },
    });
  });

  it('tells the same message and files apart from another', () => {
    const message = sendMessageOf({ from: own.address, to: [], cc: [], bcc: [], subject: 'a', bodyHtml: '' });
    const one = sendSignature(message, [{ name: 'a.pdf', size: 10 }]);
    assert.equal(one, sendSignature(message, [{ name: 'a.pdf', size: 10 }]));
    assert.notEqual(one, sendSignature(message, [{ name: 'a.pdf', size: 11 }]));
    assert.notEqual(one, sendSignature({ ...message, subject: 'b' }, [{ name: 'a.pdf', size: 10 }]));
  });
});

describe('the Idempotency-Key', () => {
  it('takes 1 to 255 visible ASCII characters', () => {
    assert.equal(validIdempotencyKey(ID), true);
    assert.equal(validIdempotencyKey(''), false);
    assert.equal(validIdempotencyKey('a b'), false);
    assert.equal(validIdempotencyKey('ç'), false);
    assert.equal(validIdempotencyKey('a'.repeat(256)), false);
  });

  it('is kept only for the same message after a passing failure or no answer', () => {
    assert.equal(keepsKey('retry', true), true);
    assert.equal(keepsKey('noAnswer', true), true);
    assert.equal(keepsKey('retry', false), false);
    for (const last of ['accepted', 'inProgress', 'refused', null] as const) assert.equal(keepsKey(last, true), false);
  });
});

describe('how a send ended', () => {
  it('reads a record and nothing that is not one', () => {
    assert.deepEqual(sendRecordFrom({ id: ID, state: 'confirmed', from: own.address, message_id: 42, error: 'x' }), {
      id: ID,
      state: 'confirmed',
      from: own.address,
      retryable: false,
      messageId: 42,
    });
    assert.equal(sendRecordFrom({ id: 'x', state: 'sent' }), null);
    assert.equal(sendRecordFrom({ id: ID, state: 'gone' }), null);
  });

  it('accepted, still in progress, retry later, no answer, refused', () => {
    assert.deepEqual(sendOutcome(202, { id: ID, state: 'unknown' }, null), { kind: 'accepted', record: { id: ID, state: 'unknown', from: '', retryable: false } });
    assert.deepEqual(sendOutcome(409, { code: 'mail.send_in_progress', params: { send_id: ID } }, '2'), { kind: 'inProgress', sendId: ID });
    const retry = sendOutcome(503, { code: 'mail.graph_busy', params: { retryable: true, send_id: ID } }, '25');
    assert.equal(retry.kind, 'retry');
    assert.equal(retry.kind === 'retry' && retry.waitSeconds, 25);
    assert.deepEqual(sendOutcome(0, null, null), { kind: 'noAnswer' });
    assert.deepEqual(sendOutcome(504, {}, null), { kind: 'noAnswer' });
    const denied = sendOutcome(409, { code: 'mail.send_as_denied', params: { retryable: false } }, null);
    assert.equal(denied.kind, 'refused');
    const limited = sendOutcome(429, { code: 'mail.rate_limited', params: { limit: 'messages_per_minute', max: 10 } }, '40');
    assert.deepEqual(limited.kind === 'refused' && limited.waitSeconds, 40);
  });

  it('a timeout or server error without the backend\'s problem body is no answer: the same key stays', () => {
    for (const status of [408, 500, 502, 503, 520, 522, 524]) {
      assert.deepEqual(sendOutcome(status, null, null), { kind: 'noAnswer' }, String(status));
      assert.deepEqual(sendOutcome(status, '<html>Bad gateway</html>', null), { kind: 'noAnswer' }, String(status));
      assert.equal(keepsKey(sendOutcome(status, null, null).kind, true), true);
    }
    // The backend's own refusal is one, with its code.
    assert.equal(sendOutcome(503, { code: 'server.service_unavailable' }, '30').kind, 'refused');
    assert.equal(sendOutcome(400, null, null).kind, 'refused');
  });

  it('keeps only the code and the params the window reads, never the backend\'s message', () => {
    const problem = sendProblemFrom(400, { code: 'mail.attachment_blocked', message: 'x', params: { index: 1, other: 'y', nested: {} } });
    assert.deepEqual(problem, { status: 400, code: 'mail.attachment_blocked', params: { index: 1 } });
    assert.equal(sendProblemFrom(500, '<html>').code, '');
  });
});

describe('what the window says', () => {
  const text = (status: number, body: unknown, files: { name: string }[] = [], wait?: number) => sendProblemText(sendProblemFrom(status, body), files, wait);

  it('the limits, with the wait', () => {
    assert.equal(text(429, { code: 'mail.rate_limited', params: { limit: 'messages_per_minute', max: 10, retry_after: 42 } }), 'Dakikada en çok 10 ileti gönderebilirsin. 42 sn sonra yeniden dene.');
    assert.equal(text(429, { code: 'mail.rate_limited', params: { limit: 'recipients_per_day', max: 300 } }, [], 7200), '24 saatte en çok 300 alıcıya gönderebilirsin. 2 sa sonra yeniden dene.');
    assert.equal(text(429, { code: 'mail.rate_limited', params: { limit: 'bytes_per_5_minutes', max: 50 } }, [], 90), '5 dakikada en çok 50 MB gönderebilirsin. 2 dk sonra yeniden dene.');
    assert.equal(text(429, { code: 'mail.rate_limited', params: { limit: 'concurrent_sends' } }, [], 5), 'Önceki iletin hâlâ gönderiliyor; o gidince yenisini gönder.');
  });

  it("the club box's limit (ticket 40): a refusal, said with the wait; the next try is a new message", () => {
    const body = { code: 'mail.mailbox_rate_limited', params: { limit: 'external_recipients_per_day', max: 800 } };
    assert.equal(text(429, body, [], 3600), 'Kulüp kutusunun gönderim sınırı doldu (günde 800 dış alıcı). 1 sa sonra yeniden dene.');
    assert.equal(text(429, { ...body, params: { limit: 'messages_per_minute', max: 25 } }, [], 30), 'Kulüp kutusunun gönderim sınırı doldu (dakikada 25 ileti). 30 sn sonra yeniden dene.');
    const outcome = sendOutcome(429, body, '3600');
    assert.equal(outcome.kind, 'refused');
    assert.equal(keepsKey(outcome.kind, true), false);
  });

  it("a reply's and a draft's refusals", () => {
    assert.equal(text(409, { code: 'mail.original_gone' }), 'Yanıtlanan ileti artık yok.');
    assert.equal(sendProblemText(sendProblemFrom(409, { code: 'mail.original_gone' }), [], undefined, 'forward'), 'İletilen ileti artık yok.');
    assert.equal(sendProblemText(sendProblemFrom(404, { code: 'mail.not_found' }), [], undefined, 'forward'), 'İletilen ileti bulunamadı.');
    assert.equal(text(409, { code: 'mail.draft_changed', params: { revision: 4 } }), 'Taslak başka bir pencerede değişti.');
    assert.equal(sendProblemFrom(409, { code: 'mail.draft_changed', params: { revision: 4 } }).params.revision, 4);
    assert.equal(sendProblemFrom(413, { code: 'mail.too_large', params: { part: 'body' } }).params.part, 'body');
  });

  it("Exchange refusing the address, a blocked file by name, the session's end", () => {
    assert.equal(text(409, { code: 'mail.send_as_denied' }), "Adresin Exchange'te henüz yok.");
    assert.equal(text(400, { code: 'mail.attachment_blocked', params: { index: 1 } }, [{ name: 'a.pdf' }, { name: 'kur.exe' }]), '“kur.exe” gönderilemez: programlar ve betikler ek olamaz.');
    assert.equal(text(413, { code: 'mail.too_large' }), 'İleti eklerle birlikte en çok 25 MB olabilir.');
    assert.equal(text(401, null), 'Oturumun sona erdi. Sayfayı yenileyip yeniden gir.');
    assert.equal(text(500, { code: 'something.new' }), 'İleti gönderilemedi.');
  });

  it('waits in seconds, minutes and hours', () => {
    assert.equal(waitText(1), '1 sn');
    assert.equal(waitText(90), '2 dk');
    assert.equal(waitText(3601), '2 sa');
    assert.equal(retryAfterSeconds('30'), 30);
    assert.equal(retryAfterSeconds('Wed, 21 Oct 2026 07:28:00 GMT'), null);
    assert.equal(retryAfterSeconds(null), null);
  });
});
