/**
 * Value sets the API accepts. Each is a frozen object (for autocomplete and
 * runtime checks) plus a string-literal union type of the same name.
 *
 * Kept in step with spec/openapi.yaml by test/enums.test.ts.
 */

/** eBay sold-comps marketplaces (`?marketplace=`). */
export const Marketplace = Object.freeze({
  EBAY_UK: 'ebay_uk',
  EBAY_US: 'ebay_us',
  EBAY_AU: 'ebay_au',
  EBAY_CA: 'ebay_ca',
  EBAY_DE: 'ebay_de',
  EBAY_FR: 'ebay_fr',
  EBAY_IT: 'ebay_it',
  EBAY_ES: 'ebay_es',
} as const);
export type Marketplace = (typeof Marketplace)[keyof typeof Marketplace];

/** Response currency (`?currency=`). An unknown value falls back to `eur` server-side. */
export const Currency = Object.freeze({ EUR: 'eur', USD: 'usd' } as const);
export type Currency = (typeof Currency)[keyof typeof Currency];

/** Raw-card condition on the eBay sold-comps routes (`?condition=`). */
export const Condition = Object.freeze({
  NEAR_MINT: 'nm',
  LIGHTLY_PLAYED: 'lp',
  MODERATELY_PLAYED: 'mp',
  HEAVILY_PLAYED: 'hp',
  DAMAGED: 'dmg',
} as const);
export type Condition = (typeof Condition)[keyof typeof Condition];

/** Cardmarket's own grade scale, best first (the `/cardmarket` routes). */
export const CardmarketGrade = Object.freeze({
  MINT: 'MT',
  NEAR_MINT: 'NM',
  EXCELLENT: 'EX',
  GOOD: 'GD',
  LIGHT_PLAYED: 'LP',
  PLAYED: 'PL',
  POOR: 'PO',
} as const);
export type CardmarketGrade = (typeof CardmarketGrade)[keyof typeof CardmarketGrade];

/** Sealed product type (`GET /v1/sealed?type=`), worked out from the product name. */
export const SealedType = Object.freeze({
  CASE: 'case',
  ELITE_TRAINER_BOX: 'elite_trainer_box',
  BOOSTER_BOX: 'booster_box',
  BOOSTER_BUNDLE: 'booster_bundle',
  BLISTER: 'blister',
  ACCESSORY: 'accessory',
  TIN: 'tin',
  BOOSTER_PACK: 'booster_pack',
  DECK: 'deck',
  COLLECTION: 'collection',
  OTHER: 'other',
} as const);
export type SealedType = (typeof SealedType)[keyof typeof SealedType];

/** Graders whose slabs are priced. A grade code is `<GRADER>_<number>`, e.g. `PSA_10`, `BGS_9.5`. */
export const Grader = Object.freeze({
  PSA: 'PSA',
  BGS: 'BGS',
  CGC: 'CGC',
  SGC: 'SGC',
  ACE: 'ACE',
  TAG: 'TAG',
  ARS: 'ARS',
  KSA: 'KSA',
  MNT: 'MNT',
} as const);
export type Grader = (typeof Grader)[keyof typeof Grader];

/**
 * A grade code: `RAW`, or `<GRADER>_<number>` (`PSA_10`, `BGS_9.5`, `CGC_9`).
 * Open-ended on purpose: the API validates it, and new graders appear.
 */
export type Grade = 'RAW' | `${Grader}_${number}` | (string & {});

/** Build a grade code: `grade('PSA', 10)` → `'PSA_10'`. */
export function grade(grader: Grader | (string & {}), value: number | string): Grade {
  return `${grader.toUpperCase()}_${value}`;
}

/** Game ids, as `GET /v1/catalog/games` returns them. */
export const Game = Object.freeze({
  POKEMON: 'pokemon',
  POKEMON_JP: 'pokemon-jp',
  POKEMON_ZH: 'pokemon-zh',
  ONE_PIECE: 'onepiece',
  MTG: 'mtg',
  YUGIOH: 'yugioh',
  LORCANA: 'lorcana',
  RIFTBOUND: 'riftbound',
  DRAGONBALL_FUSION_WORLD: 'dragonball-fw',
  DRAGONBALL_MASTERS: 'dragonball-masters',
  DIGIMON: 'digimon',
  GUNDAM: 'gundam',
  CYBERPUNK: 'cyberpunk',
  STAR_WARS_UNLIMITED: 'starwars-unlimited',
  NARUTO: 'naruto',
  WEISS_SCHWARZ: 'weiss-schwarz',
  UNION_ARENA: 'union-arena',
  SORCERY: 'sorcery',
  FLESH_AND_BLOOD: 'flesh-and-blood',
} as const);
/** A known game id; any other string is accepted too, for games added later. */
export type Game = (typeof Game)[keyof typeof Game] | (string & {});

/** Language of eBay sold comps (`/sold`, `?language=`). */
export const SoldLanguage = Object.freeze({
  EN: 'EN', JA: 'JA', DE: 'DE', FR: 'FR', IT: 'IT', ES: 'ES', ZH: 'ZH',
} as const);
export type SoldLanguage = (typeof SoldLanguage)[keyof typeof SoldLanguage];

/** Card-name search language (`/v1/cards/search`, `?lang=`). */
export const SearchLanguage = Object.freeze({
  EN: 'en', DE: 'de', FR: 'fr', IT: 'it', ES: 'es', JA: 'ja', ZH: 'zh',
} as const);
export type SearchLanguage = (typeof SearchLanguage)[keyof typeof SearchLanguage];

/** Cardmarket language (`/cardmarket` routes, `?language=`). */
export const CardmarketLanguage = Object.freeze({ EN: 'en', JA: 'ja', DE: 'de', ES: 'es', IT: 'it', FR: 'fr' } as const);
export type CardmarketLanguage = (typeof CardmarketLanguage)[keyof typeof CardmarketLanguage];

/** Finish on the eBay routes (`?finish=`). */
export const Finish = Object.freeze({
  STANDARD: 'standard',
  REVERSE_HOLO: 'reverse_holo',
  FIRST_EDITION: 'first_edition',
} as const);
export type Finish = (typeof Finish)[keyof typeof Finish];

/** History / sales period. */
export const Period = Object.freeze({
  D7: '7d', D30: '30d', D90: '90d', M6: '6m', Y1: '1y', ALL: 'all',
} as const);
export type Period = (typeof Period)[keyof typeof Period];

/** Market movers window. */
export const MoverWindow = Object.freeze({ H24: '24h', D7: '7d', D30: '30d' } as const);
export type MoverWindow = (typeof MoverWindow)[keyof typeof MoverWindow];

/** Market movers direction. */
export const MoverDirection = Object.freeze({ GAINERS: 'gainers', LOSERS: 'losers', BOTH: 'both' } as const);
export type MoverDirection = (typeof MoverDirection)[keyof typeof MoverDirection];
