import type { Meta } from "@storybook/vue3-vite";
import RoomScreen from "../app/components/RoomScreen.vue";
import {
  IDS,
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
  name: "パス待ち（受け取り待ち）",
  ...roomStory(joined(waitingPack), waitingPack),
};
export const EmptyHand = { name: "手元にパックがない", ...roomStory(joined(nothing), nothing) };
export const Round2 = { name: "2巡目のピック（時計回り）", ...roomStory(joined(round2), round2) };
export const Complete = {
  name: "ドラフト終了後のプール",
  ...roomStory(joined(done), done),
};
