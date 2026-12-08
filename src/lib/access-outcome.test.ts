import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { accessOutcome, peopleFrom } from './access-outcome';
import type { AddressRow, BackendResult, Me } from './api/backend';

const ok = <T>(data: T): BackendResult<T> => ({ ok: true, data });
const fail = (failure: 'unauthorized' | 'forbidden' | 'notFound' | 'unavailable', status: number) => ({ ok: false as const, failure, status });

const YK: Me = { sub: 's1', name: 'Ayşe Yılmaz', roles: ['skymail:use', 'skymail:manage'] };
const ACTIVE: AddressRow = { address: 'ayse.yilmaz@yildizskylab.com', owner_sub: 's1', state: 'active' };

describe('who the caller is, from /v1/me and /v1/me/address', () => {
  it('takes the roles from one and the address from the other', () => {
    const outcome = accessOutcome(ok(YK), ok(ACTIVE));
    assert.equal(outcome.kind, 'ok');
    if (outcome.kind !== 'ok') return;
    assert.deepEqual(outcome.access.address, { address: ACTIVE.address, state: 'active' });
    assert.ok(outcome.access.capabilities.includes('ownMail'));
    assert.deepEqual(outcome.user, { name: 'Ayşe Yılmaz', email: null });
  });

  it('brings ADMIN (skymail:addresses alone, and an address manager off the pilot list) to Adresler alone, not to the pilot page', () => {
    // skymail-backend #49: off the list, /v1/me says skymail:addresses alone and /v1/me/address 404 address.not_assigned.
    const outcome = accessOutcome(ok<Me>({ sub: 's4', roles: ['skymail:addresses'] }), { ok: false, failure: 'notFound', status: 404, code: 'address.not_assigned' });
    assert.equal(outcome.kind, 'ok');
    if (outcome.kind !== 'ok') return;
    assert.deepEqual(outcome.access.capabilities, ['addresses', 'addressWrite']);
  });

  it('reads 404 as no address', () => {
    const outcome = accessOutcome(ok(YK), fail('notFound', 404));
    assert.equal(outcome.kind === 'ok' && outcome.access.address, null);
  });

  it('lets an address holder without a role in on the address, whether /v1/me says 403 or answers', () => {
    for (const me of [fail('forbidden', 403), ok<Me>({ sub: 's2', roles: [] })]) {
      const outcome = accessOutcome(me, ok(ACTIVE), 'Ali Veli');
      assert.equal(outcome.kind, 'ok');
      if (outcome.kind !== 'ok') continue;
      assert.deepEqual(outcome.access.capabilities, ['ownMail', 'compose', 'settings']);
      assert.equal(outcome.user.name, 'Ali Veli');
    }
  });

  it('gives the 403 page to someone with neither a role nor an address', () => {
    assert.deepEqual(accessOutcome(fail('forbidden', 403), fail('forbidden', 403)), { kind: 'forbidden' });
    // The pilot gate is said apart, whatever role the token carries; any other 403 code stays the 403 page.
    const pilot = { ...fail('forbidden', 403), code: 'pilot.closed' };
    assert.deepEqual(accessOutcome(pilot, pilot), { kind: 'pilotClosed' });
    assert.deepEqual(accessOutcome(fail('forbidden', 403), pilot), { kind: 'pilotClosed' });
    assert.deepEqual(accessOutcome({ ...fail('forbidden', 403), code: 'server.forbidden' }, fail('notFound', 404)), { kind: 'forbidden' });
    assert.deepEqual(accessOutcome(fail('forbidden', 403), fail('notFound', 404)), { kind: 'forbidden' });
  });

  it('keeps DK without an address (403 from /v1/me/address before ticket 35)', () => {
    const outcome = accessOutcome(ok<Me>({ sub: 's3', roles: ['skymail:read'] }), fail('forbidden', 403));
    assert.equal(outcome.kind === 'ok' && outcome.access.capabilities.join(), 'teamRead,people,addresses,audit');
  });

  it('tells a refused token and an outage apart from a refusal', () => {
    assert.deepEqual(accessOutcome(fail('unauthorized', 401), ok(ACTIVE)), { kind: 'unauthorized' });
    assert.deepEqual(accessOutcome(ok(YK), fail('unauthorized', 401)), { kind: 'unauthorized' });
    assert.deepEqual(accessOutcome(fail('unavailable', 503), ok(ACTIVE)), { kind: 'unavailable', status: 503 });
    assert.deepEqual(accessOutcome(ok(YK), fail('unavailable', 0)), { kind: 'unavailable', status: 0 });
  });

  it('ignores an address in a state it does not know', () => {
    const outcome = accessOutcome(ok(YK), ok({ ...ACTIVE, state: 'weird' }));
    assert.equal(outcome.kind === 'ok' && outcome.access.address, null);
  });
});

describe('Kişiler', () => {
  it('lists GET /v1/people by name, else by address, and keeps a name only when there is one', () => {
    const rows = [
      { sub: 'z', address: 'zeynep@yildizskylab.com', active_since: '2026-12-01T10:00:00Z' },
      { sub: 'a', address: 'ali@yildizskylab.com' },
      { sub: 'c', address: 'can@yildizskylab.com', name: '  Can Ak ' },
      { sub: 'x', address: 'x@yildizskylab.com', name: '' },
      { address: 'sahipsiz@yildizskylab.com' },
      null,
    ];
    assert.deepEqual(peopleFrom(rows), [
      { sub: 'a', address: 'ali@yildizskylab.com' },
      { sub: 'c', address: 'can@yildizskylab.com', name: 'Can Ak' },
      { sub: 'x', address: 'x@yildizskylab.com' },
      { sub: 'z', address: 'zeynep@yildizskylab.com' },
    ]);
    assert.equal(peopleFrom({}), null);
  });

  it('puts the former address holders after the active ones, with when the address stopped being theirs', () => {
    const rows = [
      { sub: 'e', address: 'eski.uye@yildizskylab.com', name: 'Eren Sönmez', former: true, active_until: '2026-11-02T10:00:00Z' },
      { sub: 'b', address: 'baskan@yildizskylab.com', former: true },
      { sub: 'z', address: 'zeynep@yildizskylab.com', name: 'Zeynep Ak' },
      { sub: 'f', address: 'f@yildizskylab.com', former: 'yes' },
    ];
    assert.deepEqual(peopleFrom(rows), [
      { sub: 'f', address: 'f@yildizskylab.com' },
      { sub: 'z', address: 'zeynep@yildizskylab.com', name: 'Zeynep Ak' },
      { sub: 'b', address: 'baskan@yildizskylab.com', former: true },
      { sub: 'e', address: 'eski.uye@yildizskylab.com', name: 'Eren Sönmez', former: true, until: '2026-11-02T10:00:00Z' },
    ]);
  });
});
