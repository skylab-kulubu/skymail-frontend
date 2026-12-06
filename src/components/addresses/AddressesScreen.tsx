'use client';

import {
  AppShellFill,
  Badge,
  Button,
  Combobox,
  ConfirmDialog,
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  FilterPills,
  Notice,
  OverflowActions,
  PageHeader,
  SearchInput,
  Stat,
  StateCard,
  type OverflowAction,
} from '@skylab-kulubu/skylcn-ui';
import { AtSign, CircleAlert, Download, Plus, SearchX } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useMemo, useState, useTransition } from 'react';
import { changeAddress, exchangePlan, reassignMail, revokeReassignment } from '@/lib/address-actions';
import {
  ACTION_LABEL,
  ADDRESS_FILTERS,
  addressActions,
  addressDetail,
  addressFailureText,
  addressSummary,
  ERASED_OWNER,
  exchangeText,
  filterAddresses,
  planFileName,
  reassignmentsByAddress,
  removalDoneText,
  removalText,
  reassignmentText,
  STATE_LABEL,
  SYNC_TEXT,
  type AddressAction,
  type AddressFilter,
  type AddressOutcome,
  type AddressRecord,
  type ExchangeMode,
  type OpenReassignment,
} from '@/lib/address-admin';
import { GiveAddressDialog } from './GiveAddressDialog';

export type AddressesScreenProps = Readonly<{
  /** GET /v1/addresses, by address; null when it could not be read. */
  records: readonly AddressRecord[] | null;
  /** GET /v1/team/reassignments?state=open: the leavers' mail given to successors; null when it could not be read. */
  reassignments: readonly OpenReassignment[] | null;
  /** How the aliases reach Exchange, as skymail-backend says it (exchange_mode of the Exchange plan): the removal's wording follows it. */
  exchangeMode: ExchangeMode;
  /** YK changes the addresses; DK reads the same screen without a single write control (Yusuf, 2026-12-04). */
  writable: boolean;
}>;

/** The changes that ask first: each changes someone's mail or what Exchange is asked to do. */
const CONFIRM: Partial<Record<AddressAction, { title: string; description: string; destructive: boolean }>> = {
  revokeReassignment: { title: 'Devir geri alınsın mı?', description: 'Devredilen iletiler halefin postalarından çıkar.', destructive: true },
  release: { title: 'Adres bırakılsın mı?', description: 'Kişinin postası hemen kapanır; adres 12 ay kimseye verilmez.', destructive: true },
  answerRelease: { title: 'Adres bırakılsın mı?', description: "Kişi YK'dan çıktı. Postası hemen kapanır; adres 12 ay kimseye verilmez.", destructive: true },
  cancel: { title: 'Atama geri alınsın mı?', description: "Adres Exchange'e eklenmeden geri alınır.", destructive: true },
  confirmExchange: { title: "Exchange'te eklendi mi?", description: 'Kişinin postası açılır ve kişiye bildirilir.', destructive: false },
  giveBack: { title: 'Adres geri verilsin mi?', description: 'Adres önceki sahibine döner.', destructive: false },
  // Its description is the mode's (removalText).
  requestRemoval: { title: "Exchange'ten kaldırılsın mı?", description: removalText(false), destructive: true },
  confirmRemoved: { title: "Exchange'ten kaldırıldı mı?", description: 'Bu adrese gelen posta artık geri döner.', destructive: true },
};

type Pending = { action: AddressAction; record: AddressRecord };

/** What the person is told once a change went through (the row may leave the filtered list). */
function doneText(action: AddressAction, address: string, auto: boolean): string {
  switch (action) {
    case 'confirmExchange':
      return `${address} etkin.`;
    case 'cancel':
      return `${address} ataması geri alındı.`;
    case 'release':
    case 'answerRelease':
      return `${address} bırakıldı.`;
    case 'answerKeep':
      return `${address} kişide kalıyor.`;
    case 'giveBack':
      return `${address} geri verildi.`;
    case 'requestRemoval':
      return removalDoneText(address, auto);
    case 'confirmRemoved':
      return `${address} kaldırıldı.`;
    case 'retryExchange':
      return `${address} Exchange'e yeniden gönderildi.`;
    case 'revokeReassignment':
      return `${address}: devir geri alındı.`;
    case 'reassign':
    case 'giveTo':
      return '';
  }
}

