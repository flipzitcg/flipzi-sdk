import { FlipziError } from './errors.js';
import { Transport, encodeSegment, type ClientOptions, type RequestOptions, type ResponseMeta } from './http.js';
import type * as T from './types.js';

type Item<R> = R extends { data?: Array<infer I> } ? I : never;
type Paged = { page?: number; page_size?: number; total?: number };
type SaleItem = NonNullable<NonNullable<T.SalesResponse['data']>['sales']>[number];
type AuctionSaleItem = NonNullable<NonNullable<T.AuctionSalesResponse['data']>['sales']>[number];
const listData = <R>(r: R) => ((r as { data?: unknown[] }).data ?? []) as Item<R>[];

/** Options for the `iter*` helpers. */
export interface IterOptions extends RequestOptions {
  /** Stop after this many items. */
  maxItems?: number;
}

/** Options for the bulk helpers. */
export interface BulkOptions extends RequestOptions {
  /**
   * Ids per request. Default: your plan's bulk cap, learned from the API on the
   * first call (an over-cap request is refused before it is billed, and the
   * refusal names the cap).
   */
  chunkSize?: number;
}

const seg = (v: string) => encodeSegment(String(v));

/**
 * Flipzi Data API client.
 *
 * ```ts
 * import { Flipzi } from 'flipzi';
 * const flipzi = new Flipzi({ apiKey: process.env.FLIPZI_API_KEY });
 * const { data } = await flipzi.price('0908653a-ce24-4d7e-811e-78c2935bd822');
 * ```
 */
export class Flipzi {
  private readonly http: Transport;
  private readonly bulkCaps: { prices?: number; analytics?: number } = {};

  constructor(options: ClientOptions = {}) {
    this.http = new Transport(options);
  }

  /** The API origin in use. */
  get baseUrl(): string {
    return this.http.baseUrl;
  }

  /**
   * Quota and request headers of the most recent response (`quotaRemaining`,
   * `rateLimitRemaining`, `requestId`, ...). With concurrent calls, use the
   * `onResponse` option instead.
   */
  get lastResponse(): ResponseMeta | undefined {
    return this.http.lastMeta;
  }

  /** Low-level escape hatch: any Data API route, JSON in and out. */
  request<R = unknown>(
    method: 'GET' | 'POST',
    path: string,
    query?: Record<string, string | number | boolean | null | undefined>,
    body?: unknown,
    opts?: RequestOptions,
  ): Promise<R> {
    return this.http.request<R>(method, path, query, body, opts);
  }

  private get<R>(path: string, params: object | undefined, opts?: RequestOptions): Promise<R> {
    return this.http.request<R>('GET', path, (params ?? {}) as Record<string, string>, undefined, opts);
  }

  // ---- Meta ------------------------------------------------------------------

  /** `GET /v1/meta/health`. No key needed, never billed. */
  health(opts?: RequestOptions): Promise<T.HealthResponse> {
    return this.get('/v1/meta/health', undefined, opts);
  }

  /** `GET /v1/meta/usage`: this month's units used and remaining. Costs nothing, answers even when over quota. */
  usage(opts?: RequestOptions): Promise<T.UsageResponse> {
    return this.get('/v1/meta/usage', undefined, opts);
  }

  // ---- Catalog -----------------------------------------------------------------

  /** `GET /v1/catalog/games`. */
  games(opts?: RequestOptions): Promise<T.GamesResponse> {
    return this.get('/v1/catalog/games', undefined, opts);
  }

  /** `GET /v1/catalog/sets`: one page of a game's sets. */
  sets(params: T.SetsParams, opts?: RequestOptions): Promise<T.SetsResponse> {
    return this.get('/v1/catalog/sets', params, opts);
  }

  /** Every set of a game, page by page. */
  iterSets(params: T.SetsParams, opts?: IterOptions): AsyncGenerator<Item<T.SetsResponse>> {
    return this.paginate((page) => this.sets({ ...params, page }, opts), listData, params.page, opts);
  }

  /** `GET /v1/catalog/sets/{set_id}/cards`: one page of a set's cards. */
  setCards(setId: string, params?: T.SetCardsParams, opts?: RequestOptions): Promise<T.SetCardsResponse> {
    return this.get(`/v1/catalog/sets/${seg(setId)}/cards`, params, opts);
  }

  /** Every card of a set, page by page. */
  iterSetCards(setId: string, params: T.SetCardsParams = {}, opts?: IterOptions): AsyncGenerator<Item<T.SetCardsResponse>> {
    return this.paginate((page) => this.setCards(setId, { ...params, page }, opts), listData, params.page, opts);
  }

