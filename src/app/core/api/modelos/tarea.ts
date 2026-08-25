import { FechaApi, ParametrosListado } from './comunes';

/**
 * En Tarea el campo se llama `situacion` y es una CADENA de un enum cerrado. Se
 * renombro en el backend (§1.9) justo para que no chocara con el `estatus` de
 * Ciudadano, que es un objeto EstatusCiudadano: mismo nombre, tipos distintos.
 * La columna de la BD heredada sigue llamandose `estatus`.
 */
export type SituacionTarea = 'Pendiente' | 'En proceso' | 'Completada';
export type PrioridadTarea = 'Baja' | 'Media' | 'Alta';

export const SITUACIONES_TAREA: readonly SituacionTarea[] = [
  'Pendiente',
  'En proceso',
  'Completada',
] as const;

export const PRIORIDADES_TAREA: readonly PrioridadTarea[] = ['Baja', 'Media', 'Alta'] as const;

/** `TareaResource`. */
export interface Tarea {
  id: number;
  nombre: string;
  descripcion: string;
  situacion: SituacionTarea;
  prioridad: PrioridadTarea;
  fecha_creado: FechaApi | null;
  activo: boolean;
}

/** En `store`, el servidor pone `fecha_creado` = hoy y `activo` = true si faltan. */
export interface GuardarTarea {
  nombre: string;
  descripcion: string;
  situacion: SituacionTarea;
  prioridad: PrioridadTarea;
  fecha_creado?: FechaApi;
  activo?: boolean;
}

export interface ParametrosTareas extends ParametrosListado {
  situacion?: SituacionTarea;
  prioridad?: PrioridadTarea;
  activo?: 0 | 1;
}
