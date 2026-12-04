import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { dataRoute } from './data-routes';

const SEND = '6f0e5c9a-1b2c-4d3e-8f90-a1b2c3d4e5f6';

describe("the writing window's calls the site passes on", () => {
  it('passes each shape with its own method, under /v1/me and /v1/team', () => {
    const cases: [string, string, string, string][] = [
      ['GET', `/v1/me/sends/${SEND}`, '', 'sendRecord'],
      ['GET', `/v1/team/sends/${SEND}`, '', 'sendRecord'],
      ['GET', '/v1/me/messages/1002/compose', '?mode=reply-all', 'composeDefaults'],
      ['GET', '/v1/me/drafts/12', '', 'draft'],
      ['POST', '/v1/me/messages', '', 'send'],
      ['POST', '/v1/team/messages', '', 'send'],
      ['POST', '/v1/me/messages/1002/reply', '', 'send'],
      ['POST', '/v1/me/messages/1002/forward', '?', 'send'],
      ['POST', '/v1/me/drafts/12/send', '?revision=3', 'draftSend'],
      ['POST', '/v1/me/drafts', '', 'draftCreate'],
      ['PATCH', '/v1/team/drafts/12', '', 'draftSave'],
      ['DELETE', '/v1/me/drafts/12', '?revision=3', 'draftDelete'],
      ['POST', '/v1/me/drafts/12/attachments', '', 'draftAttach'],
      ['DELETE', '/v1/me/drafts/12/attachments/AAMkAD%2Bx%3D', '', 'draftDetach'],
    ];
    for (const [method, path, search, kind] of cases) {
      assert.deepEqual(dataRoute(method, path, search), { kind, path: `${path}${search === '?' ? '' : search}` }, `${method} ${path}${search}`);
    }
  });

  it('refuses another method, path, box or query', () => {
    const refused: [string, string, string][] = [
      ['GET', '/v1/me/messages', ''],
      ['PUT', '/v1/me/drafts/12', ''],
      ['POST', '/v1/me/messages/batch', ''],
      ['POST', '/v1/me/messages', '?x=1'],
      ['POST', '/v1/me/messages/1002/archive', ''],
      ['POST', '/v1/people/6f0e5c9a-1b2c-4d3e-8f90-a1b2c3d4e5f6/messages', ''],
      ['GET', '/v1/me/drafts', ''],
      ['GET', '/v1/me/messages/1002/compose', ''],
      ['GET', '/v1/me/messages/1002/compose', '?mode=all'],
      ['GET', '/v1/me/drafts/0', ''],
      ['GET', '/v1/me/drafts/12/../13', ''],
      ['POST', '/v1/me/drafts/12/send', ''],
      ['POST', '/v1/me/drafts/12/send', '?revision=0'],
      ['DELETE', '/v1/me/drafts/12', ''],
      ['DELETE', '/v1/me/drafts/12/attachments/..', ''],
      ['DELETE', '/v1/me/drafts/12/attachments/%2E%2E', ''],
      ['DELETE', '/v1/me/drafts/12/attachments/a%2Fb', ''],
      ['DELETE', '/v1/me/drafts/12/attachments/a%252Fb', ''],
      ['GET', '/v1/me/sends', ''],
      ['PATCH', '/v1/me/signature', ''],
    ];
    for (const [method, path, search] of refused) assert.equal(dataRoute(method, path, search), null, `${method} ${path}${search}`);
  });
});
