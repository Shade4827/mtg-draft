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

export function directionText(draft: DraftPublicView): string {
  if (draft.direction === "ccw") return `${draft.round}巡目 · 左へ渡します`;
  return `${draft.round}巡目 · 右へ渡します`;
}

export function registerModeText(mode: DraftPublicView["mode"]): string {
  if (mode === "host") return "ホストが4人分を登録します。";
  return "各自が自分のパックを登録します。";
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

export function composerWarning(state: DraftFormState): string {
  if (state.draft.confirmedCount == null || state.editor.length === 0) return "";
  if (isFirstPack(state) && state.draft.confirmedCount == null) return "";
  const parts: string[] = [];
  if (!isFirstPack(state) && state.editor.length !== state.draft.confirmedCount) {
    parts.push(`確認した ${state.draft.confirmedCount} 枚と違います。このまま登録できます。`);
  }
  if (
    state.you.firstPackCount != null &&
    !isFirstPack(state) &&
    state.editor.length !== state.you.firstPackCount
  ) {
    parts.push(`最初のパックは ${state.you.firstPackCount} 枚です。`);
  }
  return parts.join("");
}

export function cardLabel(card: PhysicalCard): string {
  return card.nameJa ? `${card.nameJa}（${card.nameEn}）` : card.nameEn;
}

export function warningText(code: string): string {
  if (code === "confirmed_count") return "枚数が違います";
  if (code === "first_pack") return "最初のパックと違います";
  return code;
}
