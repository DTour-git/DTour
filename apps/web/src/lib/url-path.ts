/**
 * False when a path has a broken %-escape ("/wiki/%E0%A4", "/u/%ZZ"). Next.js decodes route params
 * with decodeURIComponent, which throws a URIError on these, so the page would answer 500.
 */
export function pathDecodes(path: string): boolean {
  try {
    decodeURIComponent(path);
    return true;
  } catch {
    return false;
  }
}
