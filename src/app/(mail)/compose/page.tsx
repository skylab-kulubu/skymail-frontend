import { StateCard } from '@skylab-kulubu/skylcn-ui';
import { ComposeScreen } from '@/components/mail/ComposeScreen';
import { NoAccessHere } from '@/components/shell/PageStates';
import { can } from '@/lib/access';
import { pageAccess } from '@/lib/access-server';
import { FEATURES } from '@/lib/features';
import { hasFromMismatch } from '@/lib/mail-server';
import { fromOptions } from '@/lib/send';

/**
 * "Yeni posta" (ticket 24): from the person's own active address. info@
 * joins Kimden for YK once sending as it is there (ticket 18); until then YK
 * without an address of their own is told so.
 */
export default async function Compose() {
  const access = await pageAccess();
  if (!access) return null;
  if (!can(access, 'compose')) return <NoAccessHere />;
  const options = fromOptions(access, FEATURES);
  if (options.length === 0) {
    return <StateCard level={2} title="info@ adına gönderim henüz açılmadı." description="Kendi kulüp adresin atanınca buradan gönderebilirsin." className="py-16" />;
  }
  const mismatch = can(access, 'ownMail') ? await hasFromMismatch() : false;
  return <ComposeScreen fromOptions={options} fromMismatch={mismatch} />;
}
