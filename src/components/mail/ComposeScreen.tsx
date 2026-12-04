'use client';

import { useRouter } from 'next/navigation';
import { ComposeWindow, type ComposeWindowProps } from './ComposeWindow';

export type ComposeScreenProps = Omit<ComposeWindowProps, 'start' | 'layout' | 'onClose' | 'onChanged'>;

/** "Yeni posta" on a page of its own (/compose): the writing window; closing it goes back to the inbox. */
export function ComposeScreen(props: ComposeScreenProps) {
  const router = useRouter();
  return <ComposeWindow {...props} start={{ kind: 'new' }} layout="page" onClose={() => router.push(props.box === 'team' ? '/team/open' : '/inbox')} />;
}
