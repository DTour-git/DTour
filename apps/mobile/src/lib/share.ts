// What the Share button sends: the title and, once EXPO_PUBLIC_SITE_URL is set, a link to the same
// page on the website, which anyone can open (reading is public) and which shows a preview card.

/** The site's origin, or null if `siteUrl` isn't an http(s) address. */
export function siteOrigin(siteUrl: string | null | undefined): string | null {
  if (typeof siteUrl !== 'string') return null;
  try {
    const u = new URL(siteUrl.trim());
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.origin : null;
  } catch {
    return null;
  }
}

/**
 * The message for Share.share(): "Title — DTour" plus the web address of `path` (a web route such as
 * /b/campus-buzz/3) on its own line. The link goes in the message, not Share's `url`, so Android sends
 * it too and iOS doesn't send it twice.
 */
export function shareMessage(
  title: string,
  path: string,
  siteUrl: string | null | undefined = process.env.EXPO_PUBLIC_SITE_URL,
  label = 'DTour',
): string {
  const text = `${title.trim()} — ${label}`;
  const origin = siteOrigin(siteUrl);
  if (!origin || !path.startsWith('/') || path.startsWith('//')) return text;
  return `${text}\n${origin}${path}`;
}