/** The row as the confirmation window names it: the owner too, when known. */
const named = (record: AddressRecord) => (record.ownerName ? `${record.ownerName}, ${record.address}` : record.address);

/**
 * "Adresler" (ticket 25; SPEC §5): every club address with its owner's
 * name, the strip of counts, filters and each row's next step: the alias
 * added in Exchange (or its failed command sent again, auto mode), the
 * address released or kept when its owner left YK, given back, asked off
 * Exchange, and a leaver's mail given to a successor and taken back later
 * from the row (GET /v1/team/reassignments?state=open); "Adres ver" gives
 * any Member a new one (GiveAddressDialog), or a free row's address ("Bu
 * adresi ver"). YK and ADMIN (skymail:addresses) change it; DK reads the
 * whole screen with no write control (Yusuf, 2026-12-04).
 */
export function AddressesScreen({ records, reassignments, exchangeMode, writable }: AddressesScreenProps) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [filter, setFilter] = useState<AddressFilter>('all');
  const [query, setQuery] = useState('');
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<Pending | null>(null);
  const [reassigning, setReassigning] = useState<AddressRecord | null>(null);
  const [reassigned, setReassigned] = useState<{ id: number; text: string } | null>(null);
  const [downloading, setDownloading] = useState(false);
  /** "Adres ver" is open: with the free address a row offered, or empty from the header. */
  const [giving, setGiving] = useState<{ address?: string } | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const all = useMemo(() => records ?? [], [records]);
  const handedOver = useMemo(() => reassignmentsByAddress(all, reassignments ?? []), [all, reassignments]);
  const summary = addressSummary(all);
  const auto = exchangeMode === 'auto';
  const shown = filterAddresses(all, filter, query, handedOver);
  const refresh = () => startTransition(() => router.refresh());

  const fail = (outcome: Extract<AddressOutcome, { ok: false }>) => setFailure(addressFailureText(outcome));

  /** One change; its failure is said by the confirmation window when one asked, else above the list. */
  const run = async ({ action, record }: Pending, confirmed = false) => {
    if (action === 'reassign' || action === 'giveTo') return;
    setFailure(null);
    setBusy(record.address);
    // Taking back the row's newest open reassignment; an older one shows next.
    const newest = handedOver.get(record.address)?.[0];
    const outcome =
      action === 'revokeReassignment'
        ? newest
          ? await revokeReassignment(newest.id)
          : ({ ok: false, status: 404, code: 'mail.reassignment_not_found' } as const)
        : await changeAddress(action, record.address, action === 'giveBack' ? record.ownerSub : undefined);
    setBusy(null);
    refresh();
    if (outcome.ok) setDone(doneText(action, record.address, auto));
    else if (!confirmed) fail(outcome);
    return outcome;
  };

  const choose = (action: AddressAction, record: AddressRecord) => {
    setReassigned(null);
    setDone(null);
    if (action === 'reassign') setReassigning(record);
    else if (action === 'giveTo') setGiving({ address: record.address });
    else if (CONFIRM[action]) setConfirming({ action, record });
    else void run({ action, record });
  };

  const download = async () => {
    setFailure(null);
    setDownloading(true);
    const outcome = await exchangePlan();
    setDownloading(false);
    if (!outcome.ok) return fail(outcome);
    const url = URL.createObjectURL(new Blob([outcome.plan], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = planFileName(new Date());
    link.click();
    URL.revokeObjectURL(url);
  };

  const undo = async (id: number) => {
    setFailure(null);
    const outcome = await revokeReassignment(id);
    setReassigned(null);
    refresh();
    if (outcome.ok) setDone('Devir geri alındı.');
    else fail(outcome);
  };

  const give = () => {
    setReassigned(null);
    setDone(null);
    setGiving({});
  };
  const giveButton = writable ? (
    <Button size="sm" variant="primary" onClick={give}>
      <Plus aria-hidden /> Adres ver
    </Button>
  ) : null;

  const pills = ADDRESS_FILTERS.map(({ value, label }) => ({
    value,
    label,
    count: value === 'question' ? summary.questions : value === 'notInYk' ? summary.notInYk : value === 'reassigned' ? handedOver.size : undefined,
  })).filter((pill) => pill.value === 'all' || pill.value === filter || pill.count !== 0);

  return (
    <AppShellFill className="mx-auto w-full max-w-5xl gap-4">
      <PageHeader
        title="Adresler"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {/* On a phone the icon alone, so the title keeps its room beside Adres ver. */}
            <Button size="sm" variant="outline" onClick={() => void download()} disabled={downloading} aria-label="Exchange planını indir">
              <Download aria-hidden /> <span className="hidden sm:inline">Exchange planını indir</span>
            </Button>
            {giveButton}
          </div>
        }
        meta={
          records ? (
            <div role="group" aria-label="Özet" className="flex flex-wrap gap-x-6 gap-y-2">
              <Stat label="Etkin" value={summary.active} />
              <Stat label="Exchange bekliyor" value={summary.pending} />
              <Stat label="Bırakılmış" value={summary.released} />
              <Stat label="Karantina bitti" value={summary.available} />
              <Stat label="YK'da değil" value={summary.notInYk} />
              <Stat label="Karar bekleyen" value={summary.questions} />
            </div>
          ) : null
        }
      >
        {records ? (
          <div className="flex w-full flex-col gap-2 md:flex-row md:items-center">
            <SearchInput value={query} onValueChange={setQuery} size="sm" placeholder="Adres ya da ad ara" aria-label="Adres ya da ad ara" className="md:w-64" />
            <div className="max-w-full min-w-0 overflow-x-auto">
              <FilterPills value={filter} onValueChange={setFilter} options={pills} aria-label="Süzgeç" className="[&>button]:shrink-0 [&>button]:whitespace-nowrap" />
            </div>
          </div>
        ) : null}
      </PageHeader>
      {failure ? (
        <Notice tone="warning" role="alert">
          {failure}
        </Notice>
      ) : null}
      {records && reassignments === null ? (
        <Notice tone="warning" role="alert">
          Devirler okunamadı; devredilen postalar şu an görünmüyor.
        </Notice>
      ) : null}
      {done ? (
        <Notice tone="success" role="status">
          {done}
        </Notice>
      ) : null}
      {reassigned ? (
        <Notice tone="success" role="status">
          <span className="flex flex-wrap items-center gap-2">
            {reassigned.text}
            <Button size="xs" variant="outline" onClick={() => void undo(reassigned.id)}>
              Geri al
            </Button>
          </span>
        </Notice>
      ) : null}
      {records === null ? (
        <StateCard icon={CircleAlert} tone="warning" level={2} title="Adresler okunamadı." description="Biraz sonra yeniden dene." className="py-16" />
      ) : shown.length === 0 ? (
        <StateCard icon={all.length === 0 ? AtSign : SearchX} level={2} title={all.length === 0 ? 'Henüz adres yok' : 'Eşleşen adres yok'} className="py-16">
          {all.length === 0 && giveButton ? <div className="flex justify-center">{giveButton}</div> : null}
        </StateCard>
      ) : (
        <ul aria-label="Adresler" className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
          {shown.map((record) => (
            <AddressRow
              key={record.address}
              record={record}
              reassignments={handedOver.get(record.address) ?? []}
              records={all}
              actions={writable ? addressActions(record, all, handedOver.get(record.address)) : []}
              busy={busy === record.address}
              onAction={(action) => choose(action, record)}
            />
          ))}
        </ul>
      )}
      {confirming && CONFIRM[confirming.action] ? (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setConfirming(null)}
          title={CONFIRM[confirming.action]!.title}
          description={`${named(confirming.record)}. ${confirming.action === 'requestRemoval' ? removalText(auto) : CONFIRM[confirming.action]!.description}`}
          destructive={CONFIRM[confirming.action]!.destructive}
          actionLabel={ACTION_LABEL[confirming.action]}
          onAction={async () => {
            const outcome = await run(confirming, true);
            if (outcome && !outcome.ok) throw new Error(addressFailureText(outcome));
          }}
          failureMessage={(error) => (error instanceof Error ? error.message : 'İşlem tamamlanamadı.')}
        />
      ) : null}
      {giving ? (
        <GiveAddressDialog
          address={giving.address}
          onOpenChange={(open) => !open && setGiving(null)}
          onDone={(text) => {
            setGiving(null);
            setDone(text);
            refresh();
          }}
        />
      ) : null}
      {reassigning ? (
        <ReassignDialog
          leaver={reassigning}
          successors={all.filter((record) => record.state === 'active' && record.ownerSub !== reassigning.ownerSub)}
          onOpenChange={(open) => !open && setReassigning(null)}
          onDone={(id, text) => {
            setReassigning(null);
            setReassigned({ id, text });
            refresh();
          }}
        />
      ) : null}
    </AppShellFill>
  );
}

