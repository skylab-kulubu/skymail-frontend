import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { backendDraftsPath, backendListPath, EMPTY_QUERY, filterCount, mailHref, nextDay, pageCount, parseMailQuery } from './mail-query';

describe("a view's state in its address", () => {
  it('reads the search, the filters, the page and the open conversation', () => {
    const query = parseMailQuery(
      new URLSearchParams('q=bütçe tablosu&unread=1&starred=true&has_attachments=1&from=ece&to=ali&after=2026-12-01&until=2026-12-04&page=2&thread=7'),
    );
    assert.deepEqual(query, {
      q: 'bütçe tablosu',
      unread: true,
      starred: true,
      hasAttachments: true,
      from: 'ece',
      to: 'ali',
      after: '2026-12-01',
      until: '2026-12-04',
      page: 2,
      thread: '7',
      draft: undefined,
      source: undefined,
    });
  });

  it("reads the team box's source filter, info or unowned only, and asks the backend for it", () => {
    assert.equal(parseMailQuery(new URLSearchParams('source=info')).source, 'info');
    assert.equal(parseMailQuery(new URLSearchParams('source=unowned')).source, 'unowned');
    assert.equal(parseMailQuery(new URLSearchParams('source=all')).source, undefined);
    assert.equal(mailHref('/team/open', { ...EMPTY_QUERY, source: 'unowned', thread: '7' }), '/team/open?source=unowned&thread=7');
    assert.equal(backendListPath('/v1/team', 'open', { ...EMPTY_QUERY, source: 'info' }), '/v1/team/threads?view=open&source=info&page=1&page_size=50');
  });

  it('reads the draft open in the drafts view, a positive whole number only', () => {
    assert.equal(parseMailQuery(new URLSearchParams('draft=12')).draft, '12');
    for (const bad of ['0', '-1', '12a', '1'.repeat(16)]) assert.equal(parseMailQuery(new URLSearchParams(`draft=${bad}`)).draft, undefined, bad);
    assert.equal(mailHref('/drafts', { ...EMPTY_QUERY, page: 2, draft: '12' }), '/drafts?page=2&draft=12');
    assert.equal(backendDraftsPath('/v1/me', { ...EMPTY_QUERY, page: 3 }), '/v1/me/drafts?page=3&page_size=50');
  });

  it('leaves out anything malformed instead of sending it on', () => {
    const query = parseMailQuery({ q: 'x'.repeat(501), from: 'ş'.repeat(101), after: '2026-13-01', until: '3 Aralık', page: '-1', thread: '7; drop', draft: '../1', unread: 'evet' });
    assert.deepEqual(query, { ...EMPTY_QUERY, q: undefined, from: undefined, to: undefined, after: undefined, until: undefined, thread: undefined, draft: undefined, source: undefined });
    assert.equal(parseMailQuery({ page: ['3', '4'] }).page, 3);
  });

  it('writes the address back, page and conversation last, nothing for the defaults', () => {
    assert.equal(mailHref('/inbox', EMPTY_QUERY), '/inbox');
    assert.equal(mailHref('/inbox', { ...EMPTY_QUERY, q: 'bütçe tablosu', unread: true, page: 2, thread: '7' }), '/inbox?q=b%C3%BCt%C3%A7e%20tablosu&unread=1&page=2&thread=7');
    const round = { ...EMPTY_QUERY, q: 'a b', from: 'ece', after: '2026-12-01', thread: '9' };
    assert.equal(mailHref('/sent', parseMailQuery(new URL(mailHref('/sent', round), 'http://x').searchParams)), mailHref('/sent', round));
  });

  it("asks the backend for the view's list, or a search in that view", () => {
    assert.equal(backendListPath('/v1/me', 'inbox', EMPTY_QUERY), '/v1/me/threads?view=inbox&page=1&page_size=50');
    assert.equal(
      backendListPath('/v1/people/s', 'sent', { ...EMPTY_QUERY, q: 'sponsor', unread: true, hasAttachments: true, until: '2026-12-04', page: 3 }),
      '/v1/people/s/search?q=sponsor&view=sent&unread=true&has_attachments=true&before=2026-12-05&page=3&page_size=50',
    );
  });

  it('takes Bitiş as inclusive: the backend gets the next day, also across a month and a year', () => {
    assert.equal(nextDay('2026-12-04'), '2026-12-05');
    assert.equal(nextDay('2026-02-28'), '2026-03-01');
    assert.equal(nextDay('2028-02-28'), '2028-02-29');
    assert.equal(nextDay('2026-12-31'), '2027-01-01');
    // The same day as Başlangıç and Bitiş is that one day.
    assert.equal(
      backendListPath('/v1/me', 'inbox', { ...EMPTY_QUERY, after: '2026-12-03', until: '2026-12-03' }),
      '/v1/me/threads?view=inbox&after=2026-12-03&before=2026-12-04&page=1&page_size=50',
    );
    // A day the calendar has not is left out, never rolled over.
    assert.equal(parseMailQuery({ until: '2026-02-30' }).until, undefined);
    assert.equal(parseMailQuery({ after: '2026-04-31' }).after, undefined);
    assert.equal(parseMailQuery({ until: '2028-02-29' }).until, '2028-02-29');
  });

  it('counts the filters on and the pages', () => {
    assert.equal(filterCount({ ...EMPTY_QUERY, q: 'x' }), 0);
    assert.equal(filterCount({ ...EMPTY_QUERY, unread: true, from: 'a', until: '2026-12-01' }), 3);
    assert.equal(pageCount(0), 1);
    assert.equal(pageCount(50), 1);
    assert.equal(pageCount(51), 2);
  });
});
