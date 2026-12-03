import type { Metadata } from 'next';
import { MailPartsPreview, type PreviewScreen } from './MailPartsPreview';

export const metadata: Metadata = { title: 'Posta parçaları' };

const SCREENS: readonly PreviewScreen[] = ['liste', 'okuma', 'ekip', 'yazma', 'kisayollar'];

/**
 * The mail parts on made-up data, under `next dev` only (next.config.ts
 * pageExtensions): /onizleme/posta?ekran=liste|okuma|ekip|yazma|kisayollar.
 */
export default async function MailPartsPreviewPage({ searchParams }: { searchParams: Promise<{ ekran?: string }> }) {
  const { ekran } = await searchParams;
  const screen = SCREENS.find((name) => name === ekran) ?? 'liste';
  return <MailPartsPreview key={screen} screen={screen} />;
}
