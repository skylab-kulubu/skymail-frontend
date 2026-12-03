import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { countRemoteImages, FRAME_SANDBOX, frameDocument, framePolicy, textToHtml } from './frame-document';

describe('the message frame', () => {
  it('never lets a script run', () => {
    assert.ok(!FRAME_SANDBOX.includes('allow-scripts'));
    assert.ok(!FRAME_SANDBOX.includes('allow-forms'));
    assert.ok(!FRAME_SANDBOX.includes('allow-top-navigation'));
    assert.match(framePolicy(false), /script-src 'none'/);
    assert.match(framePolicy(true), /script-src 'none'/);
    assert.match(framePolicy(false), /default-src 'none'/);
  });

  it('loads remote images only once the reader asks', () => {
    assert.match(framePolicy(false), /img-src 'self' data: blob:;/);
    assert.match(framePolicy(true), /img-src 'self' data: blob: https: http:;/);
  });

  it('counts the remote images it holds back, once per image', () => {
    const html = [
      '<img src="https://a.example/x.png" srcset="https://a.example/x2.png 2x">',
      "<img src='//b.example/y.png'>",
      '<img src="cid:logo">',
      '<img src="data:image/png;base64,AAAA">',
      '<td background="http://c.example/bg.png">',
      '<div style="background:url(\'https://d.example/z.png\')">',
    ].join('');
    assert.equal(countRemoteImages(html), 4);
    assert.equal(countRemoteImages('<p>Merhaba</p>'), 0);
  });

  it('finds remote images in every place a body can ask for one', () => {
    const cases: [string, number][] = [
      ['<picture><source srcset="https://a.example/x.webp"><img src="cid:x"></picture>', 1],
      ['<img src="cid:x" srcset="cid:y 1x, https://a.example/x2.png 2x">', 1],
      ['<div style="background:url(&quot;https://a.example/z.png&quot;)">', 1],
      ['<div style="background-image:url(&#39;//a.example/z.png&#39;)">', 1],
      ['<video poster="https://a.example/p.jpg"></video>', 1],
      ['<svg><image href="https://a.example/s.png"/></svg>', 1],
      ['<svg><image xlink:href="//a.example/s.png"/></svg>', 1],
      ['<div style="background-image:image-set(\'https://a.example/a.png\' 1x)">', 1],
      ['<img src="https&colon;//a.example/x.png">', 1],
      ['<img src="&#104;ttps://a.example/x.png">', 1],
      ['<a href="https://ornek.com">bağ</a><img src="cid:logo">', 0],
    ];
    for (const [html, count] of cases) assert.equal(countRemoteImages(html), count, html);
  });

  it('opens every link in a new tab without a way back', () => {
    const doc = frameDocument({ html: '<a href="https://ornek.com" rel="opener">x</a>', allowRemoteImages: false });
    assert.match(doc, /<a rel="noopener noreferrer" target="_blank" href="https:\/\/ornek.com" rel="opener">/);
    assert.match(doc, /<base target="_blank">/);
    assert.match(doc, /<meta name="referrer" content="no-referrer">/);
    assert.match(doc, /<meta http-equiv="x-dns-prefetch-control" content="off">/);
    assert.match(frameDocument({ html: '<map><area href="https://ornek.com"></map>', allowRemoteImages: false }), /<area rel="noopener noreferrer" target="_blank" href=/);
  });

  it('puts the policy first in the head', () => {
    const doc = frameDocument({ html: '<p>x</p>', allowRemoteImages: false });
    assert.ok(doc.indexOf('Content-Security-Policy') < doc.indexOf('<p>x</p>'));
  });

  it('escapes a plain-text body and links its web addresses', () => {
    assert.equal(
      textToHtml('<b>Merhaba</b> & https://ornek.com/a?b=1\nSelin'),
      '<div style="white-space:pre-wrap">&lt;b&gt;Merhaba&lt;/b&gt; &amp; <a href="https://ornek.com/a?b=1">https://ornek.com/a?b=1</a>\nSelin</div>',
    );
    assert.match(frameDocument({ text: '<script>x</script>', allowRemoteImages: false }), /&lt;script&gt;x&lt;\/script&gt;/);
  });
});
