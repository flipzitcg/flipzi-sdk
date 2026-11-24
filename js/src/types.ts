/**
 * Friendly names for the generated OpenAPI types (src/generated/openapi.ts).
 */
import type { components, operations } from './generated/openapi.js';

export type { components, operations, paths } from './generated/openapi.js';

type Schemas = components['schemas'];
type Json<T> = T extends { content: { 'application/json': infer B } } ? B : never;

/** The 200 body of an operation. */
export type ResponseOf<Op extends keyof operations> = Json<
  operations[Op]['responses'] extends { 200: infer R } ? R : never
>;
/** The query parameters of an operation. */
export type QueryOf<Op extends keyof operations> = operations[Op]['parameters'] extends { query?: infer Q }
  ? NonNullable<Q>
  : never;
/** The JSON request body of an operation. */
export type BodyOf<Op extends keyof operations> = operations[Op] extends {
  requestBody?: { content: { 'application/json': infer B } };
}
  ? B
  : never;

// ---- Models -----------------------------------------------------------------
export type Card = Schemas['Card'];
export type CardSummary = Schemas['CardSummary'];
export type CardSearchResult = Schemas['CardSearchResult'];
export type Variant = Schemas['Variant'];
export type PriceObject = Schemas['PriceObject'];
export type FinishPrice = Schemas['FinishPrice'];
export type SoldPrice = Schemas['SoldPriceObject'];
export type MarketplaceSoldPrice = Schemas['MarketplaceSoldPrice'];
export type SoldSale = Schemas['SoldSale'];
export type PrintingCard = Schemas['PrintingCard'];
export type PrintingPrices = Schemas['PrintingPrices'];
export type Historical = Schemas['Historical'];
export type Analytics = Schemas['Analytics'];
export type Mover = Schemas['Mover'];
export type CardmarketConditions = Schemas['CmConditions'];
export type CardmarketSealedConditions = Schemas['CmSealedConditions'];
export type CardmarketHistory = Schemas['CmHistory'];
export type PsaPopulation = Schemas['PsaPopulation'];
export type SealedComparison = Schemas['SealedComparison'];
export type ErrorBody = Schemas['Error'];

// ---- Responses (full 200 bodies) --------------------------------------------
export type HealthResponse = ResponseOf<'getHealth'>;
export type UsageResponse = ResponseOf<'getUsage'>;
export type GamesResponse = ResponseOf<'listGames'>;
export type SetsResponse = ResponseOf<'listSets'>;
export type SetCardsResponse = ResponseOf<'listSetCards'>;
export type SetAnalyticsResponse = ResponseOf<'getSetAnalytics'>;
export type SearchResponse = ResponseOf<'searchCards'>;
export type UpdatesResponse = ResponseOf<'getCardUpdates'>;
export type MoversResponse = ResponseOf<'getMarketMovers'>;
export type SealedSearchResponse = ResponseOf<'searchSealed'>;
export type SealedProductResponse = ResponseOf<'getSealedProduct'>;
export type SealedComparisonsResponse = ResponseOf<'getSealedComparisons'>;
export type SealedComparisonResponse = ResponseOf<'getSealedComparison'>;
export type SealedCardmarketResponse = ResponseOf<'getSealedCardmarket'>;
export type CardResponse = ResponseOf<'getCard'>;
export type LookupResponse = ResponseOf<'lookupCard'>;
export type PriceResponse = ResponseOf<'getCardPrice'>;
export type SoldResponse = ResponseOf<'getCardSold'>;
export type MarketplacesResponse = ResponseOf<'getCardMarketplaces'>;
export type SalesResponse = ResponseOf<'getCardSales'>;
export type PrintingsResponse = ResponseOf<'getCardPrintings'>;
export type HistoryResponse = ResponseOf<'getCardHistory'>;
export type AnalyticsResponse = ResponseOf<'getCardAnalytics'>;
export type CardmarketResponse = ResponseOf<'getCardCardmarketConditions'>;
export type CardmarketHistoryResponse = ResponseOf<'getCardCardmarketHistory'>;
export type PopulationResponse = ResponseOf<'getCardPsaPopulation'>;
export type AuctionSalesResponse = ResponseOf<'getCardAuctionSales'>;
export type BulkPricesResponse = ResponseOf<'bulkCardPrices'>;
export type BulkAnalyticsResponse = ResponseOf<'bulkCardAnalytics'>;
export type BulkCardmarketResponse = ResponseOf<'bulkCardmarketConditions'>;

// ---- Parameters ---------------------------------------------------------------
export type SetsParams = QueryOf<'listSets'>;
export type SetCardsParams = QueryOf<'listSetCards'>;
export type SetAnalyticsParams = QueryOf<'getSetAnalytics'>;
export type SearchParams = QueryOf<'searchCards'>;
export type UpdatesParams = QueryOf<'getCardUpdates'>;
export type MoversParams = QueryOf<'getMarketMovers'>;
export type SealedSearchParams = QueryOf<'searchSealed'>;
export type SealedProductParams = QueryOf<'getSealedProduct'>;
export type SealedComparisonsParams = QueryOf<'getSealedComparisons'>;
export type SealedComparisonParams = QueryOf<'getSealedComparison'>;
export type SealedCardmarketParams = QueryOf<'getSealedCardmarket'>;
export type CardParams = QueryOf<'getCard'>;
export type PriceParams = QueryOf<'getCardPrice'>;
export type SoldParams = QueryOf<'getCardSold'>;
export type MarketplacesParams = QueryOf<'getCardMarketplaces'>;
export type SalesParams = QueryOf<'getCardSales'>;
export type PrintingsParams = QueryOf<'getCardPrintings'>;
export type HistoryParams = QueryOf<'getCardHistory'>;
export type AnalyticsParams = QueryOf<'getCardAnalytics'>;
export type CardmarketParams = QueryOf<'getCardCardmarketConditions'>;
export type CardmarketHistoryParams = QueryOf<'getCardCardmarketHistory'>;
export type PopulationParams = QueryOf<'getCardPsaPopulation'>;
export type AuctionSalesParams = QueryOf<'getCardAuctionSales'>;
export type BulkPricesParams = Omit<BodyOf<'bulkCardPrices'>, 'card_ids'>;
export type BulkAnalyticsParams = Omit<BodyOf<'bulkCardAnalytics'>, 'card_ids'>;
export type BulkCardmarketParams = Omit<BodyOf<'bulkCardmarketConditions'>, 'card_ids'>;
