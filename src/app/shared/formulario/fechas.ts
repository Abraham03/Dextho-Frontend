/**
 * Conversión de fechas entre la API y los formularios.
 *
 * Dos reglas que hay que respetar en TODA la aplicación:
 *
 * 1. **Nunca `new Date('YYYY-MM-DD')`.** El constructor interpreta esa cadena
 *    como UTC y, al mostrarla en `America/Mexico_City` (UTC-6), la fecha
 *    retrocede un día. Falsearía fechas de nacimiento e ingreso del padrón.
 *
 * 2. **Nunca una fecha con hora en un control de solo fecha.** El
 *    `p-datepicker` de PrimeNG 21, configurado sin hora, deja el campo VACÍO si
 *    recibe un `Date` con hora — el control guarda el valor pero el usuario no
 *    ve nada y acaba guardando una fecha que nunca leyó. Verificado: con
 *    `new Date()` el input queda en blanco; con la misma fecha a medianoche
 *    muestra `17/08/2026`.
 */

/** `'YYYY-MM-DD'` de la API a `Date` local a medianoche. */
export function aFechaLocal(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const partes = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!partes) return null;
  return new Date(Number(partes[1]), Number(partes[2]) - 1, Number(partes[3]));
}

/** `Date` local a `'YYYY-MM-DD'` para la API, sin pasar por UTC. */
export function aIsoLocal(fecha: Date): string {
  const dosDigitos = (n: number) => String(n).padStart(2, '0');
  return `${fecha.getFullYear()}-${dosDigitos(fecha.getMonth() + 1)}-${dosDigitos(fecha.getDate())}`;
}

/** Hoy, a medianoche. Es lo que debe llegar a un control de solo fecha. */
export function hoySinHora(): Date {
  const ahora = new Date();
  return new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate());
}

/** Quita la hora de una fecha cualquiera, conservando el día local. */
export function sinHora(fecha: Date): Date {
  return new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate());
}

/**
 * Anios CUMPLIDOS entre dos fechas, o `null` si la primera es posterior.
 *
 * No basta con restar los anios: quien ingreso en diciembre de 2020 no lleva
 * cinco anios en agosto de 2025, lleva cuatro. Se compara tambien mes y dia,
 * igual que se calcula una edad.
 *
 * Las dos fechas deben venir a medianoche local (`aFechaLocal`, `hoySinHora`):
 * comparar una fecha del padron contra un `new Date()` con hora haria que el
 * aniversario "no llegara" hasta la medianoche siguiente.
 */
export function aniosCumplidos(desde: Date, hasta: Date = hoySinHora()): number | null {
  if (desde.getTime() > hasta.getTime()) return null;

  const cumplidoEsteAnio =
    hasta.getMonth() > desde.getMonth() ||
    (hasta.getMonth() === desde.getMonth() && hasta.getDate() >= desde.getDate());

  return hasta.getFullYear() - desde.getFullYear() - (cumplidoEsteAnio ? 0 : 1);
}
