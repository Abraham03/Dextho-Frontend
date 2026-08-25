import { Ciudadano } from './ciudadano';
import { FechaApi, ParametrosListado } from './comunes';

/**
 * `CargoResource`. Un nombramiento: quien ocupo que cargo y desde cuando.
 *
 * `nombre` y `descripcion` son la INSTANTANEA del momento del nombramiento, no
 * un reflejo del catalogo: renombrar un cargo en Ajustes no reescribe un
 * nombramiento de 2018. `tipo_cargo_id` dice de que cargo se trata.
 *
 * El borrado de cargos es fisico, no logico.
 */
export interface Cargo {
  id: number;
  tipo_cargo_id: number | null;
  nombre: string;
  descripcion: string;
  fecha: FechaApi | null;
  ciudadanos_id: number | null;
  ciudadano?: Ciudadano;
}

/**
 * `nombre` no viaja: lo pone el servidor desde el catalogo. Mandarlo no da
 * error, simplemente se ignora.
 */
export interface GuardarCargo {
  tipo_cargo_id: number;
  descripcion: string;
  fecha: FechaApi;
  ciudadanos_id: number;
}

export interface ParametrosCargos extends ParametrosListado {
  ciudadano_id?: number;
  tipo_cargo_id?: number;
}
