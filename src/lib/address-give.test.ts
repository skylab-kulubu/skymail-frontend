import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { addressFailureText } from './address-admin';
import {
  firstSuggestion,
  givenText,
  localPartOf,
  localPartProblem,
  memberHint,
  memberQueryOk,
  membersFrom,
  nameWords,
  searchFailureText,
  suggestedLocalPart,
  suggestionProblem,
  suggestionsFrom,
} from './address-give';

const GULSEN = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
const AYSE = '4c2a9e17-5b3d-4f60-8a21-7e9d0c3b5f12';

describe('Adres ver: members', () => {
  it('keeps the rows of GET /v1/members it can show', () => {
    const members = membersFrom([
      { sub: GULSEN, given_name: 'Gülşen', family_name: 'Öztürk', name: 'Gülşen Öztürk', in_yk: false, school_email: 'g***@std.yildiz.edu.tr', address: null, address_state: null },
      { sub: AYSE, given_name: 'Ayşe', family_name: 'Yılmaz', name: '', in_yk: true, school_email: null, address: 'ayse.yilmaz@yildizskylab.com', address_state: 'active' },
      { sub: 'not-a-sub', given_name: 'X', family_name: 'Y', name: 'X Y' },
      { sub: '1d2e3f4a-5b6c-4d7e-8f9a-0b1c2d3e4f5a', given_name: '', family_name: '', name: '' },
      null,
    ]);
    assert.deepEqual(
      members.map((m) => [m.name, m.inYk, m.schoolEmail, m.address, m.addressState]),
      [
        ['Gülşen Öztürk', false, 'g***@std.yildiz.edu.tr', null, null],
        ['Ayşe Yılmaz', true, null, 'ayse.yilmaz@yildizskylab.com', 'active'],
      ],
    );
    assert.deepEqual(membersFrom({}), []);
    assert.equal(memberHint(members[0]), 'g***@std.yildiz.edu.tr');
    assert.equal(memberHint(members[1]), 'YK · adresi var');
  });

  it('searches only what the backend takes: a word of 2 letters or digits, at most 64 characters', () => {
    assert.equal(memberQueryOk('g'), false);
    assert.equal(memberQueryOk(' g u '), false);
    assert.equal(memberQueryOk('gü'), true);
    assert.equal(memberQueryOk('a ka'), true);
    assert.equal(memberQueryOk('ş'.repeat(64)), true);
    assert.equal(memberQueryOk('ş'.repeat(65)), false);
  });
});

