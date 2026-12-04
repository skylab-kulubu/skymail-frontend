import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { assigneesOf, assignFailureText, assignmentPlan, validCall } from './team-assign';

const ALI = 'ali.veli@yildizskylab.com';
const AYSE = 'ayse.yilmaz@yildizskylab.com';
const KAGAN = 'kagan.kivanc@yildizskylab.com';

describe('Ata in the team box', () => {
  const conversation = [
    { id: '1', assignedTo: [ALI] },
    { id: '2', assignedTo: [ALI, AYSE] },
    { id: '3' },
  ];

  it("lists a conversation's assignees once each", () => {
    assert.deepEqual(assigneesOf(conversation), [ALI, AYSE]);
    assert.deepEqual(assigneesOf([{}]), []);
  });

  it('gives the latest message to a new assignee and takes one off every message that carries them', () => {
    assert.deepEqual(assignmentPlan(conversation, [AYSE, KAGAN, KAGAN]), {
      add: { messageId: '3', addresses: [KAGAN] },
      remove: [
        { messageId: '1', addresses: [ALI] },
        { messageId: '2', addresses: [ALI] },
      ],
    });
    assert.deepEqual(assignmentPlan(conversation, [ALI, AYSE]), { add: null, remove: [] });
    assert.deepEqual(assignmentPlan([], [ALI]), { add: null, remove: [] });
  });

  it('takes a call as sent only with a message id and club addresses', () => {
    assert.deepEqual(validCall({ messageId: '42', addresses: [ALI] }), { messageId: '42', addresses: [ALI] });
    for (const bad of [null, {}, { messageId: '0', addresses: [ALI] }, { messageId: '42', addresses: [] }, { messageId: '42', addresses: ['Ali <ali@x>'] }, { messageId: '42', addresses: Array(51).fill(ALI) }]) {
      assert.equal(validCall(bad), null, JSON.stringify(bad));
    }
  });

  it('says why an assignment did not go through', () => {
    assert.equal(assignFailureText({ ok: false, status: 409, code: 'mail.assignee_not_active', address: ALI }), `${ALI} etkin bir adres değil.`);
    assert.equal(assignFailureText({ ok: false, status: 403 }), 'Bu işlem için yetkin yok.');
    assert.equal(assignFailureText({ ok: false, status: 502 }), 'Atama kaydedilemedi. Yeniden dene.');
  });
});
