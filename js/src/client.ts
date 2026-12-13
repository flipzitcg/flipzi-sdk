import { FlipziError } from './errors.js';
import { Transport, encodeSegment, type ClientOptions, type HttpMethod, type RequestOptions, type ResponseMeta } from './http.js';
import type * as T from './types.js';

type Item<R> = R extends { data?: Array<infer I> } ? I : never;
type Paged = { page?: number; page_size?: number; total?: number };
type SaleItem = NonNullable<NonNullable<T.SalesResponse['data']>['sales']>[number];
type AuctionSaleItem = NonNullable<NonNullable<T.AuctionSalesResponse['data']>['sales']>[number];
type GapItem = NonNullable<T.GapsResponse['data']>[number];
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
/** Ids per `POST /v1/cards/bulk/grading-value`, whatever the plan. */
const GRADING_BULK_MAX = 100;
/** Titles per `POST /v1/parse-title`. */
const PARSE_TITLE_MAX = 50;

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
  private readonly bulkCaps: { prices?: number; analytics?: number; grading?: number } = {};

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
    method: HttpMethod,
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

  /** `GET /v1/cards/{card_id}/supply`: how much of the card is on offer at Cardmarket, by language and grade. */
  supply(cardId: string, params?: T.SupplyParams, opts?: RequestOptions): Promise<T.SupplyResponse> {
    return this.get(`/v1/cards/${seg(cardId)}/supply`, params, opts);
  }

  /** `GET /v1/cards/{card_id}/value`: Flipzi Value, one blended value with its band, confidence and inputs. */
  value(cardId: string, params?: T.ValueParams, opts?: RequestOptions): Promise<T.ValueResponse> {
    return this.get(`/v1/cards/${seg(cardId)}/value`, params, opts);
  }

  /**
   * `GET /v1/cards/{card_id}/liquidity`: how fast the card sells, 0-100, with sales per 7/30/90 days,
   * Cardmarket supply, the estimated days to clear it and the ask-vs-sold spread.
   */
  liquidity(cardId: string, params?: T.LiquidityParams, opts?: RequestOptions): Promise<T.LiquidityResponse> {
    return this.get(`/v1/cards/${seg(cardId)}/liquidity`, params, opts);
  }

  /** `GET /v1/cards/{card_id}/regions`: the card's price in each region, and the gaps between them. */
  regions(cardId: string, params?: T.RegionsParams, opts?: RequestOptions): Promise<T.RegionsResponse> {
    return this.get(`/v1/cards/${seg(cardId)}/regions`, params, opts);
  }

  /** `GET /v1/cards/{card_id}/grading-value`: per grading company, the value once graded, the cost and the profit. */
  gradingValue(cardId: string, params?: T.GradingValueParams, opts?: RequestOptions): Promise<T.GradingValueResponse> {
    return this.get(`/v1/cards/${seg(cardId)}/grading-value`, params, opts);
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

  /**
   * `GET /v1/crosswalk/{source}`: one page of the id map, every Cardmarket idProduct, TCGplayer
   * product id or pokemontcg.io id the lookup resolves in a game, with its Flipzi card.
   */
  crosswalk(source: T.CrosswalkSource, params: T.CrosswalkParams, opts?: RequestOptions): Promise<T.CrosswalkResponse> {
    return this.get(`/v1/crosswalk/${seg(source)}`, params, opts);
  }

  /** The whole id map of a game, following `next_cursor` until it is null. 5 units a page. */
  async *iterCrosswalk(
    source: T.CrosswalkSource,
    params: T.CrosswalkParams,
    opts: IterOptions = {},
  ): AsyncGenerator<Item<T.CrosswalkResponse>> {
    let cursor = params.cursor;
    let seen = 0;
    for (;;) {
      const res = await this.crosswalk(source, { ...params, cursor }, opts);
      for (const item of res.data ?? []) {
        if (opts.maxItems !== undefined && seen >= opts.maxItems) return;
        seen++;
        yield item as Item<T.CrosswalkResponse>;
      }
      // A page can be short while has_more is true, so only the cursor ends the walk.
      if (!res.next_cursor) return;
      cursor = res.next_cursor;
    }
  }

  // ---- Market --------------------------------------------------------------------

  /** `GET /v1/market/gaps`: one page of the biggest cross-region price gaps in a game. */
  gaps(params: T.GapsParams, opts?: RequestOptions): Promise<T.GapsResponse> {
    return this.get('/v1/market/gaps', params, opts);
  }

  /** Every gap matching the filters, following `next_cursor` until it is null. */
  async *iterGaps(params: T.GapsParams, opts: IterOptions = {}): AsyncGenerator<GapItem> {
    let cursor = params.cursor;
    let seen = 0;
    for (;;) {
      const res = await this.gaps({ ...params, cursor }, opts);
      const rows = (res.data ?? []) as GapItem[];
      for (const row of rows) {
        if (opts.maxItems !== undefined && seen >= opts.maxItems) return;
        seen++;
        yield row;
      }
      if (!res.next_cursor || !rows.length) return;
      cursor = res.next_cursor;
    }
  }

  // ---- Indices -------------------------------------------------------------------

  /** `GET /v1/indices`: every Flipzi Index with its latest value and 1/7/30-day changes. */
  indices(params?: T.IndicesParams, opts?: RequestOptions): Promise<T.IndicesResponse> {
    return this.get('/v1/indices', params, opts);
  }

  /** `GET /v1/indices/{slug}`: one index, its current basket and its rules. */
  index(slug: string, opts?: RequestOptions): Promise<T.IndexResponse> {
    return this.get(`/v1/indices/${seg(slug)}`, undefined, opts);
  }

  /** `GET /v1/indices/{slug}/history`: the daily series, as deep as your plan's history depth. */
  indexHistory(slug: string, params?: T.IndexHistoryParams, opts?: RequestOptions): Promise<T.IndexHistoryResponse> {
    return this.get(`/v1/indices/${seg(slug)}/history`, params, opts);
  }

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

  /** `POST /v1/cards/bulk/value`: Flipzi Value for many cards. Split to your plan's bulk cap. 1 unit per id. */
  bulkValue(cardIds: readonly string[], params: T.BulkValueParams = {}, opts?: BulkOptions): Promise<T.BulkValueResponse> {
    return this.bulk('/v1/cards/bulk/value', 'prices', cardIds, params, opts);
  }

  /**
   * `POST /v1/cards/bulk/grading-value`: grading value for many cards, at most 100 ids a request
   * whatever your plan. 3 units per id.
   */
  bulkGradingValue(
    cardIds: readonly string[],
    params: T.BulkGradingValueParams = {},
    opts: BulkOptions = {},
  ): Promise<T.BulkGradingValueResponse> {
    return this.bulk('/v1/cards/bulk/grading-value', 'grading', cardIds, params, {
      ...opts,
      chunkSize: Math.min(opts.chunkSize ?? GRADING_BULK_MAX, GRADING_BULK_MAX),
    });
  }

  // ---- Matching and collections --------------------------------------------------

  /**
   * `POST /v1/parse-title`: match eBay-style listing titles to cards. Any number of titles;
   * sent 50 a request (the API's maximum) and merged. 1 unit per title.
   */
  async parseTitles(
    titles: readonly string[],
    params: T.ParseTitlesParams = {},
    opts?: RequestOptions,
  ): Promise<T.ParseTitlesResponse> {
    const pages: T.ParseTitlesResponse[] = [];
    for (let i = 0; i < titles.length || i === 0; i += PARSE_TITLE_MAX) {
      const chunk = titles.slice(i, i + PARSE_TITLE_MAX);
      pages.push(await this.http.request('POST', '/v1/parse-title', {}, { ...params, titles: chunk }, opts));
    }
    return mergePages(pages);
  }

  /**
   * `POST /v1/collections/value`: match and value a collection. Pass the rows as objects, or a
   * collection app's CSV export as a string (with its `source`, or let the API detect it).
   * 1 unit per 10 rows.
   */
  valueCollection(
    collection: readonly T.CollectionInputItem[] | { csv: string | Blob; source?: string; filename?: string },
    opts?: RequestOptions,
  ): Promise<T.CollectionValueResponse> {
    if (Array.isArray(collection)) {
      return this.http.request('POST', '/v1/collections/value', {}, { items: collection }, opts);
    }
    const { csv, source, filename } = collection as { csv: string | Blob; source?: string; filename?: string };
    const form = new FormData();
    form.append('file', typeof csv === 'string' ? new Blob([csv], { type: 'text/csv' }) : csv, filename ?? 'collection.csv');
    if (source) form.append('source', source);
    return this.http.request('POST', '/v1/collections/value', {}, form, opts);
  }

  /** `GET /v1/collections/sources`: the collection apps whose CSV exports `valueCollection` reads. Free. */
  collectionSources(opts?: RequestOptions): Promise<T.CollectionSourcesResponse> {
    return this.get('/v1/collections/sources', undefined, opts);
  }

  // ---- Webhooks (direct plans, Pro and up) ------------------------------------------

  /** `GET /v1/webhooks`: your registered endpoints. Free. */
  webhooks(opts?: RequestOptions): Promise<T.WebhooksResponse> {
    return this.get('/v1/webhooks', undefined, opts);
  }

  /** `POST /v1/webhooks`: register an endpoint. The answer carries its signing secret, shown once. */
  createWebhook(input: T.WebhookEndpointInput, opts?: RequestOptions): Promise<T.CreateWebhookResponse> {
    return this.http.request('POST', '/v1/webhooks', {}, input, opts);
  }

  /** `PATCH /v1/webhooks/{webhook_id}`: change an endpoint's URL, filters, currency or state. */
  updateWebhook(webhookId: string, changes: T.WebhookUpdate, opts?: RequestOptions): Promise<T.UpdateWebhookResponse> {
    return this.http.request('PATCH', `/v1/webhooks/${seg(webhookId)}`, {}, changes, opts);
  }

  /** `DELETE /v1/webhooks/{webhook_id}`. */
  deleteWebhook(webhookId: string, opts?: RequestOptions): Promise<T.DeleteWebhookResponse> {
    return this.http.request('DELETE', `/v1/webhooks/${seg(webhookId)}`, {}, undefined, opts);
  }

  /** `POST /v1/webhooks/{webhook_id}/test`: send a signed test event now. */
  testWebhook(webhookId: string, opts?: RequestOptions): Promise<T.TestWebhookResponse> {
    return this.http.request('POST', `/v1/webhooks/${seg(webhookId)}/test`, {}, undefined, opts);
  }

  /** `POST /v1/webhooks/{webhook_id}/rotate-secret`: a new signing secret, shown once. */
  rotateWebhookSecret(webhookId: string, opts?: RequestOptions): Promise<T.RotateWebhookSecretResponse> {
    return this.http.request('POST', `/v1/webhooks/${seg(webhookId)}/rotate-secret`, {}, undefined, opts);
  }

  /** `GET /v1/webhooks/{webhook_id}/deliveries`: recent delivery attempts and their outcome. */
  webhookDeliveries(webhookId: string, opts?: RequestOptions): Promise<T.WebhookDeliveriesResponse> {
    return this.get(`/v1/webhooks/${seg(webhookId)}/deliveries`, undefined, opts);
  }

  // ---- Snapshots -------------------------------------------------------------------

  /** `GET /v1/exports`: the daily snapshot files you may download. Free. */
  exports(params?: T.ExportsParams, opts?: RequestOptions): Promise<T.ExportsResponse> {
    return this.get('/v1/exports', params, opts);
  }

  /** `GET /v1/exports/{game}/{date}`: short-lived signed URLs for one day's files of a game. */
  exportDownload(game: string, date: string, opts?: RequestOptions): Promise<T.ExportDownloadResponse> {
    return this.get(`/v1/exports/${seg(game)}/${seg(date)}`, undefined, opts);
  }

  private async bulk<R>(
    path: string,
    capKey: 'prices' | 'analytics' | 'grading',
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
