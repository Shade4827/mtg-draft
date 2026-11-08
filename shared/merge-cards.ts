import type { CardSummary } from "./cards";
import { buildNameIndex, buildSearchText } from "./search-text";

/**
 * 物理ブースターのピック対象だけを残す。
 *
 * 入れる layout: 通常のカード、分割、反転、変身、両面、融合、レベル、クラス、
 * 事件、冒険、変異、試作、バトル、事件ファイル、両面独立、増強、宿主。
 * 外す layout: トークン、両面トークン、アートカード、紋章、次元、策略、ヴァンガード。
 * 新しいレイアウトは、意図して足すまで入らない。
 *
 * さらに次を外す。
 * - digital が true（Alchemy など、ビデオゲームにしかないカード）
 * - games に paper が無い印刷
 * - oracle_id が無いカード（トークンやアートカードに多い）
 * - reversible_card はカード全体の oracle_id が無いので、表面の oracle_id を使う
 */
export const INCLUDED_LAYOUTS: ReadonlySet<string> = new Set([
  "normal",
  "split",
  "flip",
  "transform",
  "modal_dfc",
  "meld",
  "leveler",
  "class",
  "saga",
  "adventure",
  "mutate",
  "prototype",
  "battle",
  "case",
  "reversible_card",
  "augment",
  "host",
]);

export const CARD_CONTENT_VERSION = "1";

export interface CardFaceInput {
  name?: string;
  printed_name?: string;
  mana_cost?: string;
  type_line?: string;
  oracle_id?: string;
  image_uris?: {
    small?: string;
    normal?: string;
  };
}

export interface ScryfallPrinting {
  id?: string;
  oracle_id?: string;
  name?: string;
  printed_name?: string;
  lang?: string;
  released_at?: string;
  layout?: string;
  mana_cost?: string;
  type_line?: string;
  colors?: string[];
  rarity?: string;
  set?: string;
  set_name?: string;
  digital?: boolean;
  games?: string[];
  image_uris?: {
    small?: string;
    normal?: string;
  };
  card_faces?: CardFaceInput[];
}

export interface CardRecord extends CardSummary {
  nameSearch: string;
  nameIndex: string;
}

export type SkipReason = "layout" | "digital" | "not_paper" | "no_oracle" | "incomplete";

interface SlimPrinting {
  id: string;
  releasedAt: string;
  lang: string;
  name: string;
  printedName: string | null;
  faceNames: string[];
  facePrintedNames: string[];
  manaCost: string | null;
  typeLine: string;
  colors: string[];
  rarity: string;
  setCode: string;
  setName: string;
  imageSmall: string | null;
  imageNormal: string | null;
  imageSmallBack: string | null;
  imageNormalBack: string | null;
}

interface Bucket {
  oracleId: string;
  main: SlimPrinting | null;
  ja: SlimPrinting | null;
}

export interface CardMerger {
  add(printing: ScryfallPrinting): SkipReason | null;
  finish(): CardRecord[];
  readonly kept: number;
  readonly skipped: Record<SkipReason, number>;
}

export function createCardMerger(): CardMerger {
  const buckets = new Map<string, Bucket>();
  const skipped: Record<SkipReason, number> = {
    layout: 0,
    digital: 0,
    not_paper: 0,
    no_oracle: 0,
    incomplete: 0,
  };
  let kept = 0;

  return {
    get kept() {
      return kept;
    },
    get skipped() {
      return skipped;
    },
    add(printing) {
      const reason = skipReason(printing);
      if (reason) {
        skipped[reason] += 1;
        return reason;
      }
      const slim = toSlim(printing);
      const oracleId = resolveOracleId(printing);
      if (!slim || !oracleId) {
        skipped.incomplete += 1;
        return "incomplete";
      }
      kept += 1;
      const bucket = buckets.get(oracleId) ?? { oracleId, main: null, ja: null };
      if (isBetterMain(slim, bucket.main)) bucket.main = slim;
      if (slim.lang === "ja" && slim.printedName && isBetterJapanese(slim, bucket.ja)) {
        bucket.ja = slim;
      }
      buckets.set(oracleId, bucket);
      return null;
    },
    finish() {
      const records: CardRecord[] = [];
      for (const bucket of buckets.values()) {
        const record = toRecord(bucket);
        if (record) records.push(record);
      }
      records.sort((a, b) => a.oracleId.localeCompare(b.oracleId));
      return records;
    },
  };
}

export function mergeCards(printings: ScryfallPrinting[]): CardRecord[] {
  const merger = createCardMerger();
  for (const printing of printings) merger.add(printing);
  return merger.finish();
}

function skipReason(printing: ScryfallPrinting): SkipReason | null {
  if (!printing.layout || !INCLUDED_LAYOUTS.has(printing.layout)) return "layout";
  if (printing.digital === true) return "digital";
  if (!printing.games?.includes("paper")) return "not_paper";
  if (!resolveOracleId(printing)) return "no_oracle";
  return null;
}

