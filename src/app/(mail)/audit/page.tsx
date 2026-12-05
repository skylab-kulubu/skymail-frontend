import { AuditLogScreen } from '@/components/audit/AuditLogScreen';
import { NoAccessHere } from '@/components/shell/PageStates';
import { can } from '@/lib/access';
import { pageAccess } from '@/lib/access-server';
import { loadMailAccess } from '@/lib/mail-server';

/** "Denetim kaydı" (SPEC §4): DK's reading of others' mail, for YK and DK. `?page=` from 1. */
export default async function AuditLog({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const access = await pageAccess();
  if (!access) return null;
  if (!can(access, 'audit')) return <NoAccessHere />;
  const raw = (await searchParams).page;
  const asked = Number(Array.isArray(raw) ? raw[0] : raw);
  const page = Number.isInteger(asked) && asked >= 1 && asked <= 100_000 ? asked : 1;
  return <AuditLogScreen log={await loadMailAccess(page)} />;
}
