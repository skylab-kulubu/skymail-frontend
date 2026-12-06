import "server-only";
import { cache } from "react";
import { sessionToken } from "@/lib/auth/server-token";
import { fetchShell, NO_SHELL, shellCache, type Shell } from "@/lib/shell-apps";
import { coreApiUrl, profilePictureOrigin } from "@/lib/shell-env";

/** One per server process: core is asked at most once a minute per person (shell-apps.ts). */
const shells = shellCache();

/**
 * The person's app launcher and photo for the mail shell, from core's
 * `GET /v1/users/me/shell` (shell-apps.ts) with the session's access token,
 * which the browser never sees. Read once per request; NO_SHELL (the plain
 * brand and initials) whenever there is no live token or core does not answer.
 * It never throws.
 */
export const loadShell = cache(async (): Promise<Shell> => {
  try {
    const token = await sessionToken();
    const accessToken = token && !token.error ? token.accessToken : undefined;
    if (!accessToken) return NO_SHELL;
    const load = () => fetchShell(coreApiUrl(), accessToken, profilePictureOrigin());
    // Without a subject there is no key to hold the answer under: ask, never share.
    const shell = token?.subject ? await shells.get(token.subject, load) : await load();
    return shell ?? NO_SHELL;
  } catch {
    // The layout starts this before it knows the page will show the shell: a
    // failure here (the session unreadable, say) is the access check's to tell.
    return NO_SHELL;
  }
});
