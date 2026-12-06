import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  addressActions,
  addressDetail,
  addressFailureText,
  addressRecordsFrom,
  addressSummary,
  ERASED_OWNER,
  exchangeModeFrom,
  filterAddresses,
  exchangeText,
  isClubAddress,
  isFree,
  planFileName,
  reassignmentsByAddress,
  reassignmentsFrom,
  reassignmentText,
  removalDoneText,
  removalText,
} from './address-admin';

const A = '4c2a9e17-5b3d-4f60-8a21-7e9d0c3b5f12';
const B = '8d0f5c2e-6b1a-4c3e-9f27-5a1d3b7e9c41';
const C = '5f4e3d2c-1b0a-4f9e-8d7c-6b5a4f3e2d1c';

const rows = [
  { address: 'ayse.yilmaz@yildizskylab.com', owner_sub: A, owner_name: 'Ayşe Yılmaz', state: 'active', in_yk: true, exchange_confirmed_at: '2026-12-01T09:00:00Z', account_sync: { state: 'synced', error_class: null } },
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
    assert.deepEqual(filterAddresses(records, 'all', 'ESKI').map((r) => r.address), ['eski.uye@yildizskylab.com']);
  });

  it("offers each row's next step, never giving back an erased person's address", () => {
    const by = (address: string) => records.find((r) => r.address === address)!;
    assert.deepEqual(addressActions(by('deniz.ak@yildizskylab.com'), records), ['confirmExchange', 'cancel']);
    assert.deepEqual(addressActions(by('ayse.yilmaz@yildizskylab.com'), records), ['release']);
    assert.deepEqual(addressActions(by('ali.veli@yildizskylab.com'), records), ['answerRelease', 'answerKeep']);
    assert.deepEqual(addressActions(by('eski.uye@yildizskylab.com'), records), ['giveBack', 'reassign', 'requestRemoval']);
    assert.deepEqual(addressActions(by('silinen@yildizskylab.com'), records), ['giveTo', 'confirmRemoved']);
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
    // ADMIN (skymail:addresses alone) may not give the mail to themselves: not "no permission".
    assert.equal(addressFailureText({ ok: false, status: 403, code: 'mail.reassign_to_self' }), 'İletiler kendine devredilemez; başka birini seç.');
    assert.equal(addressFailureText({ ok: false, status: 409, code: 'toString' }), 'İşlem tamamlanamadı. Yeniden dene.');
    assert.equal(addressFailureText({ ok: false, status: 403 }), 'Bu işlem için yetkin yok.');
  });

  it("shows the owner's name and finds a row by it, Turkish letters or not", () => {
    assert.equal(records.find((r) => r.address === 'ayse.yilmaz@yildizskylab.com')!.ownerName, 'Ayşe Yılmaz');
    assert.equal(records.find((r) => r.address === 'deniz.ak@yildizskylab.com')!.ownerName, null);
    assert.deepEqual(filterAddresses(records, 'all', 'ayşe').map((r) => r.address), ['ayse.yilmaz@yildizskylab.com']);
    assert.deepEqual(filterAddresses(records, 'all', 'YILMAZ').map((r) => r.address), ['ayse.yilmaz@yildizskylab.com']);
    assert.deepEqual(filterAddresses(records, 'all', 'yılmaz').map((r) => r.address), ['ayse.yilmaz@yildizskylab.com']);
  });

  it("puts each open reassignment on the leaver's row, offers taking it back there and keeps it under its filter", () => {
    const open = reassignmentsFrom([
      { id: 7, from_sub: C, to_sub: A, to_address: 'ayse.yilmaz@yildizskylab.com', messages: 3, assigned_at: '2026-12-04T10:00:00Z', revoked_at: null },
      { id: 8, from_sub: ERASED_OWNER, to_sub: A, to_address: 'ayse.yilmaz@yildizskylab.com', messages: 1, revoked_at: null },
      { id: 9, from_sub: C, to_sub: A, to_address: 'ayse.yilmaz@yildizskylab.com', messages: 0, revoked_at: '2026-12-05T10:00:00Z' },
      { id: 'x', from_sub: C, to_sub: A },
    ]);
    assert.deepEqual(open.map((r) => r.id), [8, 7]);
    const byRow = reassignmentsByAddress(records, open);
    assert.deepEqual([...byRow.keys()], ['eski.uye@yildizskylab.com']);
    const eski = records.find((r) => r.address === 'eski.uye@yildizskylab.com')!;
    assert.deepEqual(addressActions(eski, records, byRow.get(eski.address)), ['giveBack', 'reassign', 'requestRemoval', 'revokeReassignment']);
    assert.equal(reassignmentText(open[1], records), 'Postası devredildi: Ayşe Yılmaz (ayse.yilmaz@yildizskylab.com), 3 ileti, 4 Ara 2026');
    assert.deepEqual(filterAddresses(records, 'reassigned', '', byRow).map((r) => r.address), ['eski.uye@yildizskylab.com']);
    // Back with an address again: the reassignment moves to that row, where taking it back gives the mail back.
    const again = addressRecordsFrom([...rows, { address: 'eski.yeni@yildizskylab.com', owner_sub: C, state: 'pending' }]);
    const moved = reassignmentsByAddress(again, open);
    assert.deepEqual([...moved.keys()], ['eski.yeni@yildizskylab.com']);
    const yeni = again.find((r) => r.address === 'eski.yeni@yildizskylab.com')!;
    assert.deepEqual(addressActions(yeni, again, moved.get(yeni.address)), ['confirmExchange', 'cancel', 'revokeReassignment']);
  });

  it("says how the address's Exchange command stands (auto mode) and sends a failed one again", () => {
    const auto = addressRecordsFrom([
      { address: 'yeni.kisi@yildizskylab.com', owner_sub: A, state: 'pending', exchange: { state: 'failed', reason: 'address_in_use' } },
      { address: 'yolda@yildizskylab.com', owner_sub: B, state: 'pending', exchange: { state: 'published', reason: null } },
      { address: 'giden@yildizskylab.com', owner_sub: C, state: 'released', removal_requested_at: '2026-12-02T10:00:00Z', exchange: { state: 'expired', reason: null } },
      { address: 'etkin@yildizskylab.com', owner_sub: ERASED_OWNER, state: 'active', exchange: { state: 'failed', reason: 'rejected' } },
      { address: 'tamam@yildizskylab.com', owner_sub: '3c5e7a9b-2d4f-4b6a-8c0e-1a3b5c7d9e2f', state: 'pending', exchange: { state: 'succeeded', reason: null } },
    ]);
    const by = (address: string) => auto.find((r) => r.address === address)!;
    assert.equal(exchangeText(by('yeni.kisi@yildizskylab.com')), "Exchange'e eklenemedi: adres Exchange'te başka bir alıcıda");
    assert.deepEqual(addressActions(by('yeni.kisi@yildizskylab.com'), auto), ['retryExchange', 'confirmExchange', 'cancel']);
    assert.equal(exchangeText(by('yolda@yildizskylab.com')), "Exchange'e ekleniyor");
    assert.deepEqual(addressActions(by('yolda@yildizskylab.com'), auto), ['confirmExchange', 'cancel']);
    assert.equal(exchangeText(by('giden@yildizskylab.com')), 'Exchange yanıt vermedi; yeniden gönder');
    assert.equal(addressActions(by('giden@yildizskylab.com'), auto)[0], 'retryExchange');
    // Active, or done: nothing to say, nothing to send again.
    assert.equal(exchangeText(by('etkin@yildizskylab.com')), null);
    assert.equal(addressActions(by('etkin@yildizskylab.com'), auto).includes('retryExchange'), false);
    assert.deepEqual(by('tamam@yildizskylab.com').exchange, { state: 'done' });
    assert.equal(exchangeText(by('tamam@yildizskylab.com')), null);
    assert.equal(addressActions(by('tamam@yildizskylab.com'), auto).includes('retryExchange'), false);
    assert.equal(addressFailureText({ ok: false, status: 409, code: 'address.exchange_in_progress' }), 'Adresin Exchange komutu yolda; sonucunu bekle.');
  });

  it('reads the Exchange mode from the plan, not from the rows', () => {
    // skymail-backend says it (exchange_mode): auto before the first command too.
    assert.equal(exchangeModeFrom({ mailbox: 'info@yildizskylab.com', exchange_mode: 'auto', add: [], remove: [] }), 'auto');
    assert.equal(exchangeModeFrom({ exchange_mode: 'manual' }), 'manual');
    // Unknown, missing, or the plan could not be read: the backend's default.
    for (const plan of [{ exchange_mode: 'AUTO' }, { exchange_mode: true }, {}, null, undefined, 'auto', []]) assert.equal(exchangeModeFrom(plan), 'manual');
    // Asking an alias off: a plan line by hand, a command to the worker in auto mode.
    assert.equal(removalText(false), 'Adres Exchange planına kaldırılacak olarak yazılır.');
    assert.equal(removalText(true), 'Kaldırma isteği Exchange işçisine gönderilir.');
    assert.equal(removalDoneText('bos@yildizskylab.com', false), 'bos@yildizskylab.com Exchange planına kaldırılacak olarak yazıldı.');
    assert.equal(removalDoneText('bos@yildizskylab.com', true), 'bos@yildizskylab.com Exchange işçisine gönderildi.');
  });

  it('offers a free address to someone new: quarantine over, or removed with none running', () => {
    const now = new Date('2026-12-05T12:00:00Z');
    const free = addressRecordsFrom([
      { address: 'bos@yildizskylab.com', owner_sub: A, owner_name: 'Ayşe Yılmaz', state: 'available', released_at: '2025-11-01T10:00:00Z', quarantine_until: '2026-11-01T10:00:00Z' },
      { address: 'gitti@yildizskylab.com', owner_sub: ERASED_OWNER, state: 'removed', quarantine_until: '2026-12-01T00:00:00Z' },
      { address: 'karantina@yildizskylab.com', owner_sub: B, state: 'removed', quarantine_until: '2027-06-01T00:00:00Z' },
      { address: 'yeni.bos@yildizskylab.com', owner_sub: ERASED_OWNER, state: 'removed' },
      { address: 'birakildi@yildizskylab.com', owner_sub: C, state: 'released', quarantine_until: '2026-12-01T00:00:00Z' },
      { address: 'ayse.yeni@yildizskylab.com', owner_sub: A, state: 'active' },
    ]);
    const by = (address: string) => free.find((r) => r.address === address)!;
    assert.deepEqual(addressActions(by('bos@yildizskylab.com'), free, [], now), ['giveTo', 'requestRemoval']);
    assert.deepEqual(addressActions(by('gitti@yildizskylab.com'), free, [], now), ['giveTo']);
    assert.deepEqual(addressActions(by('yeni.bos@yildizskylab.com'), free, [], now), ['giveTo']);
    // Quarantine still running: only the person who had it may have it back.
    assert.deepEqual(addressActions(by('karantina@yildizskylab.com'), free, [], now), ['giveBack', 'reassign']);
    assert.equal(isFree(by('karantina@yildizskylab.com'), new Date('2027-06-01T00:00:00Z')), true);
    // Released waits for the backend to make it available.
    assert.equal(isFree(by('birakildi@yildizskylab.com'), now), false);
    assert.equal(isFree(by('ayse.yeni@yildizskylab.com'), now), false);
  });

  it("names the plan's file after Istanbul's day", () => {
    assert.equal(planFileName(new Date('2026-12-04T22:30:00Z')), 'exchange-plani-2026-12-05.json');
  });
});
