export type CardSlot = "a" | "b";

const TABLES = {
  a: { cards: "cards_a", fts: "cards_fts_a" },
  b: { cards: "cards_b", fts: "cards_fts_b" },
} as const;

export function parseSlot(value: unknown): CardSlot {
  return value === "b" ? "b" : "a";
}

export function otherSlot(slot: CardSlot): CardSlot {
  return slot === "a" ? "b" : "a";
}

export function slotTables(slot: CardSlot): {
  cards: "cards_a" | "cards_b";
  fts: "cards_fts_a" | "cards_fts_b";
} {
  return TABLES[slot];
}
