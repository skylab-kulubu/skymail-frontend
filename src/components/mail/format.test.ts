import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { displayName, formatBytes, formatFullDate, formatListDate, fullAddress } from './format';

const now = new Date('2026-12-03T14:30:00+03:00');

describe('the list date', () => {
  it('is the time today, "Dün" yesterday, day and month this year, the full date before', () => {
    assert.equal(formatListDate('2026-12-03T09:05:00+03:00', now), '09:05');
    assert.equal(formatListDate('2026-12-02T23:59:00+03:00', now), 'Dün');
    assert.equal(formatListDate('2026-11-28T09:12:00+03:00', now), '28 Kas');
    assert.equal(formatListDate('2025-12-20T21:00:00+03:00', now), '20.12.2025');
  });

  it('counts days in Istanbul, not in the server clock', () => {
    // 00:30 in Istanbul on the 3rd is still the 2nd in UTC.
    assert.equal(formatListDate('2026-12-02T21:30:00Z', now), '00:30');
  });

  it('says nothing for a date it cannot read', () => {
    assert.equal(formatListDate('yok', now), '');
    assert.equal(formatFullDate('yok'), '');
  });

  it('writes the full date for the header', () => {
    assert.equal(formatFullDate('2026-12-03T13:42:00+03:00'), '3 Aralık 2026 13:42');
  });
});

describe('sizes and names', () => {
  it('writes sizes as a reader expects', () => {
    assert.equal(formatBytes(820), '820 B');
    assert.equal(formatBytes(412_000), '402 KB');
    assert.equal(formatBytes(2_480_000), '2,4 MB');
    assert.equal(formatBytes(-1), '');
  });

  it('names an address by its name, else the address', () => {
    assert.equal(displayName({ name: ' Ece Ak ', address: 'ece@ornek.com' }), 'Ece Ak');
    assert.equal(displayName({ address: 'ece@ornek.com' }), 'ece@ornek.com');
    assert.equal(fullAddress({ name: 'Ece Ak', address: 'ece@ornek.com' }), 'Ece Ak <ece@ornek.com>');
    assert.equal(fullAddress({ address: 'ece@ornek.com' }), 'ece@ornek.com');
  });
});
