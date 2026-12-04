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
