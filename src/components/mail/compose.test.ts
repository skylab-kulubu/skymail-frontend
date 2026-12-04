import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { draftProblems, draftProblemText, MAX_MESSAGE_BYTES, sanitizeEditorHtml, sanitizeSignature, signatureBlock, textAsHtml, type ComposerDraft } from './compose';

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

  it('drops scripts with their content, and handlers, styles and unsafe links, keeping other text escaped', () => {
    assert.equal(sanitizeSignature('<script>alert(1)</script>'), '');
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

describe('the starting text of the writing window', () => {
  it('keeps quotes, lists, emphasis and links, without any attribute', () => {
    assert.equal(
      sanitizeEditorHtml('<blockquote style="x"><p class="q">Merhaba <b>Ece</b></p><ul><li>bir</li></ul><a href="https://ornek.com" target="_top">bağ</a></blockquote>'),
      '<blockquote><p>Merhaba <b>Ece</b></p><ul><li>bir</li></ul><a href="https://ornek.com">bağ</a></blockquote>',
    );
  });

  it('drops images, styles, scripts, frames, forms and handlers', () => {
    assert.equal(sanitizeEditorHtml('<img src="https://iz.example/p.gif">a'), 'a');
    assert.equal(sanitizeEditorHtml('<style>body{background:url(https://iz.example)}</style>b'), 'b');
    assert.equal(sanitizeEditorHtml('<script>alert(1)</script><SCRIPT >x</SCRIPT >c'), 'c');
    assert.equal(sanitizeEditorHtml('<iframe src="https://x"></iframe><svg onload=alert(1)><image href="https://x"/></svg>d'), 'd');
    assert.equal(sanitizeEditorHtml('<div onmouseover="alert(1)">e</div>'), '<div>e</div>');
    assert.equal(sanitizeEditorHtml('<form action="https://x"><input value="y"></form>f'), 'f');
    assert.equal(sanitizeEditorHtml('<a href=" JaVaScRiPt:alert(1)">g</a>'), '<a>g</a>');
    assert.equal(sanitizeEditorHtml('<!-- <img src=x onerror=alert(1)> -->h'), '&lt;!--  --&gt;h');
  });

  it('holds no rule or quote of the original: a reply\'s quote is the send\'s, shown apart (pasted HTML goes through the same list)', () => {
    assert.equal(sanitizeEditorHtml('<p>a</p><hr><div>b</div>'), '<p>a</p><div>b</div>');
    assert.equal(sanitizeEditorHtml('<meta charset="utf-8"><span style="color:red">kopya</span><table><tr><td>hücre</td></tr></table>'), '<span>kopya</span>hücre');
    assert.equal(textAsHtml('a <b>\n'), '<div>a &lt;b&gt;</div><div><br></div>');
  });
});