function AddressRow({
  record,
  reassignments,
  records,
  actions,
  busy,
  onAction,
}: {
  record: AddressRecord;
  reassignments: readonly OpenReassignment[];
  records: readonly AddressRecord[];
  actions: readonly AddressAction[];
  busy: boolean;
  onAction: (action: AddressAction) => void;
}) {
  const overflow: OverflowAction[] = actions.map((action, at) => ({
    key: action,
    label: ACTION_LABEL[action],
    variant: at === 0 && (action === 'confirmExchange' || action === 'answerRelease' || action === 'retryExchange' || action === 'giveTo') ? 'primary' : 'outline',
    disabled: busy,
    onSelect: () => onAction(action),
  }));
  const detail = addressDetail(record);
  const exchange = exchangeText(record);
  const owner = record.ownerName ?? (record.ownerSub === ERASED_OWNER ? 'Silinmiş kullanıcı' : null);
  return (
    <li className="flex flex-col gap-2 px-3 py-3 md:flex-row md:items-center md:gap-4">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="truncate text-sm font-medium text-foreground-strong">{record.address}</span>
          <Badge tone={record.state === 'active' ? 'success' : record.state === 'pending' ? 'info' : 'neutral'}>{STATE_LABEL[record.state]}</Badge>
          {record.inYk === false ? <Badge tone="warning">YK&apos;da değil</Badge> : null}
          {record.ownerErasing ? <Badge tone="warning">Hesap siliniyor</Badge> : null}
          {record.sync === 'pending' ? <Badge tone="info">{SYNC_TEXT.pending}</Badge> : null}
        </div>
        {owner ? <span className="truncate text-sm text-muted-foreground">{owner}</span> : null}
        {record.sync && record.sync !== 'pending' ? <span className="text-xs text-destructive">{SYNC_TEXT[record.sync]}</span> : null}
        {exchange ? <span className={`text-xs ${record.exchange?.state === 'sending' ? 'text-muted-foreground' : 'text-destructive'}`}>{exchange}</span> : null}
        {record.releaseQuestion ? <span className="text-sm text-warning">YK&apos;dan çıktı. Adres bırakılsın mı?</span> : null}
        {detail ? <span className="text-xs text-muted-foreground">{detail}</span> : null}
        {reassignments.map((reassignment) => (
          <span key={reassignment.id} className="text-xs text-foreground">
            {reassignmentText(reassignment, records)}
          </span>
        ))}
      </div>
      {overflow.length > 0 ? <OverflowActions actions={overflow} size="sm" aria-label={`${record.address} işlemleri`} className="justify-start md:justify-end" /> : null}
    </li>
  );
}