  /** `GET /v1/catalog/sets/{set_id}/analytics`. */
  setAnalytics(setId: string, params?: T.SetAnalyticsParams, opts?: RequestOptions): Promise<T.SetAnalyticsResponse> {
    return this.get(`/v1/catalog/sets/${seg(setId)}/analytics`, params, opts);
  }

  // ---- Cards -------------------------------------------------------------------

  /** `GET /v1/cards/search`: one page of results. Pass at least one of `q`, `set_code`, `number`. */
  search(params: T.SearchParams, opts?: RequestOptions): Promise<T.SearchResponse> {
    return this.get('/v1/cards/search', params, opts);
  }

  /** Every search result, page by page. */
  iterSearch(params: T.SearchParams, opts?: IterOptions): AsyncGenerator<Item<T.SearchResponse>> {
    return this.paginate((page) => this.search({ ...params, page }, opts), listData, params.page, opts);
  }

  /** `GET /v1/cards/{card_id}`: card metadata and variants, no prices. */
  card(cardId: string, params?: T.CardParams, opts?: RequestOptions): Promise<T.CardResponse> {
    return this.get(`/v1/cards/${seg(cardId)}`, params, opts);
  }

  /** `GET /v1/cards/lookup`: the Flipzi card for a pokemontcg.io id (e.g. `sv3-125`). */
  lookup(pokemontcgId: string, opts?: RequestOptions): Promise<T.LookupResponse> {
    return this.get('/v1/cards/lookup', { pokemontcg_id: pokemontcgId }, opts);
  }

  /**
   * `GET /v1/cards/lookup`: the Flipzi card for a TCGplayer product id (the number in
   * `tcgplayer.com/product/254761`). Only ids Flipzi verified against TCGplayer resolve.
   */
  lookupTcgplayer(tcgplayerId: string | number, opts?: RequestOptions): Promise<T.LookupResponse> {
    return this.get('/v1/cards/lookup', { tcgplayer_id: String(tcgplayerId) }, opts);
  }

  /**
   * `GET /v1/cards/lookup`: the Flipzi cards bound to a Cardmarket idProduct, as `data.cards`
   * (one product can back more than one card).
   */
  lookupCardmarket(cardmarketId: string | number, opts?: RequestOptions): Promise<T.LookupResponse> {
    return this.get('/v1/cards/lookup', { cardmarket_id: String(cardmarketId) }, opts);
  }

  /** `GET /v1/cards/{card_id}/price`: current prices per grade. */
  price(cardId: string, params?: T.PriceParams, opts?: RequestOptions): Promise<T.PriceResponse> {
    return this.get(`/v1/cards/${seg(cardId)}/price`, params, opts);
  }

  /** `GET /v1/cards/{card_id}/history`: price history. */
  history(cardId: string, params?: T.HistoryParams, opts?: RequestOptions): Promise<T.HistoryResponse> {
    return this.get(`/v1/cards/${seg(cardId)}/history`, params, opts);
  }

  /** `GET /v1/cards/{card_id}/sold`: eBay sold-price summary across marketplaces. */
  sold(cardId: string, params?: T.SoldParams, opts?: RequestOptions): Promise<T.SoldResponse> {
    return this.get(`/v1/cards/${seg(cardId)}/sold`, params, opts);
  }

  /** `GET /v1/cards/{card_id}/marketplaces`: sold prices per eBay marketplace. */
  marketplaces(cardId: string, params?: T.MarketplacesParams, opts?: RequestOptions): Promise<T.MarketplacesResponse> {
    return this.get(`/v1/cards/${seg(cardId)}/marketplaces`, params, opts);
  }

  /** `GET /v1/cards/{card_id}/sales`: one page of individual sold listings. */
  sales(cardId: string, params?: T.SalesParams, opts?: RequestOptions): Promise<T.SalesResponse> {
    return this.get(`/v1/cards/${seg(cardId)}/sales`, params, opts);
  }

  /** Every individual sale in the period, page by page. */
  iterSales(cardId: string, params: T.SalesParams = {}, opts?: IterOptions): AsyncGenerator<SaleItem> {
    return this.paginate(
      (page) => this.sales(cardId, { ...params, page }, opts),
      (r) => (r.data?.sales ?? []) as SaleItem[],
      params.page,
      opts,
    );
  }

  /** `GET /v1/cards/{card_id}/printings`: every printing of the card, with prices. */
  printings(cardId: string, params?: T.PrintingsParams, opts?: RequestOptions): Promise<T.PrintingsResponse> {
    return this.get(`/v1/cards/${seg(cardId)}/printings`, params, opts);
  }

  /** `GET /v1/cards/{card_id}/analytics`: trend, and on pro+ fair value, volatility and liquidity. */
  analytics(cardId: string, params?: T.AnalyticsParams, opts?: RequestOptions): Promise<T.AnalyticsResponse> {
    return this.get(`/v1/cards/${seg(cardId)}/analytics`, params, opts);
  }

