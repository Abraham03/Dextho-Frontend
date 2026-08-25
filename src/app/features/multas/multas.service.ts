import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { ApiService } from '../../core/api/api.service';
import { GuardarMulta, Multa, ParametrosMultas, RespuestaPaginada } from '../../core/api/modelos';

const RUTA = '/multas';

/**
 * Multas del padron.
 *
 * El listado lo pagina y filtra el SERVIDOR, y llega con el ciudadano incrustado
 * (`with('ciudadano')`), asi que la tabla puede mostrar el nombre sin una segunda
 * peticion.
 *
 * Dos asimetrias de la API que hay que respetar al escribir aqui:
 * - el filtro del listado es **`?ciudadano_id=`** (singular), pero el campo del
 *   cuerpo es **`ciudadanos_id`** (plural, el nombre de la columna heredada);
 * - `?q=` no existe: no se puede buscar una multa por el nombre del ciudadano.
 */
@Injectable({ providedIn: 'root' })
export class MultasService {
  private readonly api = inject(ApiService);

  listar(parametros: ParametrosMultas): Observable<RespuestaPaginada<Multa>> {
    return this.api.listar<Multa>(RUTA, { ...parametros });
  }

  /**
   * El listado completo, ya filtrado y sin paginar, para el Excel. Acepta los
   * mismos filtros que `listar` y responde en UNA peticion: el tope de
   * `per_page` protege el listado interactivo, no la exportacion (§1.7).
   */
  exportar(parametros: ParametrosMultas): Observable<Multa[]> {
    return this.api.listarTodo<Multa>(`${RUTA}/exportar`, { ...parametros });
  }

  crear(datos: GuardarMulta): Observable<Multa> {
    return this.api.crear<Multa>(RUTA, datos);
  }

  actualizar(id: number, datos: Partial<GuardarMulta>): Observable<Multa> {
    return this.api.actualizar<Multa>(`${RUTA}/${id}`, datos);
  }

  /** Baja logica: el servidor pone `activo = false`, la multa no se borra. */
  cancelar(id: number): Observable<void> {
    return this.api.eliminar(`${RUTA}/${id}`);
  }
}