function ReassignDialog({
  leaver,
  successors,
  onOpenChange,
  onDone,
}: {
  leaver: AddressRecord;
  successors: readonly AddressRecord[];
  onOpenChange: (open: boolean) => void;
  onDone: (id: number, text: string) => void;
}) {
  const [successor, setSuccessor] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const items = successors.map((record) => ({ value: record.ownerSub, label: record.ownerName ? `${record.ownerName} (${record.address})` : record.address }));

  const save = async () => {
    if (!successor) return;
    setSaving(true);
    setFailure(null);
    const outcome = await reassignMail(leaver.ownerSub, successor);
    setSaving(false);
    if (!outcome.ok) return setFailure(addressFailureText(outcome));
    const to = successors.find((record) => record.ownerSub === successor)?.address ?? '';
    onDone(outcome.id, `${outcome.assigned} ileti ${to} adresine devredildi.`);
  };

  return (
    <Dialog open onOpenChange={(open) => !saving && onOpenChange(open)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>İletileri devret</DialogTitle>
          <DialogDescription>{named(leaver)}: kişinin bütün postaları seçilen kişiye atanır.</DialogDescription>
        </DialogHeader>
        <DialogBody className="flex flex-col gap-3">
          <Field label="Kime">
            <Combobox items={items} value={successor} onValueChange={setSuccessor} placeholder="Ad ya da adres" emptyText="Etkin adres yok." aria-label="Kime" />
          </Field>
          {failure ? (
            <Notice tone="warning" role="alert">
              {failure}
            </Notice>
          ) : null}
        </DialogBody>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" disabled={saving} />}>Vazgeç</DialogClose>
          <Button onClick={() => void save()} disabled={!successor || saving}>
            {saving ? 'Devrediliyor…' : 'Devret'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
