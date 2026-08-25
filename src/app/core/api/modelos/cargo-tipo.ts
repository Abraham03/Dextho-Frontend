import { ParametrosListado } from './comunes';

/**
 * `CargoTipoResource`. Un cargo del catalogo: delegado, tesorero, comite…
 *
 * Que cargos existen es un DATO: se agregan desde Ajustes, sin desplegar. El
 * desplegable del formulario de nombramiento se llena de aqui.
 */
export interface CargoTipo {
  id: number;
  nombre: string;
  descripcion: string;
  orden: number;
  activo: boolean;

  /**
   * Cuantos nombramientos lo usan. Solo llega en el listado, y sirve para
   * ofrecer «desactivar» en vez de intentar borrar y chocar con un 409: el
   * servidor no borra un cargo que alguien ha ocupado.
   */
  nombramientos?: number;
}

export interface GuardarCargoTipo {
  nombre: string;
  descripcion: string;
  orden?: number;
  activo?: boolean;
}

export type ParametrosCargosTipos = ParametrosListado;
