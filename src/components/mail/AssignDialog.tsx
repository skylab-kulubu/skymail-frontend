'use client';

import { Button, Dialog, DialogBody, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, Field, MultiSelect, Notice } from '@skylab-kulubu/skylcn-ui';
import { useState } from 'react';
import { assigneeItems, assigneesOf, assignFailureText, assignmentPlan, MAX_ASSIGNEES, type Assignee, type AssignmentPlan, type AssignOutcome } from '@/lib/team-assign';
import type { MailMessage } from './types';

export type AssignDialogProps = Readonly<{
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The open conversation, oldest first. */
  messages: readonly MailMessage[];
  /** The active club addresses it may be given to, with their owners' names; null when they could not be read. */
  people: readonly Assignee[] | null;
  onSave: (plan: AssignmentPlan) => Promise<AssignOutcome>;
}>;

/**
 * "Ata" (SPEC §8): the conversation's assignees, chosen from the active club
 * addresses, found by their owners' names or by address. The window keeps only what the person changed (added, taken
 * off) over the assignees as last read: when another YK member assigns
 * meanwhile and the conversation is read again, their assignment shows and
 * saving never takes it back. Saving gives it to the ones added and takes it
 * back from the ones taken off (src/lib/team-assign.ts). The page draws the
 * window only while it is open, so each opening starts from what is there.
 */
export function AssignDialog({ open, onOpenChange, messages, people, onSave }: AssignDialogProps) {
  const current = assigneesOf(messages);
  const [added, setAdded] = useState<string[]>([]);
  const [removed, setRemoved] = useState<string[]>([]);
  const [failure, setFailure] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [full, setFull] = useState(false);
  const chosen = [...current.filter((address) => !removed.includes(address)), ...added.filter((address) => !current.includes(address))];
  const items = assigneeItems(people ?? [], current);
  const plan = assignmentPlan(messages, chosen);
  const unchanged = plan.add === null && plan.remove.length === 0;

  const choose = (next: string[]) => {
    const adding = next.filter((address) => !current.includes(address));
    // One more than one save gives: not taken, and said so.
    const tooMany = adding.length > MAX_ASSIGNEES && adding.length > added.length;
    setFull(tooMany);
    if (tooMany) return;
    setAdded(adding);
    setRemoved(current.filter((address) => !next.includes(address)));
  };

  const change = (next: boolean) => {
    if (!saving) onOpenChange(next);
  };

  const save = async () => {
    setSaving(true);
    setFailure(null);
    const outcome = await onSave(plan);
    setSaving(false);
    if (outcome.ok) onOpenChange(false);
    else setFailure(assignFailureText(outcome));
  };

  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Ata</DialogTitle>
          <DialogDescription>İleti seçilen kişilerin postalarına da düşer.</DialogDescription>
        </DialogHeader>
        <DialogBody className="flex flex-col gap-3">
          {people === null ? (
            <Notice tone="warning" role="alert">
              Etkin adresler okunamadı. Pencereyi kapatıp yeniden aç.
            </Notice>
          ) : null}
          <Field label="Kişiler" error={full ? `Bir seferde en çok ${MAX_ASSIGNEES} kişi` : undefined}>
            {/* The chosen scroll in their own box, so what is said below them stays in sight. */}
            <MultiSelect className="max-h-60 items-center-safe overflow-y-auto" items={items} value={chosen} onValueChange={choose} placeholder="Ad ya da adres" emptyText={people === null ? "Liste okunamadı." : "Etkin adres yok."} aria-label="Kişiler" />
          </Field>
          {failure ? (
            <Notice tone="warning" role="alert">
              {failure}
            </Notice>
          ) : null}
        </DialogBody>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" disabled={saving} />}>Vazgeç</DialogClose>
          <Button onClick={() => void save()} disabled={unchanged || saving}>
            {saving ? 'Kaydediliyor…' : 'Kaydet'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
