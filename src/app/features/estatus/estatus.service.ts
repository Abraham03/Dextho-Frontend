import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { ApiService } from '../../core/api/api.service';
import { EstatusCiudadano, GuardarEstatus } from '../../core/api/modelos';

const RUTA = '/estatus';

/**
 * Catalogo de estatus del padron (Activo, Inactivo, Jubilado…).
 *
 * `index` NO esta paginado: son cinco filas y el backend las devuelve todas.
 * La escritura es exclusiva del rol ADMIN; el borrado es fisico y el servidor lo
 * bloquea con un 409 si el estatus tiene ciudadanos asignados.
 */
@Injectable({ providedIn: 'root' })
export class EstatusService {
  private readonly api = inject(ApiService);

  listar(): Observable<EstatusCiudadano[]> {
    return this.api.listarTodo<EstatusCiudadano>(RUTA);
  }

  crear(datos: GuardarEstatus): Observable<EstatusCiudadano> {
    return this.api.crear<EstatusCiudadano>(RUTA, datos);
  }

  actualizar(id: number, datos: Partial<GuardarEstatus>): Observable<EstatusCiudadano> {
    return this.api.actualizar<EstatusCiudadano>(`${RUTA}/${id}`, datos);
  }

  eliminar(id: number): Observable<void> {
    return this.api.eliminar(`${RUTA}/${id}`);
  }
}
