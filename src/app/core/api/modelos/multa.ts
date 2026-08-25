import { Ciudadano } from './ciudadano';
import { FechaApi, ParametrosListado } from './comunes';

/**
 * `MultaResource`. `monto` llega como numero (el modelo lo castea a decimal:2).
 *
 * `pagado` y `activo` son booleanos de verdad gracias al ALTER de bit(1) a
 * tinyint(1) descrito en PLAN-MIGRACION.md §6.2: sin el, PDO devolvia un byte
 * binario y `(bool)"\x00"` da `true` en PHP, marcando como pagadas multas que
 * no lo estaban.
 */
export interface Multa {
  id: number;
  descripcion: string;
  monto: number;
  pagado: boolean;
  activo: boolean | null;
  fecha_emitida: FechaApi | null;
  fecha_limite: FechaApi | null;
  fecha_pagada: FechaApi | null;
  ciudadanos_id: number | null;
  ciudadano?: Ciudadano;
}

/**
 * Cuerpo de `POST/PUT /multas`. En `store` el servidor fuerza `pagado=false` y
 * `activo=true`. Al marcar `pagado=true` sin fecha, fija `fecha_pagada` a hoy;
 * al marcar `pagado=false` la pone a null.
 */
export interface GuardarMulta {
  descripcion: string;
  monto: number;
  fecha_emitida: FechaApi;
  fecha_limite: FechaApi;
  fecha_pagada?: FechaApi | null;
  pagado?: boolean;
  activo?: boolean;
  ciudadanos_id: number;
}

export interface ParametrosMultas extends ParametrosListado {
  ciudadano_id?: number;
  pagado?: 0 | 1;
  activo?: 0 | 1;
}
