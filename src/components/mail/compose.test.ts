import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { draftProblems, draftProblemText, MAX_MESSAGE_BYTES, sanitizeSignature, signatureBlock, type ComposerDraft } from './compose';

const draft = (patch: Partial<ComposerDraft> = {}): ComposerDraft => ({
  from: 'ayse.yilmaz@yildizskylab.com',
  to: [{ address: 'ece@ornek.com', valid: true }],
  cc: [],
  bcc: [],
  subject: 'Konu',
  bodyHtml: '<div>Merhaba</div>',
  ...patch,
});

describe('what keeps a draft from going out', () => {
  it('lets a draft with a valid recipient go, subject or not', () => {
    assert.deepEqual(draftProblems(draft()), []);
    assert.deepEqual(draftProblems(draft({ subject: '' })), []);
    assert.deepEqual(draftProblems(draft({ to: [], bcc: [{ address: 'ece@ornek.com', valid: true }] })), []);
  });

  it('needs a recipient, valid addresses, at most 100 recipients and 25 MB', () => {
    assert.deepEqual(draftProblems(draft({ to: [] })), [{ kind: 'no-recipient' }]);
    assert.deepEqual(draftProblems(draft({ cc: [{ address: 'yanlis@', valid: false }] })), [{ kind: 'invalid-recipient', addresses: ['yanlis@'] }]);
    const many = Array.from({ length: 101 }, (_, index) => ({ address: `kisi${index}@ornek.com`, valid: true }));
    assert.deepEqual(draftProblems(draft({ to: many })), [{ kind: 'too-many-recipients', count: 101 }]);
    assert.deepEqual(draftProblems(draft(), MAX_MESSAGE_BYTES + 1), [{ kind: 'too-large', bytes: MAX_MESSAGE_BYTES + 1 }]);
  });

  it('says each problem in one line', () => {
    assert.equal(draftProblemText({ kind: 'no-recipient' }), 'En az bir alıcı yaz.');
    assert.equal(draftProblemText({ kind: 'invalid-recipient', addresses: ['a@', 'b@'] }), 'Geçersiz adres: a@, b@');
  });
});

describe('the signature', () => {
  it('keeps bold, italic, links and lines', () => {
    assert.equal(
      sanitizeSignature('<b>Ayşe</b><br/><i>YK</i><br><a href="https://yildizskylab.com" onclick="x()">site</a>'),
      '<b>Ayşe</b><br><i>YK</i><br><a href="https://yildizskylab.com">site</a>',
    );
  });

  it('drops scripts, handlers, styles and unsafe links, keeping their text escaped', () => {
    assert.equal(sanitizeSignature('<script>alert(1)</script>'), 'alert(1)');
    assert.equal(sanitizeSignature('<img src=x onerror=alert(1)>Ad'), 'Ad');
    assert.equal(sanitizeSignature('<a href="javascript:alert(1)">x</a>'), '<a>x</a>');
    assert.equal(sanitizeSignature('<b style="color:red">x</b>'), '<b>x</b>');
    assert.equal(sanitizeSignature('1 < 2 & 3 > 2 &amp; <img src=x onerror=alert(1)'), '1 &lt; 2 &amp; 3 &gt; 2 &amp; &lt;img src=x onerror=alert(1)');
  });

  it('sits in its own block under the text', () => {
    assert.equal(signatureBlock('<b>SKY LAB</b>'), '<div data-signature="">--<br><b>SKY LAB</b></div>');
    assert.equal(signatureBlock(undefined), '<div data-signature=""></div>');
  });
});
