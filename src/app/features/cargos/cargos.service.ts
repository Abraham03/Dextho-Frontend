import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { ApiService } from '../../core/api/api.service';
import { Cargo, GuardarCargo, ParametrosCargos, RespuestaPaginada } from '../../core/api/modelos';

const RUTA = '/cargos';

/**
 * Cargos del padron (nombramientos: delegado, tesorero, comite…).
 *
 * El listado lo pagina el servidor y llega con el ciudadano incrustado. Solo
 * admite un filtro, `?ciudadano_id=`; no hay `?q=` ni bandera de situacion.
 *
 * **El borrado es FISICO.** `cargos` no tiene columna `activo` en el esquema
 * heredado y un cargo es un hecho puntual, no un estado: `DELETE` borra la fila.
 * Es el unico borrado irreversible que toca el frontend junto al de estatus, y
 * la pantalla debe decirlo antes de hacerlo.
 */
@Injectable({ providedIn: 'root' })
export class CargosService {
  private readonly api = inject(ApiService);

  listar(parametros: ParametrosCargos): Observable<RespuestaPaginada<Cargo>> {
    return this.api.listar<Cargo>(RUTA, { ...parametros });
  }

  /**
   * El listado completo, ya filtrado y sin paginar, para el Excel. Acepta los
   * mismos filtros que `listar` y responde en UNA peticion: el tope de
   * `per_page` protege el listado interactivo, no la exportacion (§1.7).
   */
  exportar(parametros: ParametrosCargos): Observable<Cargo[]> {
    return this.api.listarTodo<Cargo>(`${RUTA}/exportar`, { ...parametros });
  }

  crear(datos: GuardarCargo): Observable<Cargo> {
    return this.api.crear<Cargo>(RUTA, datos);
  }

  actualizar(id: number, datos: Partial<GuardarCargo>): Observable<Cargo> {
    return this.api.actualizar<Cargo>(`${RUTA}/${id}`, datos);
  }

  /** Borrado FISICO: la fila desaparece y no hay vuelta atras. */
  eliminar(id: number): Observable<void> {
    return this.api.eliminar(`${RUTA}/${id}`);
  }
}
