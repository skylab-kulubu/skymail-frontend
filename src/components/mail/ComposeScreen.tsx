'use client';

import { useRouter } from 'next/navigation';
import { ComposeWindow, type ComposeWindowProps } from './ComposeWindow';

export type ComposeScreenProps = Omit<ComposeWindowProps, 'start' | 'layout' | 'onClose' | 'onChanged' | 'boxByFrom'>;

/**
 * "Yeni posta" on a page of its own (/compose): the writing window, whose
 * box follows Kimden (info@ writes in the team's drafts); closing it goes
 * back to the person's own inbox, or to the team box when they have none.
 */
export function ComposeScreen(props: ComposeScreenProps) {
  const router = useRouter();
  return <ComposeWindow {...props} boxByFrom start={{ kind: 'new' }} layout="page" onClose={() => router.push(props.box === 'team' ? '/team/open' : '/inbox')} />;
}
