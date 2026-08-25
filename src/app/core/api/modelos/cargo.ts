import { Ciudadano } from './ciudadano';
import { FechaApi, ParametrosListado } from './comunes';

/** `CargoResource`. El borrado de cargos es fisico, no logico. */
export interface Cargo {
  id: number;
  nombre: string;
  descripcion: string;
  fecha: FechaApi | null;
  ciudadanos_id: number | null;
  ciudadano?: Ciudadano;
}

export interface GuardarCargo {
  nombre: string;
  descripcion: string;
  fecha: FechaApi;
  ciudadanos_id: number;
}

export interface ParametrosCargos extends ParametrosListado {
  ciudadano_id?: number;
}
