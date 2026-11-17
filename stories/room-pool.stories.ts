import type { Meta } from "@storybook/vue3-vite";
import RoomScreen from "../app/components/RoomScreen.vue";
import { IDS, downloadPool, downloadPoolArt, draftScene, joined, poolArtError } from "./fixtures";
import { roomStory } from "./render-room";

const meta = {
  title: "ルーム/終了後のプール",
  component: RoomScreen,
} satisfies Meta<typeof RoomScreen>;

export default meta;

function finished(form?: Parameters<typeof draftScene>[0]["form"], pool = downloadPool) {
  return draftScene({
    viewerId: IDS.host,
    round: 3,
    step: "complete",
    mode: "self",
    confirmedCount: 15,
    registeredPackCount: 0,
    you: { pool },
    form,
  });
}

const ready = finished({ poolArt: downloadPoolArt });
const english = finished({ poolArt: downloadPoolArt, poolLanguage: "en" });
const fallback = finished(
  { poolArt: downloadPoolArt },
  downloadPool.filter((card) => card.nameEn === "Lightning Bolt" || card.nameJa === null),
);
const missingArt = finished({ poolArtError });
const loadingArt = finished({ poolArtBusy: true });

export const Japanese = { name: "日本語で保存", ...roomStory(joined(ready), ready) };
export const English = { name: "英語で保存", ...roomStory(joined(english), english) };
export const EnglishFallback = {
  name: "日本語名が無いカード",
  ...roomStory(joined(fallback), fallback),
};
export const ArtUnavailable = {
  name: "画像を読み込めない",
  ...roomStory(joined(missingArt), missingArt),
};
export const ArtLoading = {
  name: "画像を読み込み中",
  ...roomStory(joined(loadingArt), loadingArt),
};
