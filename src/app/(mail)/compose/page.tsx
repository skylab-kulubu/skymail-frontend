import { ComposeScreen } from '@/components/mail/ComposeScreen';
import { NoAccessHere } from '@/components/shell/PageStates';
import { can } from '@/lib/access';
import { pageAccess } from '@/lib/access-server';
import { FEATURES } from '@/lib/features';
import { hasFromMismatch, loadSignatures } from '@/lib/mail-server';
import { fromOptions } from '@/lib/send';

/**
 * "Yeni posta" (ticket 24): from the person's own active address, kept as a
 * draft of "Benim postalarım" while it is written. info@ joins Kimden for YK
 * once sending as it is there (ticket 18; the team box's writing is ticket
 * 25); until then YK without an address of their own has no "Yeni posta"
 * (src/lib/access.ts).
 */
export default async function Compose() {
  const access = await pageAccess();
  if (!access) return null;
  if (!can(access, 'compose')) return <NoAccessHere />;
  const options = fromOptions(access, FEATURES);
  if (options.length === 0) return <NoAccessHere />;
  const own = can(access, 'ownMail');
  const [mismatch, signatures] = await Promise.all([own ? hasFromMismatch() : false, loadSignatures(FEATURES.teamSend)]);
  // Without an address of their own YK writes as info@, in the team box's drafts.
  return <ComposeScreen box={own ? 'personal' : 'team'} fromOptions={options} signatures={signatures} fromMismatch={mismatch} />;
}
