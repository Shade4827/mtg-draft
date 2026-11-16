import type { Meta } from "@storybook/vue3-vite";
import RoomScreen from "../app/components/RoomScreen.vue";
import {
  IDS,
  catalog,
  deckListSample,
  deckListView,
  draftScene,
  editorCards,
  failedDeckLine,
  matchedDeckLine,
  packId,
  registerSelf,
  roundPools,
  savedPack,
  searchHits,
  searchMiss,
  secondPackId,
} from "./fixtures";
import { joined } from "./fixtures";
import { roomStory } from "./render-room";

const meta = {
  title: "ルーム/パック登録",
  component: RoomScreen,
} satisfies Meta<typeof RoomScreen>;

export default meta;

const empty = registerSelf(IDS.host);
const withHits = registerSelf(IDS.host, { query: "稲妻", results: searchHits });
const noHits = registerSelf(IDS.host, { query: "zzzzzz" });
const searching = registerSelf(IDS.host, { query: "稲妻", searching: true });
const searchError = registerSelf(IDS.host, { query: "稲妻", searchError: searchMiss });
const confirming = registerSelf(IDS.host, { editor: editorCards });
const confirmed = registerSelf(IDS.host, { editor: editorCards, confirmCount: true });

const waiting = draftScene({
  viewerId: IDS.host,
  round: 1,
  step: "register",
  mode: "self",
  confirmedCount: 3,
  registeredPackCount: 2,
  you: { canRegister: false, packs: [savedPack()] },
  flags: {
    [IDS.host]: { registered: true },
    [IDS.mina]: { registered: true },
  },
});

const warned = draftScene({
  viewerId: IDS.host,
  round: 1,
  step: "register",
  mode: "self",
  confirmedCount: 15,
  registeredPackCount: 1,
  you: {
    canRegister: true,
    packs: [savedPack(["confirmed_count"])],
  },
  flags: { [IDS.host]: { registered: true } },
  form: { editor: editorCards.slice(0, 2) },
});

const editing = draftScene({
  viewerId: IDS.host,
  round: 1,
  step: "register",
  mode: "self",
  confirmedCount: 3,
  registeredPackCount: 1,
  you: {
    canRegister: true,
    packs: [savedPack()],
    countSourcePackId: packId,
  },
  flags: { [IDS.host]: { registered: true } },
  form: { editor: editorCards.slice(0, 2), editingPackId: packId },
});

const hostRegister = draftScene({
  viewerId: IDS.host,
  round: 1,
  step: "register",
  mode: "host",
  confirmedCount: null,
  registeredPackCount: 1,
  you: { canRegister: true, packs: [savedPack()], firstPackCount: null },
  form: { query: "稲妻", results: searchHits },
});

const hostNoHits = draftScene({
  viewerId: IDS.host,
  round: 1,
  step: "register",
  mode: "host",
  confirmedCount: null,
  registeredPackCount: 0,
  you: { canRegister: true },
  form: { query: "zzzzzz" },
});

const hostConfirm = draftScene({
  viewerId: IDS.host,
  round: 1,
  step: "register",
  mode: "host",
  confirmedCount: null,
  registeredPackCount: 0,
  you: { canRegister: true },
  form: { editor: editorCards },
});

const hostWaiting = draftScene({
  viewerId: IDS.mina,
  round: 1,
  step: "register",
  mode: "host",
  confirmedCount: 15,
  registeredPackCount: 2,
  you: { canRegister: false },
});

const hostCountWarning = draftScene({
  viewerId: IDS.host,
  round: 1,
  step: "register",
  mode: "host",
  confirmedCount: 15,
  registeredPackCount: 1,
  you: {
    canRegister: true,
    packs: [savedPack(["confirmed_count", "first_pack"])],
    firstPackCount: 15,
    countSourcePackId: packId,
  },
  form: { editor: editorCards.slice(0, 2), editingPackId: secondPackId },
});

const round2 = draftScene({
  viewerId: IDS.host,
  round: 2,
  step: "register",
  mode: "self",
  confirmedCount: null,
  registeredPackCount: 0,
  you: { canRegister: true, pool: roundPools.first },
});

const round3 = draftScene({
  viewerId: IDS.mina,
  round: 3,
  step: "register",
  mode: "self",
  confirmedCount: null,
  registeredPackCount: 0,
  you: { canRegister: true, pool: roundPools.later },
});

