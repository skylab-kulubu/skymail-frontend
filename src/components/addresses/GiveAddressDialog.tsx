'use client';

import {
  Button,
  Combobox,
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  Input,
  Notice,
  type ComboboxItem,
} from '@skylab-kulubu/skylcn-ui';
import { useEffect, useRef, useState } from 'react';
import { CLUB_DOMAIN } from '@/components/mail/addresses';
import { giveAddress, searchMembers, suggestAddresses, ykWithoutAddress } from '@/lib/address-actions';
import { addressFailureText, STATE_LABEL } from '@/lib/address-admin';
import {
  firstSuggestion,
  givenText,
  localPartOf,
  localPartProblem,
  memberHint,
  memberQueryOk,
  MIN_MEMBER_QUERY,
  searchFailureText,
  suggestedLocalPart,
  suggestionProblem,
  type MemberChoice,
  type Suggestion,
} from '@/lib/address-give';

/** How long after the last key the search goes (skymail-backend: at least 300 ms, 2 characters). */
const SEARCH_DELAY_MS = 300;

/**
 * "Adres ver" (ticket 25): YK picks one of YK without an address (listed
 * before anything is typed, GET /v1/members/yk) or finds any Member by name, takes the suggested
 * ad.soyad address or writes another, and gives it (POST /v1/addresses). The
 * address is checked as it is typed, as skymail-backend checks it; the
 * backend's refusals (taken, quarantined, not a Member …) are said under the
 * form. Opened from a free row ("Bu adresi ver") it holds that address
 * from the start and no suggestion replaces it. YK's alone: the screen
 * draws it only when it is writable.
 */
