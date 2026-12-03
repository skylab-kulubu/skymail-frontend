/**
 * The mail keys (SPEC §12: j/k, e, r, a, f, s, #, / and ? for the list of
 * them), as Gmail and Outlook web use them. A key does nothing while the
 * person types in a box or holds Ctrl, ⌘ or Alt.
 */

export type MailShortcutAction = 'next' | 'previous' | 'archive' | 'reply' | 'replyAll' | 'forward' | 'star' | 'trash' | 'search' | 'help';

export type MailShortcut = Readonly<{ action: MailShortcutAction; keys: readonly string[]; label: string }>;

/** In the order the help lists them. */
export const MAIL_SHORTCUTS: readonly MailShortcut[] = [
  { action: 'next', keys: ['j'], label: 'Sonraki ileti' },
  { action: 'previous', keys: ['k'], label: 'Önceki ileti' },
  { action: 'reply', keys: ['r'], label: 'Yanıtla' },
  { action: 'replyAll', keys: ['a'], label: 'Tümünü yanıtla' },
  { action: 'forward', keys: ['f'], label: 'İlet' },
  { action: 'archive', keys: ['e'], label: 'Arşivle' },
  { action: 'trash', keys: ['#'], label: 'Çöpe at' },
  { action: 'star', keys: ['s'], label: 'Yıldızla' },
  { action: 'search', keys: ['/'], label: 'Ara' },
  { action: 'help', keys: ['?'], label: 'Kısayollar' },
];

const BY_KEY = new Map<string, MailShortcutAction>(MAIL_SHORTCUTS.flatMap((shortcut) => shortcut.keys.map((key) => [key, shortcut.action] as const)));

export type ShortcutKey = Readonly<{
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  /** Whether focus is in a box that takes text (isEditableTarget). */
  editable?: boolean;
  /** Whether an IME is composing (event.isComposing). */
  composing?: boolean;
}>;

/** The action a key press asks for, or null. Shift is allowed: # and ? need it. */
export function mailShortcut({ key, ctrlKey, metaKey, altKey, editable, composing }: ShortcutKey): MailShortcutAction | null {
  if (ctrlKey || metaKey || altKey || editable || composing) return null;
  return BY_KEY.get(key) ?? BY_KEY.get(key.toLowerCase()) ?? null;
}

type EditableLike = { tagName?: string; isContentEditable?: boolean; getAttribute?: (name: string) => string | null } | null;

const TEXT_ROLES = new Set(['textbox', 'combobox', 'searchbox', 'spinbutton']);

/** Whether a key pressed in `target` is typing rather than a command. */
export function isEditableTarget(target: EditableLike): boolean {
  if (!target) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName?.toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  const role = target.getAttribute?.('role');
  return role ? TEXT_ROLES.has(role) : false;
}
