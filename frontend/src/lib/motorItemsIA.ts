import { normalizarEntradaMonetaria } from './formatMoney';
import type { TipoMovimiento } from '../services/api';

function aCentavosDecimal(decimalStr: string): bigint {
  const limpio = decimalStr.trim();
  const match = /^(-)?(\d+)(?:\.(\d{1,2}))?$/.exec(limpio);
  if (!match) return 0n;

  const negativo = Boolean(match[1]);
  const enteros = BigInt(match[2] ?? '0');
  const dec = BigInt((match[3] ?? '00').padEnd(2, '0'));
  const total = enteros * 100n + dec;
  return negativo ? -total : total;
}

function centavosADecimal(centavos: bigint): string {
  const negativo = centavos < 0n;
  const abs = negativo ? -centavos : centavos;
  const enteros = abs / 100n;
  const dec = (abs % 100n).toString().padStart(2, '0');
  return `${negativo ? '-' : ''}${enteros}.${dec}`;
}

/**
 * Calcula subtotal exacto (cantidad × precio_unitario) usando aritmética entera BigInt
 * (cero punto flotante binario · RNF-01).
 */
export function calcularSubtotalItem(
  cantidadTexto: string,
  precioUnitarioTexto: string,
): string | null {
  const cantLimpia = cantidadTexto.trim().replace(',', '.');
  const matchCant = /^(\d+)(?:\.(\d{1,3}))?$/.exec(cantLimpia);
  if (!matchCant) return null;

  const entCant = BigInt(matchCant[1] ?? '0');
  const decCant = BigInt((matchCant[2] ?? '000').padEnd(3, '0'));
  const cantidadMilesimas = entCant * 1000n + decCant;
  if (cantidadMilesimas <= 0n) return null;

  const precioDecimal = normalizarEntradaMonetaria(precioUnitarioTexto);
  if (!precioDecimal || precioDecimal.startsWith('-')) return null;

  const precioCentavos = aCentavosDecimal(precioDecimal);
  const raw = precioCentavos * cantidadMilesimas;
  const subtotalCentavos = (raw + 500n) / 1000n;

  return centavosADecimal(subtotalCentavos);
}

export function sumarDecimalesExactos(montos: string[]): string {
  let total = 0n;
  for (const m of montos) {
    const normalizado = normalizarEntradaMonetaria(m);
    if (!normalizado) continue;
    total += aCentavosDecimal(normalizado);
  }
  return centavosADecimal(total);
}

export function diferenciaDecimalExacta(a: string, b: string): string {
  const centA = aCentavosDecimal(normalizarEntradaMonetaria(a) ?? '0.00');
  const centB = aCentavosDecimal(normalizarEntradaMonetaria(b) ?? '0.00');
  const diff = centA >= centB ? centA - centB : centB - centA;
  return centavosADecimal(diff);
}

const MAX_CONCEPTO_LEN = 280;

export function resumirConceptoDesdeItems(
  tipo: TipoMovimiento,
  items: Array<{ descripcion: string; cantidadTexto: string }>,
  prefijoExtra?: string,
): string {
  const base =
    prefijoExtra?.trim() || (tipo === 'INGRESO' ? 'Venta' : 'Compra / Egreso');
  if (items.length === 0) return base;

  const encabezado = `${base} (${items.length} ${items.length === 1 ? 'ítem' : 'ítems'}): `;
  const etiquetas = items.map((it) => {
    const desc = it.descripcion.trim() || 'Producto';
    const cant = it.cantidadTexto.trim();
    return cant && cant !== '1' ? `${cant}x ${desc}` : desc;
  });

  const incluidas: string[] = [];
  for (let i = 0; i < etiquetas.length; i += 1) {
    const etiqueta = etiquetas[i]!;
    const restantes = etiquetas.length - (i + 1);
    const sufijo = restantes > 0 ? `, ... (+${restantes} más)` : '';
    const candidato = encabezado + [...incluidas, etiqueta].join(', ') + sufijo;
    if (candidato.length <= MAX_CONCEPTO_LEN) {
      incluidas.push(etiqueta);
    } else {
      break;
    }
  }

  if (incluidas.length === 0) {
    const primera = etiquetas[0]!;
    const maxDesc = Math.max(10, MAX_CONCEPTO_LEN - encabezado.length - 3);
    return `${encabezado}${primera.slice(0, maxDesc)}...`.slice(
      0,
      MAX_CONCEPTO_LEN,
    );
  }

  const sobran = etiquetas.length - incluidas.length;
  return (
    sobran > 0
      ? `${encabezado}${incluidas.join(', ')}, ... (+${sobran} más)`
      : `${encabezado}${incluidas.join(', ')}`
  ).slice(0, MAX_CONCEPTO_LEN);
}
