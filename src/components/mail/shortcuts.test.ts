import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { insideModal, isEditableTarget, MAIL_SHORTCUTS, mailShortcut, MODAL_SELECTOR, modalOpen } from './shortcuts';

describe('the mail keys', () => {
  it('maps j/k, e, r, a, f, s, #, / and ?', () => {
    const keys = Object.fromEntries(['j', 'k', 'e', 'r', 'a', 'f', 's', '#', '/', '?'].map((key) => [key, mailShortcut({ key })]));
    assert.deepEqual(keys, {
      j: 'next',
      k: 'previous',
      e: 'archive',
      r: 'reply',
      a: 'replyAll',
      f: 'forward',
      s: 'star',
      '#': 'trash',
      '/': 'search',
      '?': 'help',
    });
    assert.equal(mailShortcut({ key: 'J' }), 'next');
    assert.equal(mailShortcut({ key: 'x' }), null);
  });

  it('does nothing while typing, composing or with Ctrl, ⌘ or Alt', () => {
    assert.equal(mailShortcut({ key: 'r', editable: true }), null);
    assert.equal(mailShortcut({ key: 'r', composing: true }), null);
    assert.equal(mailShortcut({ key: 'r', ctrlKey: true }), null);
    assert.equal(mailShortcut({ key: 'r', metaKey: true }), null);
    assert.equal(mailShortcut({ key: 'r', altKey: true }), null);
  });

  it('does nothing while a dialog is open or has focus', () => {
    assert.equal(mailShortcut({ key: 'e', modal: true }), null);
    assert.equal(mailShortcut({ key: '#', modal: true }), null);
    const inDialog = { closest: (selector: string) => (selector === MODAL_SELECTOR ? {} : null) };
    assert.equal(insideModal(inDialog), true);
    assert.equal(insideModal({ closest: () => null }), false);
    assert.equal(insideModal(null), false);
    assert.equal(modalOpen({ querySelector: (selector: string) => (selector.includes('aria-modal') ? {} : null) }), true);
    assert.equal(modalOpen({ querySelector: () => null }), false);
  });

  it('lists every action once in the help', () => {
    const actions = MAIL_SHORTCUTS.map((shortcut) => shortcut.action);
    assert.equal(new Set(actions).size, actions.length);
    assert.equal(actions.length, 10);
  });

  it('tells a text box from a button', () => {
    const element = (tagName: string, role: string | null = null, isContentEditable = false) => ({ tagName, isContentEditable, getAttribute: () => role });
    assert.equal(isEditableTarget(element('INPUT')), true);
    assert.equal(isEditableTarget(element('textarea')), true);
    assert.equal(isEditableTarget(element('DIV', null, true)), true);
    assert.equal(isEditableTarget(element('DIV', 'combobox')), true);
    assert.equal(isEditableTarget(element('BUTTON')), false);
    assert.equal(isEditableTarget(null), false);
  });
});
