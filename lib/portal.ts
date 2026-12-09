import type { Card } from "@/types";

const PORTAL_KEY: Record<string, "travel" | "hotels" | "car"> = { travel: "travel", hotels: "hotels", carrental: "car" };

/** Categories a travel portal can pay more on. */
export const isPortalCategory = (categoryId: string) => categoryId in PORTAL_KEY;

/** The card's rate when booking this category through its travel portal (0 when it has none). */
export function portalRateFor(card: Pick<Card, "portal">, categoryId: string): number {
  const key = PORTAL_KEY[categoryId];
  return (key && card.portal?.[key]) || 0;
}
