import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { ApiService } from '../../core/api/api.service';
import { GuardarTarea, ParametrosTareas, RespuestaPaginada, Tarea } from '../../core/api/modelos';

const RUTA = '/tareas';

/**
 * Tareas de la delegacion.
 *
 * Como ciudadanos, el listado lo pagina y filtra el SERVIDOR. A diferencia de
 * ciudadanos, la API **no admite `?q=`**: aqui no hay busqueda por texto, solo
 * los filtros de estatus, prioridad y situacion.
 */
@Injectable({ providedIn: 'root' })
export class TareasService {
  private readonly api = inject(ApiService);

  listar(parametros: ParametrosTareas): Observable<RespuestaPaginada<Tarea>> {
    return this.api.listar<Tarea>(RUTA, { ...parametros });
  }

  /**
   * El listado completo, ya filtrado y sin paginar, para el Excel. Acepta los
   * mismos filtros que `listar` y responde en UNA peticion: el tope de
   * `per_page` protege el listado interactivo, no la exportacion (§1.7).
   */
  exportar(parametros: ParametrosTareas): Observable<Tarea[]> {
    return this.api.listarTodo<Tarea>(`${RUTA}/exportar`, { ...parametros });
  }

  crear(datos: GuardarTarea): Observable<Tarea> {
    return this.api.crear<Tarea>(RUTA, datos);
  }

  actualizar(id: number, datos: Partial<GuardarTarea>): Observable<Tarea> {
    return this.api.actualizar<Tarea>(`${RUTA}/${id}`, datos);
  }

  /** Baja logica: el servidor pone `activo = false`, la tarea no se borra. */
  archivar(id: number): Observable<void> {
    return this.api.eliminar(`${RUTA}/${id}`);
  }
}
