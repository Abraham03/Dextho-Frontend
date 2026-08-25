import { FechaApi } from './comunes';

/**
 * `EstatusCiudadanoResource`. Catalogo del padron (Activo, Inactivo, Jubilado...).
 * `GET /estatus` NO esta paginado: devuelve `{ data: [...] }` a secas.
 * La escritura es exclusiva del rol ADMIN.
 */
export interface EstatusCiudadano {
  id: number;
  nombre: string;
  descripcion: string;
  fecha_emitida: FechaApi | null;
}

export interface GuardarEstatus {
  nombre: string;
  descripcion: string;
  fecha_emitida: FechaApi;
}
