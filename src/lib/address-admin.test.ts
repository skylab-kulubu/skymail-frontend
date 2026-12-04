import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  addressActions,
  addressDetail,
  addressFailureText,
  addressRecordsFrom,
  addressSummary,
  ERASED_OWNER,
  filterAddresses,
  isClubAddress,
  planFileName,
} from './address-admin';

const A = '4c2a9e17-5b3d-4f60-8a21-7e9d0c3b5f12';
const B = '8d0f5c2e-6b1a-4c3e-9f27-5a1d3b7e9c41';
const C = '5f4e3d2c-1b0a-4f9e-8d7c-6b5a4f3e2d1c';

const rows = [
  { address: 'ayse.yilmaz@yildizskylab.com', owner_sub: A, state: 'active', in_yk: true, exchange_confirmed_at: '2026-12-01T09:00:00Z', account_sync: { state: 'synced', error_class: null } },
  { address: 'ali.veli@yildizskylab.com', owner_sub: B, state: 'active', in_yk: false, release_question: { id: 3, opened_at: '2026-12-03T01:00:00Z' }, account_sync: { state: 'failed', error_class: 'address_taken' } },
  { address: 'deniz.ak@yildizskylab.com', owner_sub: '3c5e7a9b-2d4f-4b6a-8c0e-1a3b5c7d9e2f', state: 'pending', in_yk: null, assigned_at: '2026-12-03T10:00:00Z' },
  { address: 'eski.uye@yildizskylab.com', owner_sub: C, state: 'released', released_at: '2026-11-01T10:00:00Z', quarantine_until: '2027-11-01T10:00:00Z' },
  { address: 'silinen@yildizskylab.com', owner_sub: ERASED_OWNER, state: 'available', removal_requested_at: '2026-12-02T10:00:00Z' },
  { address: 'not-ours@example.com', owner_sub: A, state: 'active' },
  { address: 'garip@yildizskylab.com', owner_sub: A, state: 'gone' },
];

describe('Adresler', () => {
  const records = addressRecordsFrom(rows);

  it('keeps the club addresses it can show, sorted, with what each row says', () => {
    assert.deepEqual(
      records.map((r) => r.address),
      ['ali.veli@yildizskylab.com', 'ayse.yilmaz@yildizskylab.com', 'deniz.ak@yildizskylab.com', 'eski.uye@yildizskylab.com', 'silinen@yildizskylab.com'],
    );
    const ali = records[0];
    assert.equal(ali.inYk, false);
    assert.equal(ali.releaseQuestion, true);
    assert.equal(ali.sync, 'failedTaken');
    assert.equal(records[1].sync, null);
    assert.equal(records[4].removalRequested, true);
    assert.deepEqual(addressRecordsFrom(null), []);
    assert.equal(isClubAddress('Ali@yildizskylab.com'), false);
  });

  it('counts the strip and filters the list', () => {
    assert.deepEqual(addressSummary(records), { active: 2, pending: 1, released: 1, available: 1, notInYk: 1, questions: 1 });
    assert.deepEqual(filterAddresses(records, 'question').map((r) => r.address), ['ali.veli@yildizskylab.com']);
    assert.deepEqual(filterAddresses(records, 'notInYk').map((r) => r.address), ['ali.veli@yildizskylab.com']);
    assert.deepEqual(filterAddresses(records, 'pending').map((r) => r.address), ['deniz.ak@yildizskylab.com']);
    assert.deepEqual(filterAddresses(records, 'all', 'nobody').length, 0);
    assert.deepEqual(filterAddresses(records, 'all', 'ESKİ').map((r) => r.address), ['eski.uye@yildizskylab.com']);
  });

  it("offers each row's next step, never giving back an erased person's address", () => {
    const by = (address: string) => records.find((r) => r.address === address)!;
    assert.deepEqual(addressActions(by('deniz.ak@yildizskylab.com'), records), ['confirmExchange', 'cancel']);
    assert.deepEqual(addressActions(by('ayse.yilmaz@yildizskylab.com'), records), ['release']);
    assert.deepEqual(addressActions(by('ali.veli@yildizskylab.com'), records), ['answerRelease', 'answerKeep']);
    assert.deepEqual(addressActions(by('eski.uye@yildizskylab.com'), records), ['giveBack', 'reassign', 'requestRemoval']);
    assert.deepEqual(addressActions(by('silinen@yildizskylab.com'), records), ['confirmRemoved']);
    // The person holds another address now: their old one is not given back, their mail is still theirs.
    const again = addressRecordsFrom([...rows, { address: 'eski.yeni@yildizskylab.com', owner_sub: C, state: 'active' }]);
    assert.deepEqual(addressActions(again.find((r) => r.address === 'eski.uye@yildizskylab.com')!, again), ['requestRemoval']);
  });

  it('says since and until when in a line', () => {
    const by = (address: string) => records.find((r) => r.address === address)!;
    assert.equal(addressDetail(by('eski.uye@yildizskylab.com')), "Bırakıldı: 1 Kas 2026 · Karantina bitişi: 1 Kas 2027");
    assert.equal(addressDetail(by('silinen@yildizskylab.com')), 'Atanabilir · Kaldırma istendi');
    assert.equal(addressDetail(by('deniz.ak@yildizskylab.com')), 'Atandı: 3 Ara 2026');
    assert.equal(addressDetail(by('ayse.yilmaz@yildizskylab.com')), 'Etkin oldu: 1 Ara 2026');
  });

  it('says why a change did not go through', () => {
    assert.equal(addressFailureText({ ok: false, status: 422, code: 'address.not_a_member', params: { reason: 'disabled' } }), 'Kişinin girişi kapalı.');
    assert.equal(addressFailureText({ ok: false, status: 409, code: 'mail.person_still_active' }), 'Kişinin adresi hâlâ etkin; önce bırak.');
    assert.equal(addressFailureText({ ok: false, status: 409, code: 'toString' }), 'İşlem tamamlanamadı. Yeniden dene.');
    assert.equal(addressFailureText({ ok: false, status: 403 }), 'Bu işlem için yetkin yok.');
  });

  it("names the plan's file after Istanbul's day", () => {
    assert.equal(planFileName(new Date('2026-12-04T22:30:00Z')), 'exchange-plani-2026-12-05.json');
  });
});
