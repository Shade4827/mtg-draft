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
  name: "2人 / 8人・主催者（開始できない）",
  ...roomStory(joined(hostShort), hostShort),
};
export const GuestShort = {
  name: "2人 / 8人・参加者",
  ...roomStory(joined(guestShort), guestShort),
};
export const HostFull = {
  name: "4人 / 8人・主催者（開始方法の選択）",
  ...roomStory(joined(hostFull), hostFull),
};
export const GuestFull = {
  name: "4人 / 8人・参加者",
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
