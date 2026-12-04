import { ComposeScreen } from '@/components/mail/ComposeScreen';
import { NoAccessHere } from '@/components/shell/PageStates';
import { can } from '@/lib/access';
import { pageAccess } from '@/lib/access-server';
import { FEATURES } from '@/lib/features';
import { hasFromMismatch, loadSignatures } from '@/lib/mail-server';
import { fromOptions } from '@/lib/send';

/**
 * "Yeni posta" (tickets 24, 25): from the person's own active address, and
 * for YK as info@ too (SPEC §7.1). The draft is kept in the box of the
 * Kimden chosen before it is made: one's own address in "Benim postalarım",
 * info@ in the team's drafts, which all of YK sees.
 */
export default async function Compose() {
  const access = await pageAccess();
  if (!access) return null;
  if (!can(access, 'compose')) return <NoAccessHere />;
  const options = fromOptions(access, FEATURES);
  if (options.length === 0) return <NoAccessHere />;
  const own = can(access, 'ownMail');
  const [mismatch, signatures] = await Promise.all([own ? hasFromMismatch() : false, loadSignatures(FEATURES.teamSend)]);
  return <ComposeScreen box={own ? 'personal' : 'team'} fromOptions={options} signatures={signatures} fromMismatch={mismatch} />;
}
