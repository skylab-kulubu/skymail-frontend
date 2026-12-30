import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { assigneeItems, assigneesFrom, assigneesOf, assignFailureText, assignmentPlan, runAssignment, validCall, type AssignOutcome } from './team-assign';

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

  it('takes back as many addresses a call as the backend takes', () => {
    const many = Array.from({ length: 23 }, (_, i) => `uye${i}@yildizskylab.com`);
    assert.deepEqual(assignmentPlan([{ id: '1', assignedTo: many }], []).remove, [
      { messageId: '1', addresses: many.slice(0, 20) },
      { messageId: '1', addresses: many.slice(20) },
    ]);
  });

  it('takes a call as sent only with a message id and club addresses', () => {
    assert.deepEqual(validCall({ messageId: '42', addresses: [ALI] }), { messageId: '42', addresses: [ALI] });
    assert.equal(validCall({ messageId: '42', addresses: Array(20).fill(ALI) })?.addresses.length, 20);
    for (const bad of [null, {}, { messageId: '0', addresses: [ALI] }, { messageId: '42', addresses: [] }, { messageId: '42', addresses: ['Ali <ali@x>'] }, { messageId: '42', addresses: Array(21).fill(ALI) }]) {
      assert.equal(validCall(bad), null, JSON.stringify(bad));
    }
  });

  it('says why an assignment did not go through', () => {
    assert.equal(assignFailureText({ ok: false, status: 409, code: 'mail.assignee_not_active', address: ALI }), `${ALI} etkin bir adres değil.`);
    assert.equal(assignFailureText({ ok: false, status: 403 }), 'Bu işlem için yetkin yok.');
    assert.equal(assignFailureText({ ok: false, status: 502 }), 'Atama kaydedilemedi. Yeniden dene.');
  });

  it('says what was saved when a later call is refused', async () => {
    const call = (messageId: string) => ({ messageId, addresses: [ALI] });
    const refusedAt = (at: number, status = 502) => {
      const sent: string[] = [];
      return {
        sent,
        send: async (way: string, { messageId }: { messageId: string }): Promise<AssignOutcome> => (sent.push(`${way} ${messageId}`) === at ? { ok: false, status } : { ok: true }),
      };
    };
    const told = async (add: ReturnType<typeof call> | null, remove: ReturnType<typeof call>[], at: number, status?: number) => {
      const calls = refusedAt(at, status);
      const outcome = await runAssignment(add, remove, calls.send);
      return [outcome.ok ? null : assignFailureText(outcome), calls.sent];
    };
    assert.deepEqual(await told(call('3'), [call('1'), call('2')], 2), ['Bir kısmı atandı. Kalanlar için yeniden dene.', ['assign 3', 'unassign 1']]);
    assert.deepEqual(await told(null, [call('1'), call('1')], 2), ['Bir kısmı çıkarıldı. Kalanlar için yeniden dene.', ['unassign 1', 'unassign 1']]);
    assert.deepEqual(await told(call('3'), [call('1')], 2, 401), ['Bir kısmı atandı. Oturumun sona erdi. Sayfayı yenile.', ['assign 3', 'unassign 1']]);
    // Nothing saved yet: as before.
    assert.deepEqual(await told(call('3'), [call('1')], 1), ['Atama kaydedilemedi. Yeniden dene.', ['assign 3']]);
    assert.deepEqual(await told(call('3'), [call('1')], 9), [null, ['assign 3', 'unassign 1']]);
  });

  it('offers the active addresses by their owners\' names, keeping a former assignee by address', () => {
    const people = assigneesFrom([
      { address: KAGAN, state: 'active', owner_name: 'Kağan Kıvanç' },
      { address: ALI, state: 'active', owner_name: null },
      { address: AYSE, state: 'active', owner_name: ' Ayşe Yılmaz ' },
      { address: 'birakti@yildizskylab.com', state: 'released', owner_name: 'Eski Üye' },
      { address: 'Bad Address', state: 'active' },
      null,
    ]);
    // By name, an owner with none by address.
    assert.deepEqual(people, [
      { address: ALI, name: null },
      { address: AYSE, name: 'Ayşe Yılmaz' },
      { address: KAGAN, name: 'Kağan Kıvanç' },
    ]);
    assert.deepEqual(assigneesFrom({}), []);
    assert.deepEqual(assigneeItems(people, [ALI, 'eski@yildizskylab.com']), [
      { value: ALI, label: ALI },
      { value: AYSE, label: `Ayşe Yılmaz (${AYSE})` },
      { value: KAGAN, label: `Kağan Kıvanç (${KAGAN})` },
      { value: 'eski@yildizskylab.com', label: 'eski@yildizskylab.com' },
    ]);
  });
});
