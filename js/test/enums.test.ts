import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as E from '../src/enums.js';

// The spec is YAML; these enums sit on one line each, so a regex is enough
// and keeps the package free of a YAML dependency.
const spec = readFileSync(new URL('../../../spec/openapi.yaml', import.meta.url), 'utf8');

function paramEnum(name: string): string[] {
  const start = spec.indexOf(`\n    ${name}:\n`);
  assert.ok(start >= 0, `components.parameters.${name} exists`);
  const next = spec.slice(start + 1).search(/\n    [A-Za-z]/);
  const block = spec.slice(start, start + 1 + next);
  const m = /enum: \[([^\]]+)\]/.exec(block);
  assert.ok(m, `components.parameters.${name} has an enum`);
  return m[1]!.split(',').map((s) => s.trim());
}
const values = (o: object) => Object.values(o).sort();

test('enums match spec/openapi.yaml', () => {
  assert.deepEqual(values(E.Marketplace), paramEnum('Marketplace').sort());
  assert.deepEqual(values(E.Condition), paramEnum('Condition').sort());
  assert.deepEqual(values(E.Finish), paramEnum('Finish').sort());
  assert.deepEqual(values(E.SoldLanguage), paramEnum('Language').sort());
  assert.deepEqual(values(E.CardmarketLanguage), paramEnum('CmLanguage').sort());
  const sealedType = /\n    SealedType:\n      type: string\n      enum: \[([^\]]+)\]/.exec(spec);
  assert.deepEqual(values(E.SealedType), sealedType![1]!.split(',').map((s) => s.trim()).sort());
  const currency = /\n    Currency:\n      type: string\n      enum: \[([^\]]+)\]/.exec(spec);
  assert.deepEqual(values(E.Currency), currency![1]!.split(',').map((s) => s.trim()).sort());
  const cmGrade = /grade: \{ type: string, enum: \[([^\]]+)\], description: "Cardmarket's grade/.exec(spec);
  assert.deepEqual(values(E.CardmarketGrade), cmGrade![1]!.split(',').map((s) => s.trim()).sort());
});

test('every game in the recorded /v1/catalog/games is a known Game', () => {
  const games = JSON.parse(readFileSync(new URL('../../../fixtures/games.json', import.meta.url), 'utf8'));
  assert.deepEqual(games.body.data.map((g: { id: string }) => g.id).sort(), values(E.Game));
});

test('grade() builds grade codes', () => {
  assert.equal(E.grade('PSA', 10), 'PSA_10');
  assert.equal(E.grade('bgs', '9.5'), 'BGS_9.5');
});
