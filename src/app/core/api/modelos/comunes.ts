/**
 * Formas de respuesta comunes de la API.
 *
 * El backend usa el serializador por defecto de Laravel: un recurso individual
 * llega envuelto en `data`, y los listados paginados en `data` + `links` +
 * `meta`. Verificado contra tests/Feature del backend.
 */

/** Fecha en formato `YYYY-MM-DD`. La API nunca devuelve ISO con hora. */
export type FechaApi = string;

/** Un recurso individual: `{ "data": { ... } }`. */
export interface RespuestaSimple<T> {
  data: T;
}

/**
 * Listado NO paginado. Hoy solo `GET /estatus` responde asi: es un catalogo de
 * 5 filas y el backend lo devuelve entero, sin `links` ni `meta`.
 */
export interface RespuestaLista<T> {
  data: T[];
}

export interface EnlacePaginacion {
  url: string | null;
  label: string;
  active: boolean;
}

export interface MetaPaginacion {
  current_page: number;
  from: number | null;
  last_page: number;
  links: EnlacePaginacion[];
  path: string;
  per_page: number;
  to: number | null;
  total: number;
}

/** Listado paginado estandar de Laravel. */
export interface RespuestaPaginada<T> {
  data: T[];
  links: {
    first: string | null;
    last: string | null;
    prev: string | null;
    next: string | null;
  };
  meta: MetaPaginacion;
}

/**
 * Parametros aceptados por todos los listados.
 *
 * `sort` admite el prefijo `-` para orden descendente (`-fecha_emitida`) y solo
 * acepta columnas de una lista blanca por recurso; una columna fuera de ella
 * responde 422 con `errors.sort` (§1.1).
 *
 * OJO: el backend rechaza con 422 cualquier parametro que no conozca, asi que
 * no se puede colar uno de mas "por si acaso".
 */
export interface ParametrosListado {
  page?: number;
  /** Tope duro de 200 en el servidor; por defecto 25. */
  per_page?: number;
  sort?: string;
  /** Busqueda por texto. Cada recurso decide en que campos busca. */
  q?: string;
}

/**
 * Cuerpo de un 422. Las claves de `errors` son exactamente los nombres de campo
 * del FormRequest, asi que se pueden volcar sobre los controles del formulario
 * sin traducir nada: los mensajes ya vienen en espanol desde lang/es.
 */
export interface ErroresValidacion {
  message: string;
  errors: Record<string, string[]>;
}

/** Cuerpo de cualquier otro error de la API (401, 403, 404, 409, 429). */
export interface ErrorApi {
  message: string;
}
