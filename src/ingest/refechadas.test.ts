// Titulares reales de 2026.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { claves, consultaAnterior, esSuceso, original, respaldada } from './refechadas.ts';

const t = (titular: string, medio: string, fecha: string) => ({ titular, medio, fecha: new Date(`${fecha}T12:00:00Z`) });
const refechada = t('Gobierno lamenta las dos muertes por los bloqueos y exige la liberación inmediata de carreteras', 'ANF', '2026-12-28');
const mayo = t('Gobierno lamenta las muertes en los bloqueos y exige paso para ambulancias', 'Red Uno', '2026-05-14');

test('nota de mayo repuesta en diciembre: sin respaldo y con original', () => {
  const semana = [refechada, t('Defensoría registró 314 conflictos durante el estado de excepción', 'El Diario', '2026-12-28')];
  assert.ok(esSuceso(refechada.titular));
  assert.equal(respaldada(refechada, semana), false);
  assert.equal(respaldada(refechada, [...semana, { ...refechada, medio: 'Agencia de Noticias Fides' }]), false, 'el titular calcado es la misma nota');
  assert.equal(original(refechada, [mayo]), mayo);
});

test('la búsqueda usa pocas palabras clave y sólo fechas anteriores', () => {
  assert.equal(claves(refechada.titular), 'lamenta muertes bloqueos exige');
  assert.equal(consultaAnterior(refechada), 'lamenta muertes bloqueos exige before:2026-12-18');
});

test('un suceso que cuentan varios medios queda respaldado', () => {
  const a = t('ABC reporta 11 puntos de bloqueo en cuatro departamentos', 'Correo del Sur', '2026-11-30');
  assert.ok(respaldada(a, [a, t('La ABC reporta seis puntos de bloqueo en cuatro departamentos', 'La Razón', '2026-12-02')]));
  assert.equal(respaldada(a, [a, { ...a, titular: 'ABC reporta 11 puntos de bloqueo en el país' }]), false, 'el mismo medio no cuenta');
});

test('no toca análisis económicos ni el fin de los bloqueos', () => {
  assert.equal(esSuceso('Caneb: Bloqueos y falta de diésel restaron $us 1.000 MM a las exportaciones'), false);
  assert.equal(esSuceso('Mapa de transitabilidad ya no registra puntos de bloqueo en el territorio nacional'), false);
  assert.equal(esSuceso('Así cotiza el dólar paralelo en Bolivia la tarde de este lunes 28 de diciembre'), false);
});

test('una nota de la misma semana o de otro año no cuenta como original', () => {
  assert.equal(original(refechada, [{ ...mayo, fecha: new Date('2026-12-25') }, { ...mayo, fecha: new Date('2024-05-14') }]), undefined);
});
