import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { accessOf, can, canRead, canWrite, hasAccess, ROLE, type OwnAddress } from './access';

const ACTIVE: OwnAddress = { address: 'ayse.yilmaz@yildizskylab.com', state: 'active' };
const PENDING: OwnAddress = { address: 'ayse.yilmaz@yildizskylab.com', state: 'pending' };

const yk = accessOf({ roles: [ROLE.use, ROLE.manage], address: ACTIVE });
const ykWithoutAddress = accessOf({ roles: [ROLE.use, ROLE.manage], address: null });
const dk = accessOf({ roles: [ROLE.read], address: null });
const holder = accessOf({ roles: [], address: ACTIVE });
const nobody = accessOf({ roles: [], address: null });

describe('the capability list', () => {
  it('gives YK with an address everything but Kişiler', () => {
    assert.deepEqual(yk.capabilities, ['ownMail', 'teamRead', 'teamWrite', 'addresses', 'addressWrite', 'audit', 'compose', 'settings']);
  });

  it('opens "Benim postalarım" by the active address, not by skymail:use', () => {
    assert.deepEqual(holder.capabilities, ['ownMail', 'compose', 'settings']);
    assert.equal(can(ykWithoutAddress, 'ownMail'), false);
    assert.equal(can(ykWithoutAddress, 'ownMailWaiting'), true);
    assert.equal(can(ykWithoutAddress, 'teamWrite'), true);
  });

  it('gives YK without an address "Yeni posta" as info@ (tickets 18, 25)', () => {
    assert.equal(can(ykWithoutAddress, 'compose'), true);
    assert.equal(can(ykWithoutAddress, 'settings'), true);
  });

  it('says a pending address is not there yet, with or without a role', () => {
    const pending = accessOf({ roles: [ROLE.use, ROLE.manage], address: PENDING });
    assert.equal(can(pending, 'ownMail'), false);
    assert.equal(can(pending, 'ownMailWaiting'), true);
    assert.deepEqual(accessOf({ roles: [], address: PENDING }).capabilities, ['ownMailWaiting']);
  });

  it('gives DK reading only: the team box, Kişiler and Adresler', () => {
    assert.deepEqual(dk.capabilities, ['teamRead', 'people', 'addresses', 'audit']);
    assert.equal(can(dk, 'addressWrite'), false);
    assert.equal(canWrite(dk, { kind: 'team' }), false);
    assert.equal(canWrite(dk, { kind: 'person', sub: 'x' }), false);
    assert.equal(canWrite(dk, { kind: 'personal' }), false);
  });

  it('lets a DK member who holds an address write in their own box only', () => {
    const dkHolder = accessOf({ roles: [ROLE.read], address: ACTIVE });
    assert.equal(canWrite(dkHolder, { kind: 'personal' }), true);
    assert.equal(canWrite(dkHolder, { kind: 'team' }), false);
    assert.equal(can(dkHolder, 'addresses'), true);
    assert.equal(can(dkHolder, 'addressWrite'), false);
  });

  it('gives ADMIN (skymail:addresses) Adresler to change and no mail (Yusuf, 2026-12-06)', () => {
    const admin = accessOf({ roles: [ROLE.addresses], address: null });
    assert.deepEqual(admin.capabilities, ['addresses', 'addressWrite']);
    assert.equal(hasAccess(admin), true);
    for (const scope of [{ kind: 'personal' }, { kind: 'team' }, { kind: 'person', sub: 's' }] as const) {
      assert.equal(canRead(admin, scope), false);
      assert.equal(canWrite(admin, scope), false);
    }
    // YK keeps the same capabilities with both roles.
    assert.deepEqual(accessOf({ roles: [ROLE.use, ROLE.manage, ROLE.addresses], address: ACTIVE }).capabilities, yk.capabilities);
    // DK with skymail:addresses changes the addresses and still reads.
    assert.equal(can(accessOf({ roles: [ROLE.read, ROLE.addresses], address: null }), 'addressWrite'), true);
  });

  it('has nothing for someone with neither a role nor an address', () => {
    assert.deepEqual(nobody.capabilities, []);
    assert.equal(hasAccess(nobody), false);
    assert.equal(hasAccess(holder), true);
  });

  it('ignores roles that are not SkyMail’s', () => {
    assert.deepEqual(accessOf({ roles: ['skynotify:access'], address: null }).capabilities, []);
  });

  it('writes in a scope only where it reads', () => {
    for (const access of [yk, ykWithoutAddress, dk, holder, nobody]) {
      for (const scope of [{ kind: 'personal' }, { kind: 'team' }, { kind: 'person', sub: 's' }] as const) {
        if (canWrite(access, scope)) assert.equal(canRead(access, scope), true);
      }
    }
    assert.equal(canRead(yk, { kind: 'person', sub: 's' }), false);
    assert.equal(canRead(dk, { kind: 'person', sub: 's' }), true);
  });
});
