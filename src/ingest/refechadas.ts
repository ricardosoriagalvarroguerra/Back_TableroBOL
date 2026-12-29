// Notas viejas con fecha nueva. Google News a veces vuelve a publicar una nota de meses
// atrás con la fecha de hoy (el 28-dic-2026 repuso una de mayo: «Gobierno lamenta las dos
// muertes por los bloqueos…»), y el enlace no trae la fecha original. En un suceso de
// conflicto eso informa un hecho que no está pasando.
//
// Un suceso real lo cubren varios medios la misma semana. Se descarta el titular que
//  1) narra un suceso de conflicto,
//  2) no tiene otro medio que cuente lo mismo entre lo leído, y
//  3) se parece mucho a una nota de más de 10 días atrás.

export interface Titular { titular: string; medio: string; fecha: Date }

const CONFLICTO = /bloque|cortes? de (ruta|v[ií]a)|\bparos?\b|huelga|marcha|enfrentamient|protesta|conflicto/i;
const SUCESO = /muert|fallec|herid|v[ií]ctima|puntos? de bloqueo|exige|levanta|instala|liberaci|desbloque|interviene|interven/i;
// «Ya no registra puntos de bloqueo» informa que no hay conflicto: no es el riesgo a evitar.
const FIN = /\bno (se )?(registra|reporta|hay)|\bsin (puntos de )?bloqueo/i;
export const esSuceso = (t: string) => CONFLICTO.test(t) && SUCESO.test(t) && !FIN.test(t);

const VACIAS = new Set(
  ('para como este esta estos estas desde hasta entre sobre tras ante segun tiene tienen sera seran pero porque cuando donde quien contra dice ' +
    'bolivia boliviano boliviana bolivianos bolivianas gobierno pais dias horas semana semanas meses anos lunes martes miercoles jueves viernes sabado domingo').split(' '),
);
const palabras = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().match(/[a-z0-9]+/g) ?? [];
const util = (p: string) => p.length > 3 && !VACIAS.has(p);
/** Raíces de 5 letras de las palabras con contenido. */
const raices = (t: string) => new Set(palabras(t).filter(util).map((p) => p.slice(0, 5)));

/** Raíces compartidas y su proporción sobre el titular más corto. */
export function parecido(a: string, b: string): { comunes: number; prop: number } {
  const [A, B] = [raices(a), raices(b)];
  const comunes = [...A].filter((r) => B.has(r)).length;
  return { comunes, prop: comunes / Math.max(1, Math.min(A.size, B.size)) };
}

/** Primeras `n` palabras con contenido: con el titular entero Google exige todas y no encuentra nada. */
export function claves(t: string, n = 4): string {
  const vistas = new Set<string>();
  const out: string[] = [];
  for (const w of t.match(/[\p{L}\p{N}]+/gu) ?? []) {
    const [p] = palabras(w);
    if (!p || !util(p) || vistas.has(p.slice(0, 5))) continue;
    vistas.add(p.slice(0, 5));
    out.push(w);
  }
  return out.slice(0, n).join(' ');
}

const DIA = 86_400_000;
export const DIAS_VIEJA = 10;

const igual = (a: string, b: string) => palabras(a).join(' ') === palabras(b).join(' ');

/** ¿Otro medio cuenta lo mismo, con otras palabras, entre los titulares leídos? Un titular calcado es la misma nota. */
export const respaldada = (i: Titular, leidos: Titular[]) =>
  leidos.some((o) => {
    if (o.medio === i.medio || igual(o.titular, i.titular)) return false;
    const p = parecido(i.titular, o.titular);
    return p.comunes >= 3 && p.prop >= 0.5;
  });

// Con víctimas basta menos parecido: una muerte en un conflicto la cubren muchos medios, y si
// esta semana no lo hace ninguno, lo probable es que sea vieja.
const VICTIMAS = /muert|fallec/i;

/** Nota de entre 10 días y un año atrás que cuenta casi lo mismo, si la hay. */
export const original = (i: Titular, anteriores: Titular[]) => {
  const [min, prop] = VICTIMAS.test(i.titular) ? [3, 0.4] : [4, 0.6];
  return anteriores.find((o) => {
    const dias = (i.fecha.getTime() - o.fecha.getTime()) / DIA;
    const p = parecido(i.titular, o.titular);
    return dias >= DIAS_VIEJA && dias <= 365 && p.comunes >= min && p.prop >= prop;
  });
};

export const consultaAnterior = (i: Titular) =>
  `${claves(i.titular)} before:${new Date(i.fecha.getTime() - DIAS_VIEJA * DIA).toISOString().slice(0, 10)}`;
