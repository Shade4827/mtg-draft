import type { Meta } from "@storybook/vue3-vite";
import RoomScreen from "../app/components/RoomScreen.vue";
import {
  IDS,
  boltDetailError,
  boltDetailLoading,
  boltDetailMissing,
  boltDetailReady,
  delverDetailReady,
  doubleFaceHand,
  downloadPool,
  downloadPoolArt,
  draftScene,
  hand,
  joined,
  roundPools,
  selectedCardId,
} from "./fixtures";
import { roomStory } from "./render-room";

const meta = {
  title: "ルーム/ピック",
  component: RoomScreen,
} satisfies Meta<typeof RoomScreen>;

export default meta;

const cards = hand();

const yourTurn = draftScene({
  viewerId: IDS.host,
  round: 1,
  step: "pick",
  mode: "self",
  confirmedCount: 15,
  registeredPackCount: 0,
  you: { hand: cards, queueCount: 1 },
  flags: { [IDS.host]: { picking: true } },
});

const selected = draftScene({
  viewerId: IDS.host,
  round: 1,
  step: "pick",
  mode: "self",
  confirmedCount: 15,
  registeredPackCount: 0,
  you: { hand: cards, selectedCardId, queueCount: 1 },
  flags: { [IDS.host]: { picking: true } },
});

const waitingPack = draftScene({
  viewerId: IDS.mina,
  round: 1,
  step: "pick",
  mode: "self",
  confirmedCount: 15,
  registeredPackCount: 0,
  you: { queueCount: 2 },
  flags: {
    [IDS.host]: { picking: true },
    [IDS.mina]: { waiting: true },
  },
});

const nothing = draftScene({
  viewerId: IDS.yuu,
  round: 1,
  step: "pick",
  mode: "self",
  confirmedCount: 15,
  registeredPackCount: 0,
  you: { queueCount: 0 },
  flags: { [IDS.yuu]: { waiting: true } },
});

const round2 = draftScene({
  viewerId: IDS.host,
  round: 2,
  step: "pick",
  mode: "host",
  confirmedCount: 14,
  registeredPackCount: 0,
  you: { hand: cards, queueCount: 0, pool: roundPools.first },
  flags: { [IDS.host]: { picking: true } },
});

const done = draftScene({
  viewerId: IDS.host,
  round: 3,
  step: "complete",
  mode: "self",
  confirmedCount: 15,
  registeredPackCount: 0,
  you: { pool: downloadPool },
  form: { poolArt: downloadPoolArt },
});

export const YourTurn = { name: "自分の番", ...roomStory(joined(yourTurn), yourTurn) };
export const Selected = { name: "カード選択中", ...roomStory(joined(selected), selected) };
export const Waiting = {
  name: "パック待ち",
  ...roomStory(joined(waitingPack), waitingPack),
};
export const EmptyHand = { name: "手元にパックがない", ...roomStory(joined(nothing), nothing) };
export const Round2 = { name: "2巡目のピック（時計回り）", ...roomStory(joined(round2), round2) };
export const Complete = {
  name: "ドラフト終了後のプール",
  ...roomStory(joined(done), done),
};

const detailBase = {
  viewerId: IDS.host,
  round: 1,
  step: "pick" as const,
  mode: "self" as const,
  confirmedCount: 15,
  registeredPackCount: 0,
  flags: { [IDS.host]: { picking: true as const } },
};

const singleDetail = draftScene({
  ...detailBase,
  you: { hand: cards, queueCount: 1 },
  form: { cardDetail: boltDetailReady },
});

const doubleDetail = draftScene({
  ...detailBase,
  you: { hand: doubleFaceHand(), queueCount: 1 },
  form: { cardDetail: delverDetailReady },
});

const loadingDetail = draftScene({
  ...detailBase,
  you: { hand: cards, queueCount: 1 },
  form: { cardDetail: boltDetailLoading },
});

const failedDetail = draftScene({
  ...detailBase,
  you: { hand: cards, queueCount: 1 },
  form: { cardDetail: boltDetailError },
});

const missingDetail = draftScene({
  ...detailBase,
  you: { hand: cards, queueCount: 1 },
  form: { cardDetail: boltDetailMissing },
});

export const DetailSingle = {
  name: "カード詳細（片面）",
  ...roomStory(joined(singleDetail), singleDetail),
};
export const DetailDouble = {
  name: "カード詳細（両面）",
  ...roomStory(joined(doubleDetail), doubleDetail),
};
export const DetailLoading = {
  name: "カード詳細（読み込み中）",
  ...roomStory(joined(loadingDetail), loadingDetail),
};
export const DetailError = {
  name: "カード詳細（取得失敗）",
  ...roomStory(joined(failedDetail), failedDetail),
};
export const DetailMissing = {
  name: "カード詳細（データなし）",
  ...roomStory(joined(missingDetail), missingDetail),
};
