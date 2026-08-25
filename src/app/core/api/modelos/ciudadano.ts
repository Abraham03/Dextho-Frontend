import { FechaApi, ParametrosListado } from './comunes';
import { EstatusCiudadano } from './estatus';

/**
 * `CiudadanoResource`.
 *
 * Campos opcionales y por que lo son:
 * - `estatus`: solo si la relacion viene cargada (`whenLoaded`). El backend la
 *   carga en index, show, store y update, pero el tipo no debe darlo por hecho.
 * - `multas_adeudadas` y `total_adeudado`: SOLO existen en `index`, calculados
 *   con withCount/withSum. En `show` no vienen.
 *
 * `vive_pueblo` llega ya traducido a booleano; en la base de datos heredada se
 * guarda como la cadena 'Si'/'No'.
 */
export interface Ciudadano {
  id: number;
  nombre: string;
  apellido_p: string;
  apellido_m: string | null;
  /** Accessor del backend: nombre + apellidos ya concatenados y recortados. */
  nombre_completo: string;
  fecha_nacimiento: FechaApi | null;
  fecha_ingreso: FechaApi | null;
  grupo: number;
  vive_pueblo: boolean;
  representante: string;
  curp: string | null;
  telefono: string | null;
  domicilio: string | null;
  activo: boolean;
  id_status: number | null;
  estatus?: EstatusCiudadano;
  multas_adeudadas?: number;
  total_adeudado?: number;
}

/** Cuerpo de `POST /ciudadanos`. */
export interface GuardarCiudadano {
  nombre: string;
  apellido_p: string;
  apellido_m?: string | null;
  fecha_nacimiento?: FechaApi | null;
  fecha_ingreso?: FechaApi | null;
  grupo: number;
  vive_pueblo: boolean;
  representante: string;
  id_status: number;
  curp?: string | null;
  telefono?: string | null;
  domicilio?: string | null;
  activo?: boolean;
}



/**
 * Formato del documento. Hoy solo Word: la delegacion revisa y ajusta la
 * constancia antes de imprimirla y firmarla, asi que un PDF cerrado estorbaba.
 * El backend lo resuelve con un renderizador por formato, de modo que sumar
 * otro no cambia esta pantalla.
 */
export type FormatoConstancia = 'docx';

/**
 * Un dato que la constancia pide al emitirse porque no esta en el padron: el
 * oficio y el ingreso de una constancia de ingresos, el predio de una de
 * posesion. Cada uno es un marcador de su plantilla.
 */
export interface CampoConstancia {
  clave: string;
  etiqueta: string;
  tipo: 'texto' | 'numero' | 'fecha';
  requerido: boolean;
}

/**
 * Lo que el servidor responde en `GET /ciudadanos/{id}/constancias`: que puede
 * recibir HOY este ciudadano y por que no lo demas.
 *
 * Las reglas —sin domicilio no hay radicacion, con multas pendientes no hay no
 * adeudo— viven SOLO en el backend. La pantalla las muestra, no las repite: si
 * las duplicara, cambiar una regla exigiria tocar los dos lados y el dia que se
 * olvidara uno, el delegado veria un boton activo que responde 409.
 */
export interface ConstanciaDisponible {
  clave: string;
  titulo: string;
  disponible: boolean;
  /** Por que no se puede emitir. `null` cuando si se puede. */
  motivo: string | null;
  campos: CampoConstancia[];
  /** Deja un recuadro para pegar la fotografia (constancia de identidad). */
  con_fotografia: boolean;
}

export interface CatalogoConstancias {
  data: ConstanciaDisponible[];
  formatos: FormatoConstancia[];
}

export interface ParametrosCiudadanos extends ParametrosListado {
  grupo?: number;
  /**
   * Id del estatus. El backend retiro `?estatus=` por nombre (§1.9): se rompia
   * en cuanto alguien renombrara un estatus.
   */
  id_status?: number;
  /** Sin este parametro el backend devuelve solo los activos. */
  activo?: 0 | 1;
}
