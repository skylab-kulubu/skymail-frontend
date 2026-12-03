/** SkyMail's roles on the `skymail` client (SPEC §4) and what each opens. */
export const ROLE_LABELS: Readonly<Record<string, string>> = {
  'skymail:use': 'Benim postalarım',
  'skymail:manage': 'info@ / Sahipsiz',
  'skymail:read': 'Salt okur (DK)',
};

/** The labels of the SkyMail roles among `roles`, in ROLE_LABELS' order. */
export function roleLabels(roles: readonly string[]): string[] {
  return Object.keys(ROLE_LABELS)
    .filter((role) => roles.includes(role))
    .map((role) => ROLE_LABELS[role]);
}
