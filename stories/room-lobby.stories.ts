import type { Meta } from "@storybook/vue3-vite";
import RoomScreen from "../app/components/RoomScreen.vue";
import { IDS, joined, lobby, seatsOnly } from "./fixtures";
import { roomStory } from "./render-room";

const meta = {
  title: "ルーム/ロビー",
  component: RoomScreen,
} satisfies Meta<typeof RoomScreen>;

export default meta;

const hostShort = lobby(2, IDS.host);
const guestShort = lobby(2, IDS.mina);
const hostFull = lobby(4, IDS.host);
const guestFull = lobby(4, IDS.mina);
const missingDraft = seatsOnly(IDS.host);

export const HostShort = {
  name: "参加後・人数不足・ホスト",
  ...roomStory(joined(hostShort), hostShort),
};
export const GuestShort = {
  name: "参加後・人数不足・ホスト以外",
  ...roomStory(joined(guestShort), guestShort),
};
export const HostFull = {
  name: "4人そろい・ホスト（開始方法の選択）",
  ...roomStory(joined(hostFull), hostFull),
};
export const GuestFull = {
  name: "4人そろい・ホスト以外",
  ...roomStory(joined(guestFull), guestFull),
};
export const Copied = {
  name: "共有 URL をコピーした",
  ...roomStory(joined(hostFull), hostFull, true),
};
export const MissingDraft = {
  name: "席順だけ決まっている",
  ...roomStory(joined(missingDraft), missingDraft),
};
