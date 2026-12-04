'use client';

import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle, Kbd } from '@skylab-kulubu/skylcn-ui';
import { useEffect, useRef } from 'react';
import { insideModal, isEditableTarget, MAIL_SHORTCUTS, mailShortcut, modalOpen, type MailShortcutAction } from './shortcuts';

export type MailShortcutHandlers = Partial<Record<MailShortcutAction, () => void>>;

/**
 * Listens for the mail keys on the whole page (shortcuts.ts). A key with no
 * handler does nothing and is left to the browser; one with a handler is
 * taken, so "/" does not also open the browser's find bar. Nothing fires
 * while a dialog is open; pass `enabled = false` while the writing window is
 * open, so a stray key never files the message behind the draft.
 */
export function useMailShortcuts(handlers: MailShortcutHandlers, enabled = true) {
  const current = useRef(handlers);
  useEffect(() => {
    current.current = handlers;
  });
  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      const action = mailShortcut({
        key: event.key,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        altKey: event.altKey,
        composing: event.isComposing,
        editable: isEditableTarget(event.target as HTMLElement | null),
        modal: insideModal(event.target as HTMLElement | null) || modalOpen(document),
      });
      const handler = action ? current.current[action] : undefined;
      if (!handler) return;
      event.preventDefault();
      handler();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [enabled]);
}

export type ShortcutHelpProps = Readonly<{ open: boolean; onOpenChange: (open: boolean) => void }>;

/** The keys and what they do, opened with "?". */
export function ShortcutHelp({ open, onOpenChange }: ShortcutHelpProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Klavye kısayolları</DialogTitle>
          <DialogDescription>Yazı kutusundayken çalışmaz.</DialogDescription>
        </DialogHeader>
        <DialogBody>
          <dl className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2 text-sm">
            {MAIL_SHORTCUTS.map((shortcut) => (
              <div key={shortcut.action} className="contents">
                <dt>
                  {shortcut.keys.map((key) => (
                    <Kbd key={key}>{key}</Kbd>
                  ))}
                </dt>
                <dd className="text-secondary-foreground">{shortcut.label}</dd>
              </div>
            ))}
          </dl>
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
