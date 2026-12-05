import { AppShellFill, StateCard } from '@skylab-kulubu/skylcn-ui';

/** While a page of the shell is read: the menu stays, the page says it is coming. */
export default function MailLoading() {
  return (
    <AppShellFill className="items-center justify-center">
      <StateCard loading level={2} title="Yükleniyor" />
    </AppShellFill>
  );
}
