// Fuente BCB · Tipo de Cambio Oficial (TCO) del régimen flexible.
// La página pública trae dos cosas:
//   · la última cotización y su vigencia, que es un día («VIGENCIA: MARTES 17 DE
//     NOVIEMBRE DE 2026») o, antes de fines de semana y feriados, un rango («VIGENCIA:
//     DEL VIERNES 25 DE DICIEMBRE DE 2026 AL LUNES 28 DE DICIEMBRE DE 2026»);
//   · la tabla «TIPO DE CAMBIO OFICIAL - DIARIO», con el valor de cada día calendario.
// Se guarda la tabla diaria (así se completan solos los días que falten) y la
// cabecera sirve de control: si no coinciden, no se escribe nada. Después se
// recalculan el delta, el dato «vs fijo 6,96» y la brecha con el paralelo.

import type { PoolClient } from 'pg';
import { getText } from './http.ts';
import { upsertSerie, recalcularDelta, ultimo, pctTxt, hoyBo } from './obs.ts';

export const URL_TCO = 'https://www.bcb.gob.bo/bcb_tco_publico_ultima_cotizacion.php';
const TC_FIJO = 6.96;
/** Primer día del régimen flexible según el BCB. Su tabla arranca dos días antes (sábado 27), con el fijo aún vigente. */
const INICIO_REGIMEN = '2026-06-29';
/** Vigencia más larga que se acepta: un fin de semana con feriados no llega a 10 días. */
const MAX_DIAS_VIGENCIA = 10;
const MESES: Record<string, number> = {
  ENERO: 1, FEBRERO: 2, MARZO: 3, ABRIL: 4, MAYO: 5, JUNIO: 6, JULIO: 7,
  AGOSTO: 8, SEPTIEMBRE: 9, SETIEMBRE: 9, OCTUBRE: 10, NOVIEMBRE: 11, DICIEMBRE: 12,
};

type Dia = { fecha: string; valor: number };

const FECHA = String.raw`[A-ZÁÉÍÓÚ]+\s+(\d{1,2})\s+DE\s+([A-ZÁÉÍÓÚ]+)\s+DE\s+(\d{4})`;

function fechaIso(dia: string, mes: string, anio: string): string {
  const m = MESES[mes];
  const iso = m ? `${anio}-${String(m).padStart(2, '0')}-${dia.padStart(2, '0')}` : '';
  // descarta meses mal escritos y días que no existen (31 de noviembre)
  if (!iso || Number.isNaN(Date.parse(iso)) || new Date(iso).toISOString().slice(0, 10) !== iso) {
    throw new Error(`fecha del TCO ilegible: ${dia} de ${mes} de ${anio}`);
  }
  return iso;
}

function cotizacion(txt: string): number {
  const v = Number(txt.replace(/\./g, '').replace(',', '.'));
  if (!Number.isFinite(v) || v < 1 || v > 100) throw new Error(`cotización del TCO fuera de rango: ${txt}`);
  return v;
}

function diasEntre(desde: string, hasta: string): string[] {
  const out: string[] = [];
  for (let t = Date.parse(desde); t <= Date.parse(hasta); t += 86_400_000) out.push(new Date(t).toISOString().slice(0, 10));
  return out;
}

/** Valor del TCO para cada día publicado en la página, en orden. */
export function parseTco(html: string): Dia[] {
  const texto = html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .toUpperCase();

  const serie = new Map<string, number>();
  for (const m of texto.matchAll(new RegExp(String.raw`${FECHA}\s+(\d{1,3},\d+)`, 'g'))) {
    serie.set(fechaIso(m[1], m[2], m[3]), cotizacion(m[4]));
  }

  const mv = texto.match(/(?:ÚLTIMA|ULTIMA) COTIZACI[ÓO]N\s*BS\s*([\d.,]+)/);
  const mf = texto.match(new RegExp(String.raw`VIGENCIA:\s*(?:DEL\s+)?${FECHA}(?:\s+AL\s+${FECHA})?`));
  if (!mv || !mf) throw new Error('no se encontró la cotización o la vigencia en la página del TCO');
  const valor = cotizacion(mv[1]);
  const desde = fechaIso(mf[1], mf[2], mf[3]);
  const hasta = mf[4] ? fechaIso(mf[4], mf[5], mf[6]) : desde;
  const dias = diasEntre(desde, hasta);
  if (!dias.length || dias.length > MAX_DIAS_VIGENCIA) throw new Error(`vigencia del TCO fuera de lo esperado: ${desde} a ${hasta}`);
  for (const d of dias) {
    const enTabla = serie.get(d);
    if (enTabla != null && enTabla !== valor) {
      throw new Error(`el TCO de cabecera (${valor}) no coincide con la tabla diaria del ${d} (${enTabla})`);
    }
    serie.set(d, valor);
  }
  return [...serie].map(([fecha, v]) => ({ fecha, valor: v })).sort((a, b) => (a.fecha < b.fecha ? -1 : 1));
}

/** Días que corresponde guardar: desde el inicio del régimen y sin adelantar vigencias futuras. */
export const vigentes = (serie: Dia[], hoy: string): Dia[] => serie.filter((o) => o.fecha >= INICIO_REGIMEN && o.fecha <= hoy);

export async function ingestarTco(client: PoolClient): Promise<{ filas: number; mensaje: string }> {
  const serie = vigentes(parseTco(await getText(URL_TCO)), hoyBo());
  const actual = serie.at(-1);
  if (!actual) throw new Error('la página del TCO no trae ninguna cotización vigente');
  let filas = await upsertSerie(client, 'usdbob_oficial', serie);
  await recalcularDelta(client, 'usdbob_oficial', { minDias: 14, modo: 'pct' });
  await client.query(
    `UPDATE indicadores SET extra_label = 'vs fijo 6,96', extra_valor = $1, extra_tono = 'neg' WHERE codigo = 'usdbob_oficial'`,
    [pctTxt((actual.valor / TC_FIJO - 1) * 100)],
  );

  // Brecha = paralelo ÷ TCO − 1, en cada día que tiene los dos datos.
  const { rows: brechas } = await client.query<Dia>(
    `SELECT to_char(o.fecha, 'YYYY-MM-DD') AS fecha, round((p.valor / o.valor - 1) * 100, 1)::float8 AS valor
       FROM indicador_observaciones o
       JOIN indicador_observaciones p ON p.fecha = o.fecha
      WHERE o.indicador_id = (SELECT id FROM indicadores WHERE codigo = 'usdbob_oficial')
        AND p.indicador_id = (SELECT id FROM indicadores WHERE codigo = 'usdbob_paralelo')
        AND o.fecha >= $1::date
      ORDER BY o.fecha`,
    [INICIO_REGIMEN],
  );
  if (brechas.length) {
    filas += await upsertSerie(client, 'brecha', brechas);
    await recalcularDelta(client, 'brecha', { minDias: 30, modo: 'pp', conFecha: false });
    const brecha = await ultimo(client, 'brecha');
    await client.query(
      `UPDATE indicadores SET extra_label = 'Brecha', extra_valor = $1, extra_tono = 'neutral' WHERE codigo = 'usdbob_paralelo'`,
      [pctTxt(brecha!.valor)],
    );
  }
  return { filas, mensaje: `TCO Bs ${actual.valor.toFixed(2).replace('.', ',')} vigente ${actual.fecha}` };
}
