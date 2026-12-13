import type { CardSummary } from "#shared/cards";
import type {
  DeckListLanguage,
  DeckListPreview,
  DeckListPreviewLine,
  PoolCardArt,
} from "#shared/deck-list";
import type { DraftPublicView, PhysicalCard, YourDraftView } from "#shared/draft-room";
import type { OpenCardDetail } from "./card-detail";

export interface DraftFormState {
  draft: DraftPublicView;
  you: YourDraftView;
  editor: PhysicalCard[];
  editingPackId: string | null;
}

export interface DraftBoardViewProps extends DraftFormState {
  isHost: boolean;
  playerCount: number;
  query: string;
  results: CardSummary[];
  searching: boolean;
  searchError: string;
  deckListText: string;
  listOpen?: boolean;
  deckListBusy: boolean;
  deckListError: string;
  deckList: DeckListPreview | null;
  importFailures: DeckListPreviewLine[];
  poolLanguage: DeckListLanguage;
  poolArt: PoolCardArt[];
  poolArtBusy: boolean;
  poolArtError: string;
  cardDetail: OpenCardDetail | null;
}

export const cardSearchError = "カードを検索できません。";
export const deckListLookupError = "カード名を照合できません。";
export const poolArtLoadError = "画像を読み込めません。テキストは保存できます。";

export function roundLabel(draft: DraftPublicView): string {
  return `${draft.round}巡目`;
}

export function registerModeText(
  mode: DraftPublicView["mode"],
  isHost: boolean,
  playerCount: number,
): string {
  if (mode === "host") return isHost ? `${playerCount}人分を登録` : "主催者が登録";
  return "自分のパックを登録";
}

export function isFirstPack(state: DraftFormState): boolean {
  const first = state.you.packs[0];
  if (!first) return true;
  return state.editingPackId === first.packId;
}

// 基準は最初のパックの枚数。無ければ、この巡で確定した枚数。
function referencePackCount(state: DraftFormState): number | null {
  return state.you.firstPackCount ?? state.draft.confirmedCount;
}

export function countMismatchText(count: number): string {
  return `この巡の枚数（${count}枚）と違います。`;
}

export function composerWarning(state: DraftFormState): string {
  if (state.editor.length === 0 || isFirstPack(state)) return "";
  const count = referencePackCount(state);
  if (count == null || state.editor.length === count) return "";
  return countMismatchText(count);
}

export function cardLabel(card: { nameEn: string; nameJa: string | null }): string {
  return card.nameJa ? `${card.nameJa}（${card.nameEn}）` : card.nameEn;
}
