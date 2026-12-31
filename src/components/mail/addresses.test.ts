import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { addRecipients, isClubAddress, isValidAddress, parseRecipients, recipientKeyAction, suggestRecipients } from './addresses';

describe('reading recipients', () => {
  it('takes bare addresses and "Ad <adres>", split on commas, semicolons and lines', () => {
    assert.deepEqual(parseRecipients('Ece Ak <Ece@Ornek.com>; ali.veli@yildizskylab.com,\n "Mert Demir" <mert@ornek.edu.tr>'), [
      { name: 'Ece Ak', address: 'ece@ornek.com', valid: true },
      { address: 'ali.veli@yildizskylab.com', valid: true },
      { name: 'Mert Demir', address: 'mert@ornek.edu.tr', valid: true },
    ]);
  });

  it('keeps an address it cannot send to, marked invalid', () => {
    assert.deepEqual(parseRecipients('yanlis-adres@, a@b'), [
      { address: 'yanlis-adres@', valid: false },
      { address: 'a@b', valid: false },
    ]);
    assert.equal(isValidAddress('ad..soyad@ornek.com'), false);
    assert.equal(isValidAddress('ad soyad@ornek.com'), false);
    assert.equal(isValidAddress('ad.soyad@ornek.com.tr'), true);
  });

  it('drops a mailto: prefix and empty pieces', () => {
    assert.deepEqual(parseRecipients('mailto:ece@ornek.com,, ;'), [{ address: 'ece@ornek.com', valid: true }]);
  });

  it('keeps a comma or a semicolon inside a quoted name', () => {
    assert.deepEqual(parseRecipients('"Doğan, Ahmet" <a@ornek.com>, "Ak; \\"Ece\\"" <ece@ornek.com>;ali@ornek.com'), [
      { name: 'Doğan, Ahmet', address: 'a@ornek.com', valid: true },
      { name: 'Ak; "Ece"', address: 'ece@ornek.com', valid: true },
      { address: 'ali@ornek.com', valid: true },
    ]);
    // A quote never closed holds nothing together.
    assert.deepEqual(parseRecipients('"Doğan <a@ornek.com>, ali@ornek.com').map(({ address }) => address), ['a@ornek.com', 'ali@ornek.com']);
    assert.deepEqual(parseRecipients('"Doğan <a@ornek.com>, "Ak <b@ornek.com>').map(({ address }) => address), ['a@ornek.com', 'b@ornek.com']);
    assert.deepEqual(parseRecipients('"Doğan <a@ornek.com>, "Ak, Ece" <ece@ornek.com>').map(({ address }) => address), ['a@ornek.com', 'ece@ornek.com']);
    // Nor does one inside a name written without quotes.
    assert.deepEqual(parseRecipients('Ali "Can <a@ornek.com>, Ece" <ece@ornek.com>').map(({ address }) => address), ['a@ornek.com', 'ece@ornek.com']);
    assert.deepEqual(parseRecipients('"Doğan <a@ornek.com>\nali@ornek.com, "Ak, Ece" <ece@ornek.com>').map(({ address }) => address), ['a@ornek.com', 'ali@ornek.com', 'ece@ornek.com']);
  });

  it('writes a capital İ in an address as i, composed or not', () => {
    for (const typed of ['BİLGİ@x.com', 'BI\u0307LGI\u0307@x.com', 'bi\u0307lgi\u0307@x.com', 'mailto:BİLGİ@X.com', 'BILGI@x.com']) {
      assert.deepEqual(parseRecipients(typed), [{ address: 'bilgi@x.com', valid: true }], typed);
    }
    assert.deepEqual(parseRecipients('İrem İnce <İREM@x.com>'), [{ name: 'İrem İnce', address: 'irem@x.com', valid: true, respelled: true }]);
  });

  it('adds each address once', () => {
    const one = { address: 'ece@ornek.com', valid: true };
    assert.deepEqual(addRecipients([one], [{ address: 'ECE@ornek.com', valid: true }, { address: 'ali@ornek.com', valid: true }]), [
      one,
      { address: 'ali@ornek.com', valid: true },
    ]);
  });

  it('knows a club address', () => {
    assert.equal(isClubAddress('info@yildizskylab.com'), true);
    assert.equal(isClubAddress('ece@ornek.com'), false);
  });
});

describe('suggestions', () => {
  const known = [
    { name: 'Zeynep Arslan', address: 'zeynep.arslan@yildizskylab.com' },
    { name: 'Işıl Çelik', address: 'isil@ornek.com' },
    { address: 'burak.k@ornek.net' },
  ];

  it('matches the start of any word of the name or the address, ignoring accents', () => {
    assert.deepEqual(suggestRecipients('ars', known).map((s) => s.address), ['zeynep.arslan@yildizskylab.com']);
    assert.deepEqual(suggestRecipients('celik', known).map((s) => s.address), ['isil@ornek.com']);
    assert.deepEqual(suggestRecipients('isil', known).map((s) => s.address), ['isil@ornek.com']);
    assert.deepEqual(suggestRecipients('burak', known).map((s) => s.address), ['burak.k@ornek.net']);
  });

  it('leaves out chosen addresses and offers nothing for an empty query', () => {
    assert.deepEqual(suggestRecipients('zey', known, [{ address: 'zeynep.arslan@yildizskylab.com' }]), []);
    assert.deepEqual(suggestRecipients('  ', known), []);
  });
});

describe('keys in the recipient box', () => {
  const at = (key: string, value = 'ece@ornek.com', highlighted = false, chips = 1) => recipientKeyAction({ key, value, highlighted, chips });

  it('makes a chip on Enter, comma, semicolon and Tab, and takes a highlighted suggestion first', () => {
    assert.equal(at('Enter'), 'commit');
    assert.equal(at(','), 'commit');
    assert.equal(at(';'), 'commit');
    assert.equal(at('Tab'), 'commit');
    assert.equal(at('Enter', 'ec', true), 'choose');
    assert.equal(at('Tab', 'ec', true), 'choose');
  });

  it('leaves a comma or a semicolon inside a quoted name in the text', () => {
    assert.equal(at(',', '"Doğan'), null);
    assert.equal(at(';', '"Doğan'), null);
    assert.equal(at(',', '"Doğan, Ahmet" <a@ornek.com>'), 'commit');
    assert.equal(at(',', 'Ali "Can" Ak "x <a@ornek.com>'), 'commit');
    assert.equal(at('Enter', '"Doğan'), 'commit');
  });

  it('lets Enter and Tab through when nothing is typed', () => {
    assert.equal(at('Enter', ''), null);
    assert.equal(at('Tab', '  '), null);
  });

  it('removes the last chip on Backspace only in an empty box', () => {
    assert.equal(at('Backspace', ''), 'remove-last');
    assert.equal(at('Backspace', 'e'), null);
    assert.equal(at('Backspace', '', false, 0), null);
  });

  it('moves through and closes the suggestions', () => {
    assert.equal(at('ArrowDown'), 'next');
    assert.equal(at('ArrowUp'), 'previous');
    assert.equal(at('Escape'), 'close');
    assert.equal(at('a'), null);
  });
});
