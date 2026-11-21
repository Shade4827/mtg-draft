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

export const cardSearchError = "カードを検索できません。時間をおいて再度試してください。";
export const deckListLookupError = "カード名を照合できません。時間をおいて再度試してください。";
export const poolArtLoadError = "カード画像を読み込めません。テキストでの保存はできます。";

export function roundLabel(draft: DraftPublicView): string {
  return `${draft.round}巡目`;
}

export function registerModeText(mode: DraftPublicView["mode"], isHost: boolean): string {
  if (mode === "host") {
    return isHost
      ? "あなたが、この巡の4人分のパックを登録します。"
      : "主催者が、この巡の4人分のパックを登録します。";
  }
  return "あなたが、この巡の自分のパックを登録します。";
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
    parts.push(
      `確認した ${state.draft.confirmedCount} 枚と違います。気づいたうえで、このまま登録できます。`,
    );
  }
  if (
    state.you.firstPackCount != null &&
    !isFirstPack(state) &&
    state.editor.length !== state.you.firstPackCount
  ) {
    parts.push(`最初に登録したパックは ${state.you.firstPackCount} 枚です。`);
  }
  return parts.join("");
}

export function cardLabel(card: PhysicalCard): string {
  return card.nameJa ? `${card.nameJa}（${card.nameEn}）` : card.nameEn;
}

export function warningText(code: string): string {
  if (code === "confirmed_count") return "確認した枚数と違います";
  if (code === "first_pack") return "最初のパックと枚数が違います";
  return code;
}
