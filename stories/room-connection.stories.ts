import type { Meta } from "@storybook/vue3-vite";
import RoomScreen from "../app/components/RoomScreen.vue";
import { KICKED_CLOSE_CODE, LEFT_CLOSE_CODE, ROOM_EXPIRED_CLOSE_CODE } from "../shared/draft-room";
import {
  IDS,
  afterClose,
  afterServer,
  blankConnection,
  draftScene,
  hand,
  joined,
  lobby,
} from "./fixtures";
import { roomStory } from "./render-room";

const meta = {
  title: "ルーム/接続とエラー",
  component: RoomScreen,
} satisfies Meta<typeof RoomScreen>;

export default meta;

const fresh = blankConnection();
const table = draftScene({
  viewerId: IDS.host,
  round: 1,
  step: "pick",
  mode: "self",
  confirmedCount: 15,
  registeredPackCount: 0,
  you: { hand: hand(), queueCount: 1 },
  flags: { [IDS.host]: { picking: true } },
});
const playing = joined(table);
const full = joined(lobby(4, IDS.host));

const reconnecting = afterClose(playing, 1006);
const disconnected: typeof playing = {
  ...reconnecting,
  actionError: "部屋との接続が切れています。自動でつなぎ直します。",
};
const sendFailed: typeof playing = {
  ...playing,
  actionError: "部屋との接続が切れています。自動でつなぎ直します。",
};

const nobody = { participantId: IDS.host, board: null };
const guest = { participantId: IDS.mina, board: null };

export const Connecting = { name: "接続中", ...roomStory(fresh, nobody) };
export const Reconnecting = { name: "再接続中", ...roomStory(reconnecting, table) };
export const Disconnected = { name: "切断中", ...roomStory(disconnected, table) };
export const SendFailed = { name: "切断中に操作できない", ...roomStory(sendFailed, table) };
export const Invalid = {
  name: "無効な URL",
  ...roomStory({ ...fresh, presence: "invalid" }, nobody),
};
export const NeedName = {
  name: "参加前",
  ...roomStory(afterServer(fresh, "need_name", IDS.mina), guest),
};
export const RoomGone = {
  name: "期限切れで卓が消えた",
  ...roomStory(afterServer(playing, "room_gone", IDS.host), table),
};
export const ExpiredClose = {
  name: "期限切れの切断",
  ...roomStory(afterClose(playing, ROOM_EXPIRED_CLOSE_CODE), table),
};
export const RoomStarted = {
  name: "開始後は参加できない",
  ...roomStory(afterServer(fresh, "room_started", IDS.mina), guest),
};
export const RoomFull = {
  name: "満員",
  ...roomStory(afterServer(fresh, "room_full", IDS.mina), guest),
};
export const Kicked = {
  name: "追い出された",
  ...roomStory(afterClose(playing, KICKED_CLOSE_CODE), table),
};
export const Left = {
  name: "自ら退室した",
  ...roomStory({ ...afterClose(playing, LEFT_CLOSE_CODE), nameInput: "アカリ" }, table),
};
export const LeaveLobby = {
  name: "退室の確認（開始前）",
  ...roomStory(full, lobby(4, IDS.host), false, true),
};
export const LeaveDraft = {
  name: "退室の確認（開始後）",
  ...roomStory(playing, table, false, true),
};
export const InvalidCard = {
  name: "invalid_card（このカードは登録できません。）",
  ...roomStory(afterServer(playing, "invalid_card", IDS.host), table),
};
export const NeedCountConfirm = {
  name: "need_count_confirm（枚数が違うときは、確認にチェックを入れてから登録してください。）",
  ...roomStory(afterServer(full, "need_count_confirm", IDS.host), lobby(4, IDS.host)),
};
export const NeedSelection = {
  name: "need_selection（カードを1枚選んでから、確定してください。）",
  ...roomStory(afterServer(playing, "need_selection", IDS.host), table),
};
export const TooManyPacks = {
  name: "too_many_packs（この巡に登録できるパックは4つまでです。）",
  ...roomStory(afterServer(playing, "too_many_packs", IDS.host), table),
};
export const NotHost = {
  name: "not_host（この操作は主催者だけができます。）",
  ...roomStory(afterServer(full, "not_host", IDS.host), lobby(4, IDS.host)),
};
export const NotInRoom = {
  name: "not_in_room（あなたはこの部屋の参加者ではありません。）",
  ...roomStory(afterServer(full, "not_in_room", IDS.host), lobby(4, IDS.host)),
};
export const CannotKickHost = {
  name: "cannot_kick_host（主催者は追い出せません。）",
  ...roomStory(afterServer(full, "cannot_kick_host", IDS.host), lobby(4, IDS.host)),
};
export const NotEnoughPlayers = {
  name: "not_enough_players（4人そろうまで、あなたは始められません。）",
  ...roomStory(
    afterServer(joined(lobby(2, IDS.host)), "not_enough_players", IDS.host),
    lobby(2, IDS.host),
  ),
};
export const AlreadyStarted = {
  name: "already_started（この部屋のドラフトは、すでに始まっています。）",
  ...roomStory(afterServer(playing, "already_started", IDS.host), table),
};
export const WrongStep = {
  name: "wrong_step（いまの進行では、この操作はできません。）",
  ...roomStory(afterServer(playing, "wrong_step", IDS.host), table),
};
export const InvalidParticipant = {
  name: "invalid_participant（参加者を確認できません。ページを読み込み直してください。）",
  ...roomStory(afterServer(playing, "invalid_participant", IDS.host), table),
};
export const InvalidName = {
  name: "invalid_name（表示名は1文字から40文字にしてください。）",
  ...roomStory(afterServer(fresh, "invalid_name", IDS.mina), guest),
};
export const InvalidMessage = {
  name: "invalid_message（その操作はできませんでした。）",
  ...roomStory(afterServer(playing, "invalid_message", IDS.host), table),
};
export const RoomExists = {
  name: "room_exists（その操作はできませんでした。）",
  ...roomStory(afterServer(playing, "room_exists", IDS.host), table),
};
