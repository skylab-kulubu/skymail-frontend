import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { accessActionLabel, accessDetail, accessPageFrom, accessWhere } from './audit-log';

const PERSON = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';

describe('Denetim kaydı', () => {
  it('reads the backend page, leaving out what is malformed', () => {
    const page = accessPageFrom({
      page: 2,
      page_size: 50,
      has_more: true,
      items: [
        { id: 9, at: '2026-12-05T10:00:00Z', actor_sub: 'x', actor_name: 'Zeynep Arslan', action: 'mail.message_opened', box: 'person', person_sub: PERSON, person_name: 'Kağan Kıvanç', message_id: 42, details: {} },
        { id: 8, at: '2026-12-05T09:59:00Z', actor_sub: 'x', action: 'mail.searched', box: 'team', details: { q: 'sponsor', folder: 'sent', page: 1, has_attachments: true, from: 'ece' } },
        { id: 'x', at: '2026-12-05T09:00:00Z', action: 'mail.searched' },
        { id: 7, at: 'dün', action: 'mail.searched' },
        null,
      ],
    });
    assert.ok(page);
    assert.equal(page.page, 2);
    assert.equal(page.hasMore, true);
    assert.deepEqual(
      page.items.map((line) => line.id),
      [9, 8],
    );
    const [opened, searched] = page.items;
    assert.equal(opened.actorName, 'Zeynep Arslan');
    assert.equal(accessActionLabel(opened.action), 'İletiyi açtı');
    assert.equal(accessWhere(opened), 'Kağan Kıvanç · Benim postalarım');
    assert.equal(accessDetail(opened), 'İleti 42');
    assert.equal(searched.actorName, null);
    assert.equal(accessWhere(searched), 'info@ / Sahipsiz');
    assert.equal(accessDetail(searched), '“sponsor” · Gönderilmiş · ekli · kimden: ece');
    assert.equal(accessPageFrom({ items: 'x' }), null);
    assert.equal(accessPageFrom(null), null);
  });

  it('names every logged reading, and a list by its view and page', () => {
    for (const action of ['mail.thread_opened', 'mail.attachment_opened', 'mail.remote_image_opened', 'mail.threads_listed', 'mail.drafts_listed', 'mail.draft_opened']) {
      assert.notEqual(accessActionLabel(action), 'Açtı', action);
    }
    const list = accessPageFrom({ items: [{ id: 1, at: '2026-12-05T10:00:00Z', action: 'mail.threads_listed', box: 'person', person_sub: PERSON, details: { folder: 'inbox', page: 3 } }] })!.items[0];
    assert.equal(accessWhere(list), 'Adı okunamayan kişi · Benim postalarım');
    assert.equal(accessDetail(list), 'Gelen · sayfa 3');
    const all = accessPageFrom({ items: [{ id: 2, at: '2026-12-05T10:00:00Z', action: 'mail.searched', box: 'team', details: { q: '<b>x</b>', folder: 'all', source: 'unowned' } }] })!.items[0];
    // The filter's days are Turkey's, as DK chose them: the backend writes their start in UTC.
    const dated = accessPageFrom({ items: [{ id: 3, at: '2026-12-05T10:00:00Z', action: 'mail.threads_listed', box: 'team', details: { folder: 'open', after: '2026-12-02T21:00:00Z', before: '2026-12-04T21:00:00Z' } }] })!.items[0];
    assert.equal(accessDetail(dated), 'Açık · başlangıç: 2026-12-03 · öncesi: 2026-12-05');
    // Text, never markup: the screen writes it as text.
    assert.equal(accessDetail(all), '“<b>x</b>” · bütün görünümler · yalnız sahipsiz');
  });
});
