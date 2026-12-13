// Every Data API operation in the spec has a client method. A new route in
// ../spec/openapi.yaml fails here until a method is added and mapped below.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Flipzi } from '../src/index.js';

export const METHOD_FOR_OPERATION: Record<string, keyof Flipzi> = {
  getHealth: 'health',
  getUsage: 'usage',
  listGames: 'games',
  listSets: 'sets',
  listSetCards: 'setCards',
  getSetAnalytics: 'setAnalytics',
  searchCards: 'search',
  getCardUpdates: 'updates',
  getCrosswalk: 'crosswalk',
  lookupCard: 'lookup',
  getMarketMovers: 'movers',
  searchSealed: 'searchSealed',
  getSealedProduct: 'sealedProduct',
  getSealedComparisons: 'sealedComparisons',
  getSealedComparison: 'sealedComparison',
  getSealedCardmarket: 'sealedCardmarket',
  getCard: 'card',
  getCardPrice: 'price',
  getCardSold: 'sold',
  getCardMarketplaces: 'marketplaces',
  getCardSales: 'sales',
  getCardPrintings: 'printings',
  getCardHistory: 'history',
  getCardAnalytics: 'analytics',
  getCardCardmarketConditions: 'cardmarket',
  getCardCardmarketHistory: 'cardmarketHistory',
  getCardPsaPopulation: 'population',
  getCardAuctionSales: 'auctionSales',
  bulkCardPrices: 'bulkPrices',
  bulkCardAnalytics: 'bulkAnalytics',
  bulkCardmarketConditions: 'bulkCardmarket',
  listIndices: 'indices',
  getIndex: 'index',
  getIndexHistory: 'indexHistory',
  getCardSupply: 'supply',
  getCardValue: 'value',
  getCardLiquidity: 'liquidity',
  getCardRegions: 'regions',
  getCardGradingValue: 'gradingValue',
  getMarketGaps: 'gaps',
  bulkCardValue: 'bulkValue',
  bulkCardGradingValue: 'bulkGradingValue',
  parseTitles: 'parseTitles',
  valueCollection: 'valueCollection',
  listCollectionSources: 'collectionSources',
  listWebhooks: 'webhooks',
  createWebhook: 'createWebhook',
  updateWebhook: 'updateWebhook',
  deleteWebhook: 'deleteWebhook',
  testWebhook: 'testWebhook',
  rotateWebhookSecret: 'rotateWebhookSecret',
  listWebhookDeliveries: 'webhookDeliveries',
  listExports: 'exports',
  downloadExport: 'exportDownload',
};

/** operationIds of Data API paths (scanner-host paths carry their own `servers:` and are skipped). */
function specOperations(): string[] {
  const spec = readFileSync(new URL('../../../spec/openapi.yaml', import.meta.url), 'utf8');
  // x-webhooks (between paths and components) describes events we send, not routes to call.
  const end = ['\nx-webhooks:\n', '\ncomponents:\n'].map((m) => spec.indexOf(m)).filter((i) => i > 0);
  const paths = spec.slice(spec.indexOf('\npaths:\n'), Math.min(...end));
  const ops: string[] = [];
  for (const block of paths.split(/\n(?=  \/)/)) {
    if (/^\s{4}servers:/m.test(block)) continue;
    for (const m of block.matchAll(/^\s{6}operationId: (\S+)/gm)) ops.push(m[1]!);
  }
  return ops;
}

test('every spec operation has a client method', () => {
  const ops = specOperations();
  assert.ok(ops.length >= 27, `found ${ops.length} operations`);
  const missing = ops.filter((op) => !(op in METHOD_FOR_OPERATION));
  assert.deepEqual(missing, [], 'add a method to src/client.ts and map it here');
  const client = new Flipzi({ apiKey: 'k' });
  for (const [op, method] of Object.entries(METHOD_FOR_OPERATION)) {
    assert.ok(ops.includes(op), `${op} is no longer in the spec`);
    assert.equal(typeof client[method], 'function', `${op} -> ${String(method)}`);
  }
});