function resolveOracleId(printing: ScryfallPrinting): string | null {
  if (typeof printing.oracle_id === "string" && printing.oracle_id) return printing.oracle_id;
  if (printing.layout === "reversible_card") {
    const faceId = printing.card_faces?.[0]?.oracle_id;
    if (typeof faceId === "string" && faceId) return faceId;
  }
  return null;
}

function toSlim(printing: ScryfallPrinting): SlimPrinting | null {
  const name = clean(printing.name);
  const releasedAt = clean(printing.released_at);
  const setCode = clean(printing.set);
  const setName = clean(printing.set_name);
  const id = clean(printing.id);
  if (!name || !releasedAt || !setCode || !setName || !id) return null;

  const faces = printing.card_faces ?? [];
  const images = imageUris(printing);
  const typeFromFaces = faces
    .map((face) => clean(face.type_line))
    .filter((line): line is string => Boolean(line))
    .join(" // ");

  return {
    id,
    releasedAt,
    lang: printing.lang ?? "",
    name,
    printedName: printedName(printing),
    faceNames: faces
      .map((face) => clean(face.name))
      .filter((face): face is string => Boolean(face)),
    facePrintedNames: faces
      .map((face) => clean(face.printed_name))
      .filter((face): face is string => Boolean(face)),
    manaCost: clean(printing.mana_cost) ?? clean(faces[0]?.mana_cost),
    typeLine: clean(printing.type_line) ?? typeFromFaces,
    colors: (printing.colors ?? []).filter((color): color is string => typeof color === "string"),
    rarity: clean(printing.rarity) ?? "special",
    setCode,
    setName,
    imageSmall: images.small,
    imageNormal: images.normal,
    imageSmallBack: images.smallBack,
    imageNormalBack: images.normalBack,
  };
}

function printedName(printing: ScryfallPrinting): string | null {
  const top = clean(printing.printed_name);
  if (top) return top;
  const faces = (printing.card_faces ?? [])
    .map((face) => clean(face.printed_name))
    .filter((name): name is string => Boolean(name));
  return faces.length > 0 ? faces.join(" // ") : null;
}

function imageUris(printing: ScryfallPrinting): {
  small: string | null;
  normal: string | null;
  smallBack: string | null;
  normalBack: string | null;
} {
  const top = printing.image_uris;
  if (top) {
    return {
      small: clean(top.small),
      normal: clean(top.normal),
      smallBack: null,
      normalBack: null,
    };
  }
  const front = printing.card_faces?.[0]?.image_uris;
  const back = printing.card_faces?.[1]?.image_uris;
  return {
    small: clean(front?.small),
    normal: clean(front?.normal),
    smallBack: clean(back?.small),
    normalBack: clean(back?.normal),
  };
}

function isBetterMain(candidate: SlimPrinting, current: SlimPrinting | null): boolean {
  if (!current) return true;
  if (candidate.releasedAt !== current.releasedAt) return candidate.releasedAt > current.releasedAt;
  const candidateEn = candidate.lang === "en";
  const currentEn = current.lang === "en";
  if (candidateEn !== currentEn) return candidateEn;
  const candidateImage = Boolean(candidate.imageSmall || candidate.imageNormal);
  const currentImage = Boolean(current.imageSmall || current.imageNormal);
  if (candidateImage !== currentImage) return candidateImage;
  return candidate.id > current.id;
}

function isBetterJapanese(candidate: SlimPrinting, current: SlimPrinting | null): boolean {
  if (!current) return true;
  if (candidate.releasedAt !== current.releasedAt) return candidate.releasedAt > current.releasedAt;
  return candidate.id > current.id;
}

function toRecord(bucket: Bucket): CardRecord | null {
  const main = bucket.main;
  if (!main) return null;
  const nameJa = bucket.ja?.printedName ?? null;
  const parts: Array<string | null | undefined> = [main.name, ...main.faceNames];
  if (bucket.ja) {
    parts.push(bucket.ja.printedName, ...bucket.ja.facePrintedNames);
  }
  const nameSearch = buildSearchText(parts);
  return {
    oracleId: bucket.oracleId,
    nameEn: main.name,
    nameJa,
    typeLine: main.typeLine,
    manaCost: main.manaCost,
    colors: main.colors,
    rarity: main.rarity,
    setCode: main.setCode,
    setName: main.setName,
    releasedAt: main.releasedAt,
    imageSmall: main.imageSmall,
    imageNormal: main.imageNormal,
    imageSmallBack: main.imageSmallBack,
    imageNormalBack: main.imageNormalBack,
    nameSearch,
    nameIndex: buildNameIndex(nameSearch),
  };
}

function clean(value: string | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}
