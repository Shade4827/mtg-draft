import type { CardSummary } from "#shared/cards";
import type { DeckListLanguage, DeckListPreview, PoolCardArt } from "#shared/deck-list";
import type { DraftPublicView, PhysicalCard, YourDraftView } from "#shared/draft-room";

// 登録フォームの表示と、保存を送る前の判定で同じ結果にする。
export interface DraftFormState {
  draft: DraftPublicView;
  you: YourDraftView;
  editor: PhysicalCard[];
  editingPackId: string | null;
}

export interface DraftBoardViewProps extends DraftFormState {
  isHost: boolean;
  query: string;
  results: CardSummary[];
  searching: boolean;
  searchError: string;
  confirmCount: boolean;
  deckListText: string;
  deckListBusy: boolean;
  deckListError: string;
  deckList: DeckListPreview | null;
  poolLanguage: DeckListLanguage;
  poolArt: PoolCardArt[];
  poolArtBusy: boolean;
  poolArtError: string;
}

export const cardSearchError = "カードを検索できません。";
export const deckListLookupError = "カード名を照合できません。";
export const poolArtLoadError = "画像を読み込めません。テキストは保存できます。";

export function roundLabel(draft: DraftPublicView): string {
  return `${draft.round}巡目`;
}

export function registerModeText(mode: DraftPublicView["mode"], isHost: boolean): string {
  if (mode === "host") return isHost ? "4人分を登録" : "主催者が登録";
  return "自分のパックを登録";
}

export function isFirstPack(state: DraftFormState): boolean {
  const first = state.you.packs[0];
  if (!first) return true;
  return state.editingPackId === first.packId;
}

export function needsConfirm(state: DraftFormState): boolean {
  if (state.editor.length === 0) return false;
  if (state.draft.confirmedCount == null) return true;
  return (
    isFirstPack(state) &&
    state.editingPackId === state.you.countSourcePackId &&
    state.editor.length !== state.draft.confirmedCount
  );
}

// 画面の基準は最初のパックの枚数。ホスト方式以外は、巡で確定した枚数を使う。
function referencePackCount(state: DraftFormState): number | null {
  return state.you.firstPackCount ?? state.draft.confirmedCount;
}

export function countMismatchText(count: number): string {
  return `最初のパックの枚数（${count}枚）と違います。`;
}

export function composerWarning(state: DraftFormState): string {
  if (state.editor.length === 0 || isFirstPack(state)) return "";
  const count = referencePackCount(state);
  if (count == null || state.editor.length === count) return "";
  return countMismatchText(count);
}

export function cardLabel(card: PhysicalCard): string {
  return card.nameJa ? `${card.nameJa}（${card.nameEn}）` : card.nameEn;
}

export function savedPackWarning(warnings: readonly string[], state: DraftFormState): string {
  if (!warnings.some((item) => item === "confirmed_count" || item === "first_pack")) return "";
  const count = referencePackCount(state);
  if (count == null) return "";
  return countMismatchText(count);
}
