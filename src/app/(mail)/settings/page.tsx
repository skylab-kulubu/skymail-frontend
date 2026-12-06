import { SettingsScreen } from '@/components/settings/SettingsScreen';
import { NoAccessHere } from '@/components/shell/PageStates';
import { can } from '@/lib/access';
import { pageAccess } from '@/lib/access-server';
import { loadSettings } from '@/lib/mail-server';

/** Ayarlar: the person's signature and new mail notices (with an active address) and info@'s signature (YK). */
export default async function Settings() {
  const access = await pageAccess();
  if (!access) return null;
  if (!can(access, 'settings')) return <NoAccessHere />;
  const { own, team } = await loadSettings();
  return <SettingsScreen own={own} team={team} teamDigest={can(access, 'teamWrite')} />;
}