describe('Adres ver: the address', () => {
  it('folds the name as skymail-backend does: Turkish letters to ASCII, every given name, the family name', () => {
    assert.deepEqual(nameWords("Gülşen-Ayşe O'Neil"), ['gulsen', 'ayse', 'oneil']);
    assert.equal(suggestedLocalPart('Kağan', 'Kıvanç'), 'kagan.kivanc');
    assert.equal(suggestedLocalPart('İsmail Çağrı', 'ŞAHİN'), 'ismail.cagri.sahin');
    assert.equal(suggestedLocalPart('Ünal', 'Işık'), 'unal.isik');
    assert.equal(suggestedLocalPart('José', 'Müller'), 'jose.muller');
    assert.equal(suggestedLocalPart('', 'Öztürk'), '');
  });

  it('takes what is typed lower-cased, without the club domain', () => {
    assert.equal(localPartOf('  Kagan.Kivanc '), 'kagan.kivanc');
    assert.equal(localPartOf('kagan.kivanc@yildizskylab.com'), 'kagan.kivanc');
    assert.equal(localPartOf('kagan@example.com'), 'kagan@example.com');
  });

  it('says at once why an address is not one SkyMail gives', () => {
    assert.equal(localPartProblem(''), null);
    assert.equal(localPartProblem('kagan.kivanc'), null);
    assert.equal(localPartProblem('kagan-kivanc2'), null);
    assert.equal(localPartProblem('kağan'), 'Yalnız a–z, rakam, nokta ve tire.');
    assert.equal(localPartProblem('kagan kivanc'), 'Yalnız a–z, rakam, nokta ve tire.');
    assert.equal(localPartProblem('kagan@example.com'), 'Yalnız @yildizskylab.com adresi verilir.');
    for (const bad of ['.kagan', 'kagan.', 'kagan..kivanc', 'kagan.-kivanc', '-kagan']) {
      assert.equal(localPartProblem(bad), 'Nokta ya da tire başta, sonda ya da yan yana olamaz.', bad);
    }
    assert.equal(localPartProblem('a'.repeat(65)), '@ öncesi en çok 64 karakter.');
    assert.equal(localPartProblem('a'.repeat(64)), null);
    for (const reserved of ['info', 'postmaster', 'yk', 'dk', 'no-reply', 'kvkk']) {
      assert.equal(localPartProblem(reserved), 'Bu adres ayrılmış; kimseye verilmez.', reserved);
    }
  });

  it('fills in the first free suggestion, else the first with its reason', () => {
    const list = suggestionsFrom({
      suggestions: [
        { address: 'kagan.kivanc@yildizskylab.com', available: false, reason: 'address.quarantined', quarantine_until: '2027-11-02T10:00:00Z' },
        { address: 'k.kivanc@yildizskylab.com', available: true },
        { address: 'bad@example.com', available: true },
      ],
    });
    assert.equal(list.length, 2);
    assert.equal(firstSuggestion(list)?.address, 'k.kivanc@yildizskylab.com');
    assert.equal(firstSuggestion([list[0]])?.address, 'kagan.kivanc@yildizskylab.com');
    assert.equal(firstSuggestion([]), null);
    assert.equal(suggestionProblem(list[0]), 'Adres karantinada (bitiş: 2 Kas 2027); başkasına verilemez.');
    assert.equal(suggestionProblem(list[1]), null);
    assert.equal(suggestionProblem({ address: 'a@yildizskylab.com', available: false, reason: 'address.taken' }), 'Adres başka birinde.');
    assert.deepEqual(suggestionsFrom(null), []);
  });

  it('says what came of giving it, and why not', () => {
    assert.equal(givenText('gulsen.ozturk@yildizskylab.com', 'pending'), "gulsen.ozturk@yildizskylab.com verildi. Exchange'te eklenince etkin olur.");
    assert.equal(givenText('eski.uye@yildizskylab.com', 'active'), 'eski.uye@yildizskylab.com verildi; adres etkin.');
    assert.equal(addressFailureText({ ok: false, status: 409, code: 'address.quarantined', params: { quarantine_until: '2027-11-02T10:00:00Z' } }), 'Adres karantinada (bitiş: 2 Kas 2027); başkasına verilemez.');
    assert.equal(addressFailureText({ ok: false, status: 409, code: 'address.quarantined' }), 'Adres karantinada; başkasına verilemez.');
    assert.equal(addressFailureText({ ok: false, status: 409, code: 'address.owner_has_address', params: { address: 'a.b@yildizskylab.com' } }), 'Kişinin zaten bir adresi var: a.b@yildizskylab.com.');
    assert.equal(addressFailureText({ ok: false, status: 422, code: 'address.not_a_member', params: { reason: 'disabled' } }), 'Kişinin girişi kapalı.');
    assert.equal(addressFailureText({ ok: false, status: 400, code: 'address.invalid' }), 'Adres biçimi geçersiz.');
    assert.equal(searchFailureText({ ok: false, status: 429, code: 'members.rate_limited' }), 'Çok fazla arama; biraz sonra yeniden dene.');
    assert.equal(searchFailureText({ ok: false, status: 503, code: 'members.unavailable' }), 'Üyeler şu an aranamıyor; biraz sonra yeniden dene.');
    assert.equal(searchFailureText({ ok: false, status: 0 }), 'Üyeler aranamadı. Yeniden dene.');
  });
});
