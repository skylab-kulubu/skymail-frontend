import { ErrorScenePage } from '@skylab-kulubu/skylcn-ui';

/** An address outside the shell's pages: the 404 scene on its own. */
export default function NotFound() {
  return <ErrorScenePage kind="notFound" href="/" />;
}
