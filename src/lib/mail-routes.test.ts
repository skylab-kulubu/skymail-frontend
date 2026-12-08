import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { accessOf, ROLE } from './access';
import { homePath, isMalformedPath, locate, searchPath, viewHref } from './mail-routes';

const ACTIVE = { address: 'ayse.yilmaz@yildizskylab.com', state: 'active' } as const;

describe('the mail addresses', () => {
  it('build each view’s address', () => {
    assert.equal(viewHref({ kind: 'personal' }, 'inbox'), '/inbox');
    assert.equal(viewHref({ kind: 'team' }, 'assigned'), '/team/assigned');
    assert.equal(viewHref({ kind: 'person', sub: 'a b' }, 'sent'), '/people/a%20b/sent');
  });

  it('read back where a path is', () => {
    assert.deepEqual(locate('/'), { page: 'home' });
    assert.deepEqual(locate('/starred'), { page: 'view', scope: { kind: 'personal' }, view: 'starred' });
    assert.deepEqual(locate('/team/open'), { page: 'view', scope: { kind: 'team' }, view: 'open' });
    assert.deepEqual(locate('/people/a%20b/trash'), { page: 'view', scope: { kind: 'person', sub: 'a b' }, view: 'trash' });
    assert.deepEqual(locate('/people'), { page: 'people' });
    assert.deepEqual(locate('/threads/t-1'), { page: 'thread', id: 't-1' });
    assert.deepEqual(locate('/compose'), { page: 'compose' });
    assert.deepEqual(locate('/addresses'), { page: 'addresses' });
    assert.deepEqual(locate('/settings'), { page: 'settings' });
  });

  it('know no view a box does not have', () => {
    assert.equal(locate('/open'), null);
    assert.equal(locate('/team/inbox'), null);
    assert.equal(locate('/people/x/open'), null);
    assert.equal(locate('/people/%E0/inbox'), null);
    assert.equal(locate('/nowhere'), null);
  });

  it('tell a path that is not valid percent-encoding', () => {
    assert.equal(isMalformedPath('/people/%E0'), true);
    assert.equal(isMalformedPath('/people/%E0/inbox'), true);
    assert.equal(isMalformedPath('/threads/%'), true);
    assert.equal(isMalformedPath('/people/a%20b/inbox'), false);
    assert.equal(isMalformedPath('/people/Hesab%C4%B1n/inbox'), false);
    assert.equal(isMalformedPath('/'), false);
  });

  it('land each person on their first box', () => {
    assert.equal(homePath(accessOf({ roles: [ROLE.use, ROLE.manage], address: ACTIVE })), '/inbox');
    assert.equal(homePath(accessOf({ roles: [ROLE.use, ROLE.manage], address: null })), '/team/open');
    assert.equal(homePath(accessOf({ roles: [ROLE.read], address: null })), '/team/open');
    // ADMIN with skymail:addresses alone: Adresler.
    assert.equal(homePath(accessOf({ roles: [ROLE.addresses], address: null })), '/addresses');
    assert.equal(homePath(accessOf({ roles: [], address: ACTIVE })), '/inbox');
    assert.equal(homePath(accessOf({ roles: [ROLE.use], address: null })), '/inbox');
  });

  it('search the view on screen, or the first view from elsewhere', () => {
    const yk = accessOf({ roles: [ROLE.use, ROLE.manage], address: ACTIVE });
    assert.equal(searchPath(locate('/team/assigned'), yk), '/team/assigned');
    assert.equal(searchPath(locate('/compose'), yk), '/inbox');
    assert.equal(searchPath(null, yk), '/inbox');
    // Drafts are not searched: the box's first view is.
    assert.equal(searchPath(locate('/drafts'), yk), '/inbox');
    assert.equal(searchPath(locate('/team/drafts'), yk), '/team/open');
  });
});
