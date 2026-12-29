import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cierresAnuales, completar } from './embi.ts';

const p = (f: string, pb: number) => ({ f, pb });

test('una copia vieja de la fuente no retrocede el dato vigente', () => {
  const s = completar([p('2025-12-31', 673), p('2026-12-23', 639)], [p('2026-12-24', 645)]);
  assert.deepEqual(cierresAnuales(s), [{ periodo: '2025', valor: 673 }, { periodo: '2026*', valor: 645 }]);
});

test('con la copia al día manda la fuente', () => {
  const s = completar([p('2026-12-23', 639), p('2026-12-24', 646)], [p('2026-12-24', 645)]);
  assert.deepEqual(s.at(-1), p('2026-12-24', 646));
});

test('una copia del año anterior conserva el año en curso', () => {
  const s = completar([p('2026-12-30', 640)], [p('2027-01-05', 630), p('2027-01-04', 635)]);
  assert.deepEqual(cierresAnuales(s), [{ periodo: '2026', valor: 640 }, { periodo: '2027*', valor: 630 }]);
});
