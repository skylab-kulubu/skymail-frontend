import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { countRemoteImages, FRAME_SANDBOX, frameDocument, framePolicy, REMOTE_IMAGE_CONCURRENCY, startInTurn, textToHtml } from './frame-document';

const imgSource = (policy: string) =>
  policy
    .split(';')
    .map((directive) => directive.trim().split(/\s+/))
    .find(([name]) => name === 'img-src')
    ?.slice(1);

describe('the message frame', () => {
  it('never lets a script run', () => {
    assert.ok(!FRAME_SANDBOX.includes('allow-scripts'));
    assert.ok(!FRAME_SANDBOX.includes('allow-forms'));
    assert.ok(!FRAME_SANDBOX.includes('allow-top-navigation'));
    assert.match(framePolicy(), /script-src 'none'/);
    assert.match(framePolicy(), /default-src 'none'/);
  });

  it('loads images from this site alone, remote ones included (SPEC §6.6, ticket 23)', () => {
    // Remote images come through the backend's proxy, a path of this site: the
    // frame's own policy never opens img-src outward, so CSP_MODE=report-only
    // on the page cannot let a sender's host reach the reader.
    assert.deepEqual(imgSource(framePolicy()), ["'self'", 'data:', 'blob:']);
    const doc = frameDocument({ html: '<img data-skymail-remote-src="/api/mail/v1/me/messages/1/remote-images/0">' });
    const policy = /content="([^"]*)"/.exec(doc)?.[1] ?? '';
    assert.deepEqual(imgSource(policy), ["'self'", 'data:', 'blob:']);
    assert.ok(!/https?:/.test(policy));
  });

  it('counts the remote images the backend held back, by their proxy path on this site', () => {
    const html = [
      '<img data-skymail-remote-src="/api/mail/v1/me/messages/1/remote-images/0" alt="a">',
      '<img data-skymail-remote-src="/api/mail/v1/me/messages/1/remote-images/1">',
      '<img src="/api/mail/v1/me/messages/1/attachments/AAA?inline=1">',
      // A path the page did not map is never loaded, so not counted.
      '<img data-skymail-remote-src="https://a.example/x.png">',
    ].join('');
    assert.equal(countRemoteImages(html), 2);
    assert.equal(countRemoteImages('<p>Merhaba</p>'), 0);
  });

  it(`loads remote images ${REMOTE_IMAGE_CONCURRENCY} at a time`, () => {
    assert.equal(REMOTE_IMAGE_CONCURRENCY, 8);
    const pending: (() => void)[] = [];
    const started: number[] = [];
    let busy = 0;
    let most = 0;
    startInTurn(
      Array.from({ length: 20 }, (_, i) => i),
      8,
      (item, done) => {
        started.push(item);
        busy += 1;
        most = Math.max(most, busy);
        pending.push(() => {
          busy -= 1;
          done();
          done(); // a second call (load after error) starts nothing more
        });
      },
    );
    assert.equal(started.length, 8);
    while (pending.length > 0) pending.shift()!();
    assert.equal(started.length, 20);
    assert.deepEqual(started, Array.from({ length: 20 }, (_, i) => i));
    assert.equal(most, 8);
  });

  it('opens every link in a new tab without a way back', () => {
    const doc = frameDocument({ html: '<a href="https://ornek.com" rel="opener">x</a>' });
    assert.match(doc, /<a rel="noopener noreferrer" target="_blank" href="https:\/\/ornek.com" rel="opener">/);
    assert.match(doc, /<base target="_blank">/);
    assert.match(doc, /<meta name="referrer" content="no-referrer">/);
    assert.match(doc, /<meta http-equiv="x-dns-prefetch-control" content="off">/);
    assert.match(frameDocument({ html: '<map><area href="https://ornek.com"></map>' }), /<area rel="noopener noreferrer" target="_blank" href=/);
  });

  it('puts the policy first in the head', () => {
    const doc = frameDocument({ html: '<p>x</p>' });
    assert.ok(doc.indexOf('Content-Security-Policy') < doc.indexOf('<p>x</p>'));
  });

  it('escapes a plain-text body and links its web addresses', () => {
    assert.equal(
      textToHtml('<b>Merhaba</b> & https://ornek.com/a?b=1\nSelin'),
      '<div style="white-space:pre-wrap">&lt;b&gt;Merhaba&lt;/b&gt; &amp; <a href="https://ornek.com/a?b=1">https://ornek.com/a?b=1</a>\nSelin</div>',
    );
    assert.match(frameDocument({ text: '<script>x</script>' }), /&lt;script&gt;x&lt;\/script&gt;/);
  });
});
