/** Public address of the site, for canonical links and the sitemap. Set NEXT_PUBLIC_SITE_URL when a custom domain goes live. */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://mycreditcardinal.vercel.app").replace(/\/+$/, "");
