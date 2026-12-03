import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { roleLabels } from './roles';

describe('the role labels', () => {
  it('names SkyMail roles only, in a fixed order', () => {
    assert.deepEqual(roleLabels(['skymail:read', 'skynotify:access', 'skymail:use']), ['Benim postalarım', 'Salt okur (DK)']);
    assert.deepEqual(roleLabels([]), []);
  });
});
