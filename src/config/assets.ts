/**
 * URL of a file in public/ with its content version appended ("assets/map/map.png?v=1a2b3c4d5e").
 * The service worker precaches these exact URLs (vite.config.ts manifestTransforms), so on the first
 * visit it gets them from the HTTP cache the page just filled instead of downloading them again, and a
 * changed file gets a new URL. Unknown paths are returned unchanged.
 */
export function assetUrl(path: string): string {
  const v = typeof __ASSET_V__ !== 'undefined' ? __ASSET_V__[path] : undefined;
  return v ? `${path}?v=${v}` : path;
}
