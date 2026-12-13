// Which columns of the input hold which ids, and what one cell's id is.

export type Source = 'pokemontcg' | 'tcgplayer' | 'cardmarket';
export const SOURCES: readonly Source[] = ['pokemontcg', 'tcgplayer', 'cardmarket'];

/** Header names per source, compared lowercased with everything but letters and digits removed. */
const HEADERS: Record<Source, readonly string[]> = {
  pokemontcg: [
    'pokemontcgid', 'pokemontcgioid', 'pokemontcgiocardid', 'pokemontcgcardid', 'ptcgid', 'ptcgioid',
    'ptcgiocardid', 'pokemontcg', 'pokemontcgio',
  ],
  tcgplayer: [
    'tcgplayerid', 'tcgplayerproductid', 'tcgplayerproduct', 'tcgproductid', 'tcgid', 'productid',
    'tcgplayer', 'tcgplayerurl', 'tcgplayerlink',
  ],
  cardmarket: [
    'cardmarketid', 'cardmarketproductid', 'cardmarketidproduct', 'idproduct', 'mkmid', 'mkmproductid',
    'cmid', 'cardmarket', 'mkm',
  ],
};
/** Headers that hold an id of no named source: the values decide. */
const GENERIC = ['id', 'cardid', 'externalid', 'sourceid'];
const NAME = ['name', 'cardname', 'productname', 'card', 'title'];

export interface Column {
  index: number;
  header: string;
  source: Source;
}

export interface Layout {
  hasHeader: boolean;
  columns: Column[];
  /** The card name column, kept for the reports. */
  nameIndex: number | null;
  header: string[];
}

const norm = (h: string): string => h.toLowerCase().replace(/[^a-z0-9]/g, '');

/** Shapes the API accepts (api-data includes/lookup.php). */
export const isPokemontcgId = (s: string): boolean => s.length <= 64 && /^[a-z0-9]+-[a-z0-9_!?]+$/i.test(s);
export const isProductId = (s: string): boolean => /^[1-9][0-9]{0,9}$/.test(s);

/** The id in one cell: trimmed, a TCGplayer product URL reduced to its number, `.0` from a spreadsheet dropped. */
export function extractId(cell: string, source: Source): string {
  let v = cell.trim();
  if (source === 'tcgplayer') {
    const m = v.match(/tcgplayer\.com\/(?:[a-z-]+\/)?product\/(\d+)/i);
    if (m) return m[1] as string;
  }
  if (source !== 'pokemontcg' && /^\d+\.0+$/.test(v)) v = v.replace(/\.0+$/, '');
  return v;
}

/** The source a column of ids of no named source holds, from its values, or null (numbers alone are ambiguous). */
export function inferSource(values: readonly string[]): Source | null {
  const vals = values.map((v) => v.trim()).filter((v) => v !== '');
  if (vals.length === 0) return null;
  if (vals.filter((v) => /tcgplayer\.com\/.*product\/\d+/i.test(v)).length * 2 > vals.length) return 'tcgplayer';
  // A pokemontcg.io id has letters before its dash; a plain number is a TCGplayer or Cardmarket product.
  if (vals.filter((v) => isPokemontcgId(v) && /[a-z]/i.test(v)).length * 2 > vals.length) return 'pokemontcg';
  return null;
}

export class LayoutError extends Error {}

/**
 * Find the id columns. A first row whose cells are all ids is data, not a header: a bare list
 * of ids (one a line) works. `forced` names the source of a column whose header or values do
 * not say, and restricts the check to that source.
 */
export function detectLayout(rows: readonly string[][], opts: { forced?: Source | undefined; column?: string | undefined } = {}): Layout {
  const first = rows[0] ?? [];
  const sample = rows.slice(1, 201);
  const looksLikeId = (c: string): boolean => {
    const v = c.trim();
    return v === '' || isProductId(extractId(v, 'tcgplayer')) || (isPokemontcgId(v) && /\d/.test(v));
  };
  const hasHeader = !(first.length > 0 && first.every(looksLikeId));
  const header = hasHeader ? first.map((h) => h.trim()) : first.map((_, i) => `column ${i + 1}`);
  const body = hasHeader ? sample : rows.slice(0, 200);
  const valuesOf = (i: number): string[] => body.map((r) => r[i] ?? '');

  const columns: Column[] = [];
  if (opts.column !== undefined) {
    const want = norm(opts.column);
    const index = header.findIndex((h) => h === opts.column || norm(h) === want);
    if (index === -1) throw new LayoutError(`No column named "${opts.column}". Columns: ${header.join(', ')}`);
    const named = SOURCES.find((s) => HEADERS[s].includes(norm(header[index] as string)));
    const source = opts.forced ?? named ?? inferSource(valuesOf(index));
    if (source === null) {
      throw new LayoutError(`Column "${opts.column}" holds numbers: pass --source tcgplayer or --source cardmarket.`);
    }
    return { hasHeader, columns: [{ index, header: header[index] as string, source }], nameIndex: nameIndexOf(header, hasHeader), header };
  }

  if (hasHeader) {
    header.forEach((h, index) => {
      const n = norm(h);
      const source = SOURCES.find((s) => HEADERS[s].includes(n));
      if (source !== undefined) columns.push({ index, header: h, source });
    });
  }
  if (columns.length === 0) {
    const candidates = hasHeader ? header.map((h, i) => [h, i] as const).filter(([h]) => GENERIC.includes(norm(h))) : [[header[0] as string, 0] as const];
    for (const [h, index] of candidates) {
      const source = opts.forced ?? inferSource(valuesOf(index));
      if (source !== null) {
        columns.push({ index, header: h, source });
      } else if (valuesOf(index).some((v) => v.trim() !== '')) {
        throw new LayoutError(`Column "${h}" holds numbers, which could be TCGplayer or Cardmarket ids: pass --source tcgplayer or --source cardmarket.`);
      }
    }
  }
  const kept = opts.forced !== undefined ? columns.filter((c) => c.source === opts.forced) : columns;
  if (kept.length === 0) {
    throw new LayoutError(
      'Found no id column. Name it pokemontcg_id, tcgplayer_id or cardmarket_id, or pick one with --column <name> '
        + `(columns: ${header.join(', ')}).`,
    );
  }
  // Preference when a row has several ids: the order of SOURCES, then the file's order.
  kept.sort((a, b) => SOURCES.indexOf(a.source) - SOURCES.indexOf(b.source) || a.index - b.index);
  return { hasHeader, columns: kept, nameIndex: nameIndexOf(header, hasHeader), header };
}

function nameIndexOf(header: readonly string[], hasHeader: boolean): number | null {
  if (!hasHeader) return null;
  const i = header.findIndex((h) => NAME.includes(norm(h)));
  return i === -1 ? null : i;
}
