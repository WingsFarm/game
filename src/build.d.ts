/** Build label from vite.config.ts: short commit (+ "*" if the tree had uncommitted changes) and build time. */
declare const __BUILD__: string;
/** Content hash (10 hex) per file under public/assets/, from vite.config.ts: versions the URLs (config/assets.ts). */
declare const __ASSET_V__: Record<string, string>;