  /** `GET /v1/cards/{card_id}/cardmarket`: Cardmarket offers by grade and language. */
  cardmarket(cardId: string, params?: T.CardmarketParams, opts?: RequestOptions): Promise<T.CardmarketResponse> {
    return this.get(`/v1/cards/${seg(cardId)}/cardmarket`, params, opts);
  }

  /** `GET /v1/cards/{card_id}/cardmarket/history`: daily Cardmarket figures. */
  cardmarketHistory(
    cardId: string,
    params?: T.CardmarketHistoryParams,
    opts?: RequestOptions,
  ): Promise<T.CardmarketHistoryResponse> {
    return this.get(`/v1/cards/${seg(cardId)}/cardmarket/history`, params, opts);
  }

  /**
   * `GET /v1/cards/{card_id}/auction-sales`: one page of completed auction-house sales
   * (Goldin, Fanatics Collect, ALT), newest first. Mega plan only.
   */
  auctionSales(cardId: string, params?: T.AuctionSalesParams, opts?: RequestOptions): Promise<T.AuctionSalesResponse> {
    return this.get(`/v1/cards/${seg(cardId)}/auction-sales`, params, opts);
  }

  /** Every auction-house sale matching the filters, following `next_cursor` until it is null. */
  async *iterAuctionSales(
    cardId: string,
    params: T.AuctionSalesParams = {},
    opts: IterOptions = {},
  ): AsyncGenerator<AuctionSaleItem> {
    let cursor = params.cursor;
    let seen = 0;
    for (;;) {
      const res = await this.auctionSales(cardId, { ...params, cursor }, opts);
      const sales = (res.data?.sales ?? []) as AuctionSaleItem[];
      for (const sale of sales) {
        if (opts.maxItems !== undefined && seen >= opts.maxItems) return;
        seen++;
        yield sale;
      }
      if (!res.next_cursor || !sales.length) return;
      cursor = res.next_cursor;
    }
  }

  /** `GET /v1/cards/{card_id}/population`: PSA population report. */
  population(cardId: string, params?: T.PopulationParams, opts?: RequestOptions): Promise<T.PopulationResponse> {
    return this.get(`/v1/cards/${seg(cardId)}/population`, params, opts);
  }

  /** `GET /v1/cards/updates`: one page of prices changed since a time. */
  updates(params: T.UpdatesParams, opts?: RequestOptions): Promise<T.UpdatesResponse> {
    return this.get('/v1/cards/updates', params, opts);
  }

  /** Every price change since `since`, following `next_cursor` until it is null. */
  async *iterUpdates(params: T.UpdatesParams, opts: IterOptions = {}): AsyncGenerator<Item<T.UpdatesResponse>> {
    let cursor = params.cursor;
    let seen = 0;
    for (;;) {
      const res = await this.updates({ ...params, cursor }, opts);
      for (const item of res.data ?? []) {
        if (opts.maxItems !== undefined && seen >= opts.maxItems) return;
        seen++;
        yield item as Item<T.UpdatesResponse>;
      }
      if (!res.next_cursor || !res.data?.length) return;
      cursor = res.next_cursor;
    }
  }

  // ---- Market --------------------------------------------------------------------

  /** `GET /v1/market/movers`: biggest gainers and losers. */
  movers(params: T.MoversParams, opts?: RequestOptions): Promise<T.MoversResponse> {
    return this.get('/v1/market/movers', params, opts);
  }

  /** `GET /v1/sealed`: one page of sealed products (booster boxes, ETBs, tins, ...) with their daily prices. */
  searchSealed(params?: T.SealedSearchParams, opts?: RequestOptions): Promise<T.SealedSearchResponse> {
    return this.get('/v1/sealed', params, opts);
  }

  /** Every sealed product matching the filters, page by page. */
  iterSealed(params: T.SealedSearchParams = {}, opts?: IterOptions): AsyncGenerator<Item<T.SealedSearchResponse>> {
    return this.paginate((page) => this.searchSealed({ ...params, page }, opts), listData, params.page, opts);
  }

  /** `GET /v1/sealed/{sealed_id}`: one sealed product. */
  sealedProduct(sealedId: string, params?: T.SealedProductParams, opts?: RequestOptions): Promise<T.SealedProductResponse> {
    return this.get(`/v1/sealed/${seg(sealedId)}`, params, opts);
  }

  /** `GET /v1/sealed/comparisons`: booster-box price vs the estimated value of its contents. */
  sealedComparisons(params?: T.SealedComparisonsParams, opts?: RequestOptions): Promise<T.SealedComparisonsResponse> {
    return this.get('/v1/sealed/comparisons', params, opts);
  }

