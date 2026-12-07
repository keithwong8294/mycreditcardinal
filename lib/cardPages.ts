import type { Card } from "@/types";
import { CARDS, CARD_MAP } from "./cards";
import { CURRENCY_MAP } from "./currencies";
import type { Valuation } from "./engine";
import { buildWallet, scoreWallet, type WalletScore } from "./sandbox";

/**
 * Public card pages (/cards/<slug>) and head-to-head pages (/compare/<a>-vs-<b>).
 * Everything is scored at the landing page's sample spending, at cash-out and
 * at MCC values, so the numbers match the rest of the site.
 */

export const SAMPLE_SPEND: Record<string, number> = {
  dining: 420, groceries: 610, gas: 160, travel: 250, hotels: 0, streaming: 45,
  online: 310, entertainment: 0, transit: 90, rent: 0, drugstore: 35, other: 680,
};
export const SAMPLE_MONTHLY = Object.values(SAMPLE_SPEND).reduce((a, b) => a + b, 0);

export type PointMode = "floor" | "mcc";
export const MODES: PointMode[] = ["floor", "mcc"];
export const VALUATIONS: Record<PointMode, Valuation> = {
  floor: (currencyId) => CURRENCY_MAP[currencyId]?.floor ?? 100,
  mcc: "composite",
};

const kebab = (s: string) =>
  s.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** "capital-one-venture-x"; the issuer is left out when the name already starts with it. */
export function cardSlug(card: Pick<Card, "issuer" | "name">): string {
  const issuer = kebab(card.issuer);
  const name = kebab(card.name);
  return name.startsWith(issuer) ? name : `${issuer}-${name}`;
}

export const PUBLIC_CARDS = CARDS.filter((c) => c.status === "active");
const BY_SLUG = new Map(PUBLIC_CARDS.map((c) => [cardSlug(c), c]));
export const cardBySlug = (slug: string) => BY_SLUG.get(slug);

export const fullName = (c: Card) => (c.name.startsWith(c.issuer) ? c.name : `${c.issuer} ${c.name}`);

/** Matchups people actually search for. Any other pair still works, it just isn't listed. */
const PAIRS: [string, string][] = [
  ["csp", "csr"],
  ["csp", "c1_venturex"],
  ["csr", "c1_venturex"],
  ["csr", "amex_plat"],
  ["amex_gold", "csp"],
  ["amex_gold", "amex_plat"],
  ["amex_gold", "amex_bcp"],
  ["amex_bcp", "amex_bce"],
  ["c1_venture", "c1_venturex"],
  ["c1_venture", "csp"],
  ["c1_venture", "citi_strata_premier"],
  ["citi_strata_premier", "csp"],
  ["citi_strata_elite", "csr"],
  ["cfu", "cff"],
  ["cfu", "citi_double_cash"],
  ["wf_active_cash", "citi_double_cash"],
  ["wf_active_cash", "cfu"],
  ["c1_quicksilver", "wf_active_cash"],
  ["c1_savorone", "amex_bcp"],
  ["citi_custom_cash", "cff"],
  ["discover_it", "cff"],
  ["bilt_obsidian", "amex_gold"],
  ["bilt_palladium", "c1_venturex"],
  ["bilt", "cfu"],
  ["amazon_prime", "cfu"],
  ["citi_costco", "amex_bcp"],
  ["robinhood_gold", "wf_active_cash"],
  ["wf_autograph", "c1_savorone"],
  ["amex_delta_gold", "chase_united_explorer"],
  ["amex_hilton_surpass", "chase_marriott_boundless"],
  ["chase_hyatt", "chase_marriott_boundless"],
  ["chase_ink_preferred", "amex_bbp"],
  ["chase_ink_cash", "chase_ink_unlimited"],
  ["usb_cash_plus", "citi_custom_cash"],
  ["boa_ccr", "citi_custom_cash"],
];

export const COMPARISONS = PAIRS.filter(([a, b]) => CARD_MAP[a]?.status === "active" && CARD_MAP[b]?.status === "active").map(
  ([a, b]) => ({ a: CARD_MAP[a], b: CARD_MAP[b], slug: compareSlug(CARD_MAP[a], CARD_MAP[b]) })
);

export function compareSlug(a: Card, b: Card): string {
  return `${cardSlug(a)}-vs-${cardSlug(b)}`;
}

export function parseCompareSlug(slug: string): [Card, Card] | null {
  const parts = slug.split("-vs-");
  if (parts.length !== 2) return null;
  const a = cardBySlug(parts[0]);
  const b = cardBySlug(parts[1]);
  return a && b && a.id !== b.id ? [a, b] : null;
}

/** Listed matchups that include this card, then a few cards of the same kind and fee range. */
export function relatedComparisons(card: Card, max = 6): { other: Card; slug: string }[] {
  const out = COMPARISONS.filter((p) => p.a.id === card.id || p.b.id === card.id).map((p) => ({
    other: p.a.id === card.id ? p.b : p.a,
    slug: p.slug,
  }));
  const feeBand = (f: number) => (f === 0 ? 0 : f < 200 ? 1 : 2);
  for (const c of PUBLIC_CARDS) {
    if (out.length >= max) break;
    if (c.id === card.id || out.some((o) => o.other.id === c.id) || c.business !== card.business) continue;
    if (feeBand(c.fee) === feeBand(card.fee) && c.currency !== card.currency) out.push({ other: c, slug: compareSlug(card, c) });
  }
  return out.slice(0, max);
}

/** Yearly score for a set of cards at the sample spending, all credits counted. */
export function sampleScore(cardIds: string[]): Record<PointMode, WalletScore> {
  const wallet = buildWallet(cardIds.map((cardId) => ({ cardId })), SAMPLE_SPEND);
  return Object.fromEntries(MODES.map((m) => [m, scoreWallet(wallet, SAMPLE_SPEND, VALUATIONS[m], "all")])) as Record<
    PointMode,
    WalletScore
  >;
}

export const dollars = (n: number) =>
  n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
