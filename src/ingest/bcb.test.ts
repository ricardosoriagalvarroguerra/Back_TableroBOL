// Textos tomados de la página del BCB (dic-2026), recortados.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseTco, vigentes } from './bcb.ts';

const pagina = (cotizacion: string, vigencia: string, filas: string[] = []) => `<html><style>.x{}</style>
  <h1>TIPO DE CAMBIO OFICIAL DEL DÓLAR ESTADOUNIDENSE</h1><div>Última cotización</div><b>Bs ${cotizacion}</b>/$us
  <p>FECHA DE CORTE: JUEVES 24 DE DICIEMBRE DE 2026</p><p>VIGENCIA:&nbsp;${vigencia}</p>
  <table><tr><td>BANCO BISA</td><td>11,64</td><td>1.865.225,70</td><td>556</td></tr></table>
  <h2>TIPO DE CAMBIO OFICIAL - DIARIO</h2><table><tr><th>Fecha</th><th>Valor (Bs/$us)</th></tr>
  ${filas.map((f) => `<tr><td>${f.replace(/ (\S+)$/, '</td><td>$1')}</td></tr>`).join('\n')}</table></html>`;
const f = (fecha: string, valor: number) => ({ fecha, valor });

test('vigencia de un solo día', () => {
  assert.deepEqual(parseTco(pagina('11,70', 'MARTES 17 DE NOVIEMBRE DE 2026')), [f('2026-11-17', 11.7)]);
});

test('vigencia en rango (fin de semana largo): un valor por día', () => {
  assert.deepEqual(parseTco(pagina('11,68', 'DEL VIERNES 25 DE DICIEMBRE DE 2026 AL LUNES 28 DE DICIEMBRE DE 2026')), [
    f('2026-12-25', 11.68), f('2026-12-26', 11.68), f('2026-12-27', 11.68), f('2026-12-28', 11.68),
  ]);
});

test('rango que cruza el año', () => {
  const s = parseTco(pagina('11,60', 'DEL JUEVES 31 DE DICIEMBRE DE 2026 AL LUNES 4 DE ENERO DE 2027'));
  assert.equal(s.length, 5);
  assert.deepEqual([s[0].fecha, s[4].fecha], ['2026-12-31', '2027-01-04']);
});

test('la tabla diaria completa los días anteriores', () => {
  const s = parseTco(pagina('11,68', 'DEL VIERNES 25 DE DICIEMBRE DE 2026 AL LUNES 28 DE DICIEMBRE DE 2026', [
    'miércoles 23 de diciembre de 2026 11,67', 'jueves 24 de diciembre de 2026 11,68', 'viernes 25 de diciembre de 2026 11,68',
  ]));
  assert.deepEqual(s.map((o) => o.fecha.slice(8)), ['23', '24', '25', '26', '27', '28']);
  assert.equal(s[0].valor, 11.67);
});

test('corta si la cabecera y la tabla no coinciden', () => {
  assert.throws(() => parseTco(pagina('11,68', 'VIERNES 25 DE DICIEMBRE DE 2026', ['viernes 25 de diciembre de 2026 12,10'])), /no coincide/);
});

test('corta si falta la vigencia, la fecha no existe, el rango es absurdo o el valor está fuera de rango', () => {
  assert.throws(() => parseTco('<p>Sitio en mantenimiento</p>'), /no se encontró/);
  assert.throws(() => parseTco(pagina('11,68', 'MARTES 31 DE NOVIEMBRE DE 2026')), /ilegible/);
  assert.throws(() => parseTco(pagina('11,68', 'DEL LUNES 28 DE DICIEMBRE DE 2026 AL VIERNES 25 DE DICIEMBRE DE 2026')), /fuera de lo esperado/);
  assert.throws(() => parseTco(pagina('1168', 'VIERNES 25 DE DICIEMBRE DE 2026')), /fuera de rango/);
});

test('no guarda vigencias futuras ni días previos al régimen flexible', () => {
  const s = [f('2026-06-28', 9.73), f('2026-06-29', 9.73), f('2026-12-28', 11.68), f('2026-12-29', 11.7)];
  assert.deepEqual(vigentes(s, '2026-12-28').map((o) => o.fecha), ['2026-06-29', '2026-12-28']);
});
