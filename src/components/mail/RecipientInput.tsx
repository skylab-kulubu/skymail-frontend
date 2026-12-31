'use client';

import { cn } from '@skylab-kulubu/skylcn-ui';
import { useId, useMemo, useRef, useState, type ClipboardEvent, type KeyboardEvent, type ReactNode } from 'react';
import { addRecipients, parseRecipients, recipientKeyAction, suggestRecipients, type ParsedRecipient } from './addresses';
import { AddressChip } from './AddressChip';
import { displayName } from './format';
import type { MailAddress } from './types';

export type RecipientInputProps = Readonly<{
  /** "Kime", "Bilgi", "Gizli": the box's label, written before it. */
  label: string;
  value: readonly ParsedRecipient[];
  onChange: (value: ParsedRecipient[]) => void;
  /** Addresses written to before (SPEC §13), offered as the person types. */
  known?: readonly MailAddress[];
  /** Something to put after the box, such as the Bilgi / Gizli buttons. */
  trailing?: ReactNode;
  autoFocus?: boolean;
}>;

/**
 * Recipients as chips (SPEC §7.1). Typing an address and pressing Enter, a
 * comma, a semicolon or Tab makes it a chip; a pasted list becomes several.
 * An address that cannot be sent to stays as a red chip with the reason under
 * the box, and one spelled anew (a capital İ made i) is written out beside its name. Known addresses are offered in a list the arrows move through
 * (the ARIA combobox pattern); Backspace in the empty box removes the last chip.
 */
export function RecipientInput({ label, value, onChange, known = [], trailing, autoFocus }: RecipientInputProps) {
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const labelId = `${id}-label`;
  const listId = `${id}-list`;
  const errorId = `${id}-error`;

  const suggestions = useMemo(() => suggestRecipients(text, known, value), [text, known, value]);
  const showList = open && suggestions.length > 0;
  const invalid = value.filter((recipient) => !recipient.valid);

  const commit = (raw: string) => {
    const parsed = parseRecipients(raw);
    if (parsed.length > 0) onChange(addRecipients(value, parsed));
    setText('');
    setHighlight(-1);
  };

  const choose = (address: MailAddress) => {
    onChange(addRecipients(value, [{ ...address, valid: true }]));
    setText('');
    setHighlight(-1);
    setOpen(false);
    input.current?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    const action = recipientKeyAction({ key: event.key, value: text, highlighted: showList && highlight >= 0, chips: value.length });
    switch (action) {
      case 'commit':
        event.preventDefault();
        commit(text);
        break;
      case 'choose':
        event.preventDefault();
        choose(suggestions[highlight]);
        break;
      case 'remove-last':
        event.preventDefault();
        onChange(value.slice(0, -1));
        break;
      case 'next':
        if (!showList) return;
        event.preventDefault();
        setHighlight((current) => (current + 1) % suggestions.length);
        break;
      case 'previous':
        if (!showList) return;
        event.preventDefault();
        setHighlight((current) => (current <= 0 ? suggestions.length - 1 : current - 1));
        break;
      case 'close':
        if (!showList) return;
        event.preventDefault();
        setOpen(false);
        setHighlight(-1);
        break;
    }
  };

  const onPaste = (event: ClipboardEvent<HTMLInputElement>) => {
    const pasted = event.clipboardData.getData('text');
    if (!/[,;\n]/.test(pasted)) return;
    event.preventDefault();
    commit(`${text}${pasted}`);
  };

  return (
    <div className="flex min-w-0 flex-col gap-1">
      <div className="relative flex min-w-0 items-start gap-2">
        <span id={labelId} className="w-12 shrink-0 pt-1.5 text-xs text-muted-foreground">
          {label}
        </span>
        <div
          className="flex min-h-8 min-w-0 flex-1 flex-wrap items-center gap-1 py-0.5"
          onClick={(event) => {
            if (event.target === event.currentTarget) input.current?.focus();
          }}
        >
          {value.length > 0 ? (
            <ul aria-labelledby={labelId} className="contents">
              {value.map((recipient, index) => (
                <li key={recipient.address} className="max-w-full min-w-0">
                  <AddressChip address={recipient} invalid={!recipient.valid} showAddress={recipient.respelled} onRemove={() => onChange(value.filter((_, at) => at !== index))} />
                </li>
              ))}
            </ul>
          ) : null}
          <input
            ref={input}
            type="text"
            role="combobox"
            aria-labelledby={labelId}
            aria-autocomplete="list"
            aria-expanded={showList}
            aria-controls={showList ? listId : undefined}
            aria-activedescendant={showList && highlight >= 0 ? `${listId}-${highlight}` : undefined}
            aria-invalid={invalid.length > 0 || undefined}
            aria-describedby={invalid.length > 0 ? errorId : undefined}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            autoFocus={autoFocus}
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              setOpen(true);
              setHighlight(-1);
            }}
            onKeyDown={onKeyDown}
            onPaste={onPaste}
            onBlur={() => {
              setOpen(false);
              if (text.trim()) commit(text);
            }}
            className="h-7 min-w-16 flex-1 sm:min-w-32 bg-transparent text-sm text-foreground outline-hidden placeholder:text-subtle-foreground"
          />
        </div>
        {trailing}
        {showList ? (
          <ul
            id={listId}
            role="listbox"
            aria-labelledby={labelId}
            className="absolute top-full right-0 left-14 z-20 mt-1 max-h-64 overflow-y-auto rounded-md border border-border bg-popover p-1 text-popover-foreground shadow-lg"
          >
            {suggestions.map((suggestion, index) => (
              <li
                key={suggestion.address}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={index === highlight}
                // Keeps focus in the box; a blur would turn the half-typed text into a chip.
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(suggestion)}
                className={cn('flex cursor-pointer flex-col rounded-sm px-2 py-1.5', index === highlight ? 'bg-accent-strong' : 'hover:bg-accent')}
              >
                <span className="truncate text-sm text-foreground">{displayName(suggestion)}</span>
                {suggestion.name ? <span className="truncate text-xs text-muted-foreground">{suggestion.address}</span> : null}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      {invalid.length > 0 ? (
        <p id={errorId} className="pl-14 text-xs text-destructive">
          Geçersiz adres: {invalid.map((recipient) => recipient.address).join(', ')}
        </p>
      ) : null}
    </div>
  );
}