export const SelfEmpty = {
  name: "1巡目・各自登録・検索前",
  ...roomStory(joined(empty), empty),
};
export const SelfHits = {
  name: "各自登録・検索結果あり",
  ...roomStory(joined(withHits), withHits),
};
export const SelfMiss = { name: "各自登録・検索結果なし", ...roomStory(joined(noHits), noHits) };
export const SelfSearching = {
  name: "各自登録・検索中",
  ...roomStory(joined(searching), searching),
};
export const SelfSearchError = {
  name: "各自登録・検索失敗",
  ...roomStory(joined(searchError), searchError),
};
export const SelfConfirm = {
  name: "各自登録・枚数確認待ち",
  ...roomStory(joined(confirming), confirming),
};
export const SelfConfirmed = {
  name: "各自登録・枚数を確認した",
  ...roomStory(joined(confirmed), confirmed),
};
export const SelfWaiting = {
  name: "各自登録・他席の登録待ち",
  ...roomStory(joined(waiting), waiting),
};
export const SelfWarning = { name: "各自登録・枚数が違う", ...roomStory(joined(warned), warned) };
export const SelfEditing = {
  name: "各自登録・パックを編集中",
  ...roomStory(joined(editing), editing),
};
export const HostHits = {
  name: "ホスト登録・検索結果あり",
  ...roomStory(joined(hostRegister), hostRegister),
};
export const HostMiss = {
  name: "ホスト登録・検索結果なし",
  ...roomStory(joined(hostNoHits), hostNoHits),
};
export const HostConfirm = {
  name: "ホスト登録・枚数確認待ち",
  ...roomStory(joined(hostConfirm), hostConfirm),
};
export const HostWaiting = {
  name: "ホスト登録・他席は登録待ち",
  ...roomStory(joined(hostWaiting), hostWaiting),
};
export const HostWarning = {
  name: "ホスト登録・最初のパックと枚数が違う",
  ...roomStory(joined(hostCountWarning), hostCountWarning),
};
export const Round2 = {
  name: "2巡目の登録開始（時計回り）",
  ...roomStory(joined(round2), round2),
};
export const Round3 = {
  name: "3巡目の登録開始（反時計回り）",
  ...roomStory(joined(round3), round3),
};

const textInput = registerSelf(IDS.host, { deckListText: deckListSample });
const textMatched = registerSelf(IDS.host, {
  deckListText: deckListSample,
  deckList: deckListView([
    matchedDeckLine(
      2,
      1,
      catalog.bolt,
      "同名が複数あります。セット CLU のカードを使います。ほか: 稲妻（Lightning Bolt） / LEA",
    ),
    matchedDeckLine(3, 2, catalog.counter),
    matchedDeckLine(4, 1, catalog.birds),
    matchedDeckLine(7, 1, catalog.sol),
  ]),
});
const textPartial = registerSelf(IDS.host, {
  deckListText: "1 Lightning Bolt (2XM) 117\n1 Not a Real Card\n*F*",
  deckList: deckListView([
    matchedDeckLine(1, 1, catalog.bolt),
    failedDeckLine(2, "1 Not a Real Card", "カードデータにありません"),
    failedDeckLine(3, "*F*", "この行は読み取れません"),
  ]),
});
const textViolation = draftScene({
  viewerId: IDS.host,
  round: 1,
  step: "register",
  mode: "self",
  confirmedCount: 15,
  registeredPackCount: 1,
  you: { canRegister: true, packs: [savedPack(["confirmed_count"])] },
  flags: { [IDS.host]: { registered: true } },
  form: {
    deckListText: "1 Lightning Bolt\n1 対抗呪文\n1 極楽鳥",
    deckList: deckListView(
      [
        matchedDeckLine(1, 1, catalog.bolt),
        matchedDeckLine(2, 1, catalog.counter),
        matchedDeckLine(3, 1, catalog.birds),
      ],
      { warning: "確認した 15 枚と違います。このまま登録できます。" },
    ),
  },
});

export const TextInput = {
  name: "テキスト登録・入力",
  ...roomStory(joined(textInput), textInput),
};
export const TextMatched = {
  name: "テキスト登録・すべて一致",
  ...roomStory(joined(textMatched), textMatched),
};
export const TextPartial = {
  name: "テキスト登録・一部を読み取れない",
  ...roomStory(joined(textPartial), textPartial),
};
export const TextViolation = {
  name: "テキスト登録・枚数が違う",
  ...roomStory(joined(textViolation), textViolation),
};
