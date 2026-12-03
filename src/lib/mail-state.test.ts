import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { actionFailureText, isStateAction, MAX_BATCH, validIds } from './mail-state';

describe("the page's changes of state", () => {
  it("takes the backend's actions only", () => {
    for (const action of ['read', 'unread', 'star', 'unstar', 'archive', 'unarchive', 'trash', 'restore']) assert.ok(isStateAction(action), action);
    for (const action of ['delete', 'empty', '', 'READ', 1, null]) assert.ok(!isStateAction(action), String(action));
  });

  it('takes positive ids, not too many', () => {
    assert.deepEqual(validIds(undefined), []);
    assert.deepEqual(validIds(['1', '42']), ['1', '42']);
    assert.equal(validIds(['0']), null);
    assert.equal(validIds(['1', 'x']), null);
    assert.equal(validIds([1]), null);
    assert.equal(validIds(['9'.repeat(16)]), null);
    assert.equal(validIds(Array.from({ length: MAX_BATCH + 1 }, (_, i) => String(i + 1))), null);
    assert.equal(validIds('1'), null);
  });

  it('says plainly why a change did not go through', () => {
    assert.equal(actionFailureText(403), 'Bu işlem için yetkin yok.');
    assert.equal(actionFailureText(503), 'İşlem tamamlanamadı. Yeniden dene.');
  });
});
