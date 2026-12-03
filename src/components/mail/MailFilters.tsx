'use client';

import { ActiveFilters, Button, Checkbox, Field, FilterButton, Input, Popover, PopoverContent, PopoverTrigger, type ActiveFilter } from '@skylab-kulubu/skylcn-ui';
import { useState, type FormEvent } from 'react';
import { filterCount, type MailQuery } from '@/lib/mail-query';

type Flags = Pick<MailQuery, 'unread' | 'starred' | 'hasAttachments'>;
type Texts = Record<'from' | 'to' | 'after' | 'before', string>;

const FLAGS: readonly { key: keyof Flags; label: string }[] = [
  { key: 'unread', label: 'Okunmamış' },
  { key: 'starred', label: 'Yıldızlı' },
  { key: 'hasAttachments', label: 'Ekli' },
];

/** "3 Ara 2026" for a day of the filter. */
function dayText(day: string): string {
  const date = new Date(`${day}T12:00:00+03:00`);
  return Number.isNaN(date.getTime()) ? day : new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'short', year: 'numeric' }).format(date);
}

/** The filters that are on, as chips, each taking one off (search included). */
export function activeFilters(query: MailQuery, change: (next: Partial<MailQuery>) => void): ActiveFilter[] {
  const list: ActiveFilter[] = [];
  if (query.q) list.push({ key: 'q', label: `Arama: ${query.q}`, onRemove: () => change({ q: undefined }) });
  for (const { key, label } of FLAGS) if (query[key]) list.push({ key, label, onRemove: () => change({ [key]: false }) });
  if (query.from) list.push({ key: 'from', label: `Kimden: ${query.from}`, onRemove: () => change({ from: undefined }) });
  if (query.to) list.push({ key: 'to', label: `Kime: ${query.to}`, onRemove: () => change({ to: undefined }) });
  if (query.after) list.push({ key: 'after', label: `Başlangıç: ${dayText(query.after)}`, onRemove: () => change({ after: undefined }) });
  if (query.before) list.push({ key: 'before', label: `Bitiş: ${dayText(query.before)}`, onRemove: () => change({ before: undefined }) });
  return list;
}

export type MailFilterButtonProps = Readonly<{
  query: MailQuery;
  /** Called with the filters chosen; the page puts them in its address. */
  onApply: (next: Partial<MailQuery>) => void;
}>;

/** The list's filter button and its panel (SPEC §6.5: from, to, dates, attached, unread, starred). */
export function MailFilterButton({ query, onApply }: MailFilterButtonProps) {
  const [open, setOpen] = useState(false);
  const [flags, setFlags] = useState<Flags>({ unread: query.unread, starred: query.starred, hasAttachments: query.hasAttachments });
  const [texts, setTexts] = useState<Texts>({ from: query.from ?? '', to: query.to ?? '', after: query.after ?? '', before: query.before ?? '' });

  const reset = () => {
    setFlags({ unread: query.unread, starred: query.starred, hasAttachments: query.hasAttachments });
    setTexts({ from: query.from ?? '', to: query.to ?? '', after: query.after ?? '', before: query.before ?? '' });
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = (text: string) => text.trim() || undefined;
    onApply({ ...flags, from: value(texts.from), to: value(texts.to), after: value(texts.after), before: value(texts.before) });
    setOpen(false);
  };

  const text = (key: keyof Texts, label: string, type: 'text' | 'date' = 'text') => (
    <Field label={label}>
      <Input type={type} inputSize="sm" value={texts[key]} maxLength={type === 'text' ? 200 : undefined} onChange={(event) => setTexts((current) => ({ ...current, [key]: event.target.value }))} />
    </Field>
  );

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) reset();
        setOpen(next);
      }}
    >
      <PopoverTrigger render={<FilterButton size="sm" count={filterCount(query)} label="Süz" />} />
      <PopoverContent align="end" className="w-[min(22rem,calc(100vw-2rem))]">
        <form onSubmit={submit} className="flex flex-col gap-3" aria-label="Süzgeçler">
          <fieldset className="flex flex-wrap gap-x-4 gap-y-2">
            <legend className="sr-only">Durum</legend>
            {FLAGS.map(({ key, label }) => (
              <label key={key} className="flex items-center gap-2 text-sm text-foreground">
                <Checkbox checked={flags[key]} onCheckedChange={(on) => setFlags((current) => ({ ...current, [key]: on === true }))} />
                {label}
              </label>
            ))}
          </fieldset>
          {text('from', 'Kimden')}
          {text('to', 'Kime')}
          <div className="grid grid-cols-2 gap-2">
            {text('after', 'Başlangıç', 'date')}
            {text('before', 'Bitiş', 'date')}
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                setFlags({ unread: false, starred: false, hasAttachments: false });
                setTexts({ from: '', to: '', after: '', before: '' });
              }}
            >
              Temizle
            </Button>
            <Button type="submit" size="sm" variant="primary">
              Uygula
            </Button>
          </div>
        </form>
      </PopoverContent>
    </Popover>
  );
}

export type MailActiveFiltersProps = Readonly<{ query: MailQuery; onChange: (next: Partial<MailQuery>) => void; onClear: () => void }>;

/** The filters and search that are on, under the toolbar. */
export function MailActiveFilters({ query, onChange, onClear }: MailActiveFiltersProps) {
  return <ActiveFilters filters={activeFilters(query, onChange)} onClear={onClear} className="border-b border-border px-3 py-2" />;
}
