import { SkylabMark, TaskPage } from '@skylab-kulubu/skylcn-ui';
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

/**
 * The frame for the screens outside the mail shell: sign-in and the skeleton's
 * home. skylcn-ui's TaskPage with the product's name beside the SKY LAB mark.
 */
export function AuthScreen({
  Icon,
  tone = 'brand',
  title,
  description,
  actions,
  children,
}: {
  Icon?: LucideIcon;
  tone?: 'brand' | 'warning';
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <TaskPage
      icon={Icon}
      tone={tone}
      title={title}
      description={description}
      actions={actions}
      align="center"
      brand={
        <>
          <SkylabMark size={22} />
          <span className="text-sm font-semibold tracking-tight">SkyMail</span>
        </>
      }
    >
      {children}
    </TaskPage>
  );
}
