/**
 * The storefront's address: VITE_STOREFRONT_URL, else the live domain (www.ordermyprint.in),
 * or the local dev server. Used by the visual editor canvas and the Launch preview link.
 */
export const STOREFRONT_URL: string = (
  import.meta.env.VITE_STOREFRONT_URL ?? (import.meta.env.DEV ? "http://localhost:3100" : "https://www.ordermyprint.in")
).replace(/\/+$/, "");
