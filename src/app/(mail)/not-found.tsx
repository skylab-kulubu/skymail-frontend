import { ErrorScenePage } from '@skylab-kulubu/skylcn-ui';

/** A page SkyMail does not have, inside the shell: the 404 scene in Turkish, readable in both themes. */
export default function NotFound() {
  return <ErrorScenePage kind="notFound" href="/" as="div" />;
}