export function GiveAddressDialog({
  address: given,
  onOpenChange,
  onDone,
}: {
  /** The free address a row offered; the field starts with it. */
  address?: string;
  onOpenChange: (open: boolean) => void;
  onDone: (text: string) => void;
}) {
  const [found, setFound] = useState<MemberChoice[]>([]);
  const [member, setMember] = useState<MemberChoice | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchFailure, setSearchFailure] = useState<string | null>(null);
  const [local, setLocal] = useState(given ? localPartOf(given) : '');
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // YK without an address (GET /v1/members/yk), offered before anything is typed; 'failed' when it cannot be read.
  const [yk, setYk] = useState<readonly MemberChoice[] | 'failed' | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Only the last search's and the last choice's answers count.
  const searchSeq = useRef(0);
  const suggestSeq = useRef(0);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  useEffect(() => {
    let live = true;
    ykWithoutAddress().then(
      (outcome) => live && setYk(outcome.ok ? outcome.members : 'failed'),
      () => live && setYk('failed'),
    );
    return () => {
      live = false;
    };
  }, []);
  const ykList = Array.isArray(yk) ? (yk as readonly MemberChoice[]) : [];

  const search = (typed: string) => {
    if (timer.current) clearTimeout(timer.current);
    const q = typed.trim();
    // Choosing someone writes their name into the field: that is not a search.
    if (found.some((m) => m.name === q) || member?.name === q) return;
    if (!memberQueryOk(q)) {
      searchSeq.current += 1;
      setSearching(false);
      setSearchFailure(null);
      setFound([]);
      return;
    }
    setSearching(true);
    timer.current = setTimeout(async () => {
      const seq = ++searchSeq.current;
      const outcome = await searchMembers(q);
      if (seq !== searchSeq.current) return;
      setSearching(false);
      if (!outcome.ok) {
        setFound([]);
        setSearchFailure(searchFailureText(outcome));
        return;
      }
      setSearchFailure(null);
      setFound(outcome.members);
    }, SEARCH_DELAY_MS);
  };

  const choose = async (sub: string | null) => {
    const next = (sub && (found.find((m) => m.sub === sub) ?? ykList.find((m) => m.sub === sub) ?? (member?.sub === sub ? member : null))) || null;
    setMember(next);
    setFailure(null);
    setSuggestion(null);
    const seq = ++suggestSeq.current;
    // The row's address stays whoever is chosen.
    if (given) return;
    if (!next || next.address) {
      setLocal('');
      return;
    }
    // The name's own address at once; the backend's first free one when it answers.
    setLocal(suggestedLocalPart(next.givenName, next.familyName));
    const outcome = await suggestAddresses(next.givenName, next.familyName, next.sub);
    if (seq !== suggestSeq.current || !outcome.ok) return;
    const first = firstSuggestion(outcome.suggestions);
    if (!first) return;
    setLocal(localPartOf(first.address));
    setSuggestion(first);
  };

  const address = `${local}@${CLUB_DOMAIN}`;
  const fieldProblem = localPartProblem(local) ?? (suggestion && address === suggestion.address ? suggestionProblem(suggestion) : null);
  const canSave = Boolean(member && !member.address && local && !fieldProblem && !saving);

  const save = async () => {
    if (!member || !canSave) return;
    setSaving(true);
    setFailure(null);
    const outcome = await giveAddress(address, member.sub);
    setSaving(false);
    if (!outcome.ok) return setFailure(addressFailureText(outcome));
    onDone(givenText(outcome.address, outcome.state));
  };

  // The chosen Member stays in the list while a new search is out, so the field keeps their name.
  const people = member && !found.some((m) => m.sub === member.sub) ? [member, ...found] : found;
  const items: ComboboxItem[] = people.map((m) => {
    const hint = memberHint(m);
    return { value: m.sub, label: m.name, ...(hint ? { hint } : {}) };
  });

  return (
    <Dialog open onOpenChange={(open) => !saving && onOpenChange(open)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Adres ver</DialogTitle>
          <DialogDescription>{given ? `${given} seçilen üyeye verilir.` : "Yeni adres Exchange'te eklenene dek bekler."}</DialogDescription>
        </DialogHeader>
        <DialogBody className="flex flex-col gap-3">
          <Field label="Üye" error={searchFailure ?? undefined}>
            <Combobox
              items={items}
              value={member?.sub ?? null}
              onValueChange={(sub) => void choose(sub)}
              onSearch={search}
              minSearch={MIN_MEMBER_QUERY}
              loading={searching}
              placeholder="Ad ya da soyad"
              emptyText="Üye bulunamadı."
              aria-label="Üye"
              disabled={saving}
            />
          </Field>
          {!member ? (
            <section aria-labelledby="adressiz-yk" className="flex flex-col gap-1.5">
              <h3 id="adressiz-yk" className="text-xs font-medium text-secondary-foreground">
                Adresi olmayan YK üyeleri
              </h3>
              {yk === null ? (
                <p className="text-xs text-muted-foreground">Okunuyor…</p>
              ) : yk === 'failed' ? (
                <p className="text-xs text-muted-foreground">Liste okunamadı; adla arayabilirsin.</p>
              ) : ykList.length === 0 ? (
                <p className="text-xs text-muted-foreground">Adresi olmayan YK üyesi yok.</p>
              ) : (
                <ul className="flex flex-wrap gap-1.5">
                  {ykList.map((m) => (
                    <li key={m.sub}>
                      <Button size="sm" variant="outline" disabled={saving} onClick={() => void choose(m.sub)}>
                        {m.name}
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ) : null}
          {member?.address ? (
            <Notice tone="info" role="status">
              {`${member.name} kişisinin adresi var: ${member.address}${member.addressState ? ` (${STATE_LABEL[member.addressState]})` : ''}.`}
            </Notice>
          ) : null}
          {(member ? !member.address : Boolean(given)) ? (
            <Field label="Adres" error={fieldProblem ?? undefined}>
              <div className="flex min-w-0 items-center gap-2">
                <Input
                  aria-label="Adres"
                  value={local}
                  onChange={(event) => {
                    setFailure(null);
                    // What the person types wins over a suggestion still on its way.
                    suggestSeq.current += 1;
                    setLocal(localPartOf(event.target.value));
                  }}
                  inputSize="sm"
                  maxLength={200}
                  autoComplete="off"
                  spellCheck={false}
                  className="min-w-0 flex-1"
                  disabled={saving}
                />
                <span className="shrink-0 text-sm text-muted-foreground">@{CLUB_DOMAIN}</span>
              </div>
            </Field>
          ) : null}
          {failure ? (
            <Notice tone="warning" role="alert">
              {failure}
            </Notice>
          ) : null}
        </DialogBody>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" disabled={saving} />}>Vazgeç</DialogClose>
          <Button variant="primary" onClick={() => void save()} pending={saving} disabled={!canSave && !saving}>
            Ver
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
