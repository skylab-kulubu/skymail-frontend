import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { ANSWER_WAIT_MS, request, SEND_WAIT_MS } from './compose-client';

/** As much of the browser's XMLHttpRequest as request() uses; a test ends it by hand. */
class FakeXhr {
  static last: FakeXhr;
  timeout = 0;
  upload = {};
  ontimeout?: () => void;
  constructor() {
    FakeXhr.last = this;
  }
  open() {}
  setRequestHeader() {}
  send() {}
}

describe("the writing window's requests", () => {
  const before = globalThis.XMLHttpRequest;
  beforeEach(() => {
    globalThis.XMLHttpRequest = FakeXhr as unknown as typeof XMLHttpRequest;
  });
  afterEach(() => {
    globalThis.XMLHttpRequest = before;
  });

  it('gives up on a send that is never answered: no answer, status 0', async () => {
    const answer = request('POST', '/v1/me/messages', { json: {}, timeout: SEND_WAIT_MS });
    assert.equal(FakeXhr.last.timeout, 6 * 60_000);
    FakeXhr.last.ontimeout?.();
    assert.deepEqual(await answer, { status: 0, body: null, retryAfter: null });
  });

  it('never waits for ever: a save is given a little over a minute, files as long as a send', async () => {
    const save = request('PATCH', '/v1/me/drafts/1', { json: {} });
    assert.equal(FakeXhr.last.timeout, ANSWER_WAIT_MS);
    assert.ok(ANSWER_WAIT_MS > 60_000 && ANSWER_WAIT_MS < 2 * 60_000);
    FakeXhr.last.ontimeout?.();
    assert.equal((await save).status, 0);
    void request('POST', '/v1/me/drafts/1/attachments', { files: [] });
    assert.equal(FakeXhr.last.timeout, SEND_WAIT_MS);
  });
});
