import { Ciudadano } from './ciudadano';
import { FechaApi, ParametrosListado } from './comunes';

export type TipoDocumento = 'Acta' | 'Contrato' | 'Constancia' | 'Identificacion' | 'Otro';

export const TIPOS_DOCUMENTO: readonly TipoDocumento[] = [
  'Acta',
  'Contrato',
  'Constancia',
  'Identificacion',
  'Otro',
] as const;

export type EstadoCompresion = 'pendiente' | 'completada' | 'omitida' | 'fallida';

/**
 * `DocumentoResource`.
 *
 * `ruta`, `ruta_original` y `hash_sha256` nunca salen de la API.
 *
 * `url_archivo` es una URL absoluta, pero exige el header `Authorization`: NO
 * sirve como `src` de un <img> ni de un <embed>. Hay que descargarla con
 * responseType 'blob' y crear un objectURL — y liberarlo despues, que es una de
 * las fugas de memoria del visor actual (PLAN-MIGRACION.md §5, capa 3).
 */
export interface Documento {
  id: number;
  tipo_documento: TipoDocumento;
  /** Nombre visible saneado, generado por el servidor (nunca el del cliente). */
  nombre_documento: string;
  descripcion: string;
  fecha_emitida: FechaApi | null;
  nombre_delegado: string;
  mime_type: string | null;
  tamano_bytes: number | null;
  estado_compresion: EstadoCompresion;
  ciudadanos_id: number | null;
  ciudadano?: Ciudadano;
  url_archivo: string;
}

/** Campos del multipart de `POST /documentos`. No existe `update`. */
export interface SubirDocumento {
  file: File;
  tipo_documento: TipoDocumento;
  descripcion: string;
  fecha_emitida: FechaApi;
  nombre_delegado: string;
  ciudadanos_id: number;
}

export interface ParametrosDocumentos extends ParametrosListado {
  ciudadano_id?: number;
  tipo_documento?: TipoDocumento;
}
