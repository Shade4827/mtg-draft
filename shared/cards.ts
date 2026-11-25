import type { PoolCardArt } from "./deck-list";

export interface CardSummary {
  oracleId: string;
  nameEn: string;
  nameJa: string | null;
  typeLine: string;
  manaCost: string | null;
  colors: string[];
  rarity: string;
  setCode: string;
  setName: string;
  releasedAt: string;
  imageSmall: string | null;
  imageNormal: string | null;
  imageSmallBack: string | null;
  imageNormalBack: string | null;
}

export interface CardMetaResponse {
  updatedAt: string | null;
  scryfallUpdatedAt: string | null;
  cardCount: number;
}

export interface CardSearchResponse {
  query: string;
  cards: CardSummary[];
  reason?: "too_short";
}

export interface DeckListLookupResponse {
  cards: CardSummary[];
}

export interface PoolArtResponse {
  cards: PoolCardArt[];
}

export interface CardDetail {
  oracleId: string;
  nameEn: string;
  nameJa: string | null;
  typeLine: string;
  manaCost: string | null;
  colors: string[];
  rarity: string;
  setCode: string;
  setName: string;
  releasedAt: string;
  imageNormal: string | null;
  imageNormalBack: string | null;
}

export interface CardDetailResponse {
  cards: CardDetail[];
}
