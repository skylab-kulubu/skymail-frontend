import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isNotificationMode, NOTIFICATION_MODES, notificationFailureText, notificationModeFrom } from './notifications';

test('the choice is read from the backend answer, anything else is none', () => {
  assert.equal(notificationModeFrom({ mode: 'daily' }), 'daily');
  assert.equal(notificationModeFrom({ mode: 'instant', updated_at: '2026-12-05T10:00:00Z' }), 'instant');
  assert.equal(notificationModeFrom({ mode: 'off' }), 'off');
  for (const value of [null, undefined, {}, { mode: 'weekly' }, { mode: 1 }, 'daily']) assert.equal(notificationModeFrom(value), null);
});

test('the three choices, daily first (the default)', () => {
  assert.deepEqual(
    NOTIFICATION_MODES.map(({ mode }) => mode),
    ['daily', 'instant', 'off'],
  );
  assert.ok(isNotificationMode('off'));
  assert.ok(!isNotificationMode('Off'));
});

test('a refused save says why', () => {
  assert.match(notificationFailureText(401), /Oturumun/);
  assert.match(notificationFailureText(403), /etkin değil/);
  assert.match(notificationFailureText(502), /Kaydedilemedi/);
});
