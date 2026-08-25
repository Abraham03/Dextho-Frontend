import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { ApiService } from '../../core/api/api.service';
import { CargoTipo, GuardarCargoTipo } from '../../core/api/modelos';

const RUTA = '/cargos-tipos';

/**
 * Catalogo de cargos.
 *
 * Que cargos existen dejo de ser texto libre en cada nombramiento: son filas que
 * ADMIN edita desde Ajustes. El padron heredado explica por que hacia falta —
 * convivian «Secretarioo», «Tesorero» y «gdsfgfdsgdf».
 *
 * `listar()` lo puede llamar cualquier usuario habilitado: el desplegable del
 * formulario de nombramiento se llena de aqui. Escribir es solo de ADMIN, y el
 * servidor responde 403 si no lo es.
 */
@Injectable({ providedIn: 'root' })
export class CargosTiposService {
  private readonly api = inject(ApiService);

  listar(): Observable<CargoTipo[]> {
    return this.api.listarTodo<CargoTipo>(RUTA);
  }

  crear(datos: GuardarCargoTipo): Observable<CargoTipo> {
    return this.api.crear<CargoTipo>(RUTA, datos);
  }

  actualizar(id: number, datos: Partial<GuardarCargoTipo>): Observable<CargoTipo> {
    return this.api.actualizar<CargoTipo>(`${RUTA}/${id}`, datos);
  }

  /**
   * Solo borra un cargo que nadie ha ocupado. Con nombramientos detras el
   * servidor responde **409**: hay que desactivarlo, no borrarlo, para no perder
   * el historial.
   */
  eliminar(id: number): Observable<void> {
    return this.api.eliminar(`${RUTA}/${id}`);
  }
}
