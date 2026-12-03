import { cn } from '@skylab-kulubu/skylcn-ui';
import { X } from 'lucide-react';
import { isClubAddress, TEAM_ADDRESS } from './addresses';
import { displayName } from './format';
import type { MailAddress } from './types';

export type AddressChipProps = Readonly<{
  address: MailAddress;
  /** Writes the address after the name, as a message's header does. */
  showAddress?: boolean;
  /** An address that cannot be sent to: drawn in red and said so. */
  invalid?: boolean;
  /** A remove button at the end, as in the recipient box. */
  onRemove?: () => void;
  className?: string;
}>;

const TONE = {
  team: 'border-info/35 bg-info/10 text-info',
  club: 'border-skylab-400/40 bg-skylab-500/10 text-foreground',
  other: 'border-border bg-muted text-secondary-foreground',
  invalid: 'border-destructive/40 bg-destructive/10 text-destructive',
} as const;

/** Which colour an address gets: info@, a club address, anyone else. */
export function addressTone(address: string, invalid = false): keyof typeof TONE {
  if (invalid) return 'invalid';
  const lower = address.toLowerCase();
  if (lower === TEAM_ADDRESS) return 'team';
  return isClubAddress(lower) ? 'club' : 'other';
}

/**
 * One address as a small chip: the name, the address on hover (or written
 * out with `showAddress`). Club addresses and info@ get their own tint, so
 * a reader sees at a glance which recipients are the club's.
 */
export function AddressChip({ address, showAddress = false, invalid = false, onRemove, className }: AddressChipProps) {
  const name = displayName(address);
  const hasName = name !== address.address;
  return (
    <span
      data-slot="address-chip"
      title={hasName && !showAddress ? address.address : undefined}
      className={cn(
        'inline-flex max-w-full min-w-0 items-center gap-1 rounded-md border px-1.5 py-0.5 text-xs leading-5',
        TONE[addressTone(address.address, invalid)],
        className,
      )}
    >
      <span className="truncate">
        {name}
        {showAddress && hasName ? <span className="text-muted-foreground"> &lt;{address.address}&gt;</span> : null}
      </span>
      {invalid ? <span className="sr-only"> (geçersiz adres)</span> : null}
      {onRemove ? (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Kaldır: ${address.address}`}
          className="-mr-0.5 grid size-4 shrink-0 place-content-center rounded-sm text-muted-foreground outline-hidden hover:bg-accent-strong hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:size-6"
        >
          <X aria-hidden className="size-3" />
        </button>
      ) : null}
    </span>
  );
}