  /** `GET /v1/sealed/comparisons/{slug}`: one comparison, with daily history. */
  sealedComparison(
    slug: string,
    params?: T.SealedComparisonParams,
    opts?: RequestOptions,
  ): Promise<T.SealedComparisonResponse> {
    return this.get(`/v1/sealed/comparisons/${seg(slug)}`, params, opts);
  }

  /** `GET /v1/sealed/{sealed_id}/cardmarket`: Cardmarket offers for a sealed product. */
  sealedCardmarket(
    sealedId: string,
    params?: T.SealedCardmarketParams,
    opts?: RequestOptions,
  ): Promise<T.SealedCardmarketResponse> {
    return this.get(`/v1/sealed/${seg(sealedId)}/cardmarket`, params, opts);
  }

  // ---- Bulk ----------------------------------------------------------------------

  /** `POST /v1/cards/bulk`: prices for many cards. Any number of ids; split to your plan's cap. 1 unit per id. */
  bulkPrices(cardIds: readonly string[], params: T.BulkPricesParams = {}, opts?: BulkOptions): Promise<T.BulkPricesResponse> {
    return this.bulk('/v1/cards/bulk', 'prices', cardIds, params, opts);
  }

  /** `POST /v1/cards/bulk/analytics`: analytics for many cards. Split to your plan's analytics cap. 3 units per id. */
  bulkAnalytics(
    cardIds: readonly string[],
    params: T.BulkAnalyticsParams = {},
    opts?: BulkOptions,
  ): Promise<T.BulkAnalyticsResponse> {
    return this.bulk('/v1/cards/bulk/analytics', 'analytics', cardIds, params, opts);
  }

  /** `POST /v1/cards/bulk/cardmarket`: Cardmarket figures for many cards. Split to your plan's bulk cap. */
  bulkCardmarket(
    cardIds: readonly string[],
    params: T.BulkCardmarketParams = {},
    opts?: BulkOptions,
  ): Promise<T.BulkCardmarketResponse> {
    return this.bulk('/v1/cards/bulk/cardmarket', 'prices', cardIds, params, opts);
  }

  private async bulk<R>(
    path: string,
    capKey: 'prices' | 'analytics',
    cardIds: readonly string[],
    params: object,
    opts: BulkOptions = {},
  ): Promise<R> {
    // The API dedupes case-insensitively; doing it here keeps chunks full.
    const seen = new Set<string>();
    const ids = cardIds.filter((id) => {
      const k = String(id).trim().toLowerCase();
      if (!k || seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    if (ids.length === 0) {
      return this.http.request<R>('POST', path, {}, { ...params, card_ids: [] }, opts);
    }
    let size = Math.max(1, opts.chunkSize ?? this.bulkCaps[capKey] ?? ids.length);
    const pages: R[] = [];
    let i = 0;
    while (i < ids.length) {
      const chunk = ids.slice(i, i + size);
      try {
        pages.push(await this.http.request<R>('POST', path, {}, { ...params, card_ids: chunk }, opts));
        i += chunk.length;
      } catch (e) {
        const cap = e instanceof FlipziError && e.code === 'BULK_LIMIT_EXCEEDED' ? e.details['your_bulk_cap'] : undefined;
        if (typeof cap !== 'number' || cap < 1 || cap >= chunk.length) throw e;
        // Refused before billing; the refusal names the cap. Remember it and re-split.
        this.bulkCaps[capKey] = cap;
        size = cap;
      }
    }
    return mergePages(pages);
  }

  // ---- Pagination ----------------------------------------------------------------

  private async *paginate<R extends Paged, I>(
    fetchPage: (page: number) => Promise<R>,
    items: (res: R) => I[],
    startPage: number | undefined,
    opts: IterOptions = {},
  ): AsyncGenerator<I> {
    let page = startPage ?? 1;
    let seen = 0;
    for (;;) {
      const res = await fetchPage(page);
      const data = items(res);
      for (const item of data) {
        if (opts.maxItems !== undefined && seen >= opts.maxItems) return;
        seen++;
        yield item;
      }
      const size = res.page_size ?? data.length;
      if (data.length === 0 || res.total === undefined || (res.page ?? page) * size >= res.total) return;
      page = (res.page ?? page) + 1;
    }
  }
}

/** Merge bulk responses: list fields are concatenated, everything else comes from the first page. */
function mergePages<R>(pages: R[]): R {
  if (pages.length === 1) return pages[0] as R;
  const out: Record<string, unknown> = { ...(pages[0] as Record<string, unknown>) };
  for (const [k, v] of Object.entries(out)) {
    if (Array.isArray(v)) {
      out[k] = pages.flatMap((p) => ((p as Record<string, unknown>)[k] as unknown[] | undefined) ?? []);
    }
  }
  return out as R;
}
