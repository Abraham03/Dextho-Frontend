import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { ApiService } from '../../core/api/api.service';
import {
  ActualizarUsuario,
  CrearUsuario,
  ParametrosUsuarios,
  RespuestaPaginada,
  Usuario,
} from '../../core/api/modelos';

const RUTA = '/usuarios';

/**
 * Usuarios del sistema. Todo el recurso es exclusivo de ADMIN.
 *
 * Particularidades frente a los demas listados:
 * - **No admite ningun filtro.** Ni `?q=` ni `?enabled=`: comprobado contra la
 *   API, los ignora y devuelve todo. Lo unico que acepta es orden por `username`
 *   o `id`.
 * - **Devuelve tambien los deshabilitados**, al reves que ciudadanos, tareas o
 *   multas, donde omitir `?activo=` significa «solo los activos». Aqui conviene:
 *   un usuario deshabilitado tiene que poder volver a habilitarse.
 * - **El hash de la contrasena nunca sale de la API** (`$hidden` en el modelo).
 *   El sistema Java lo mandaba al navegador en una columna oculta de la tabla.
 */
@Injectable({ providedIn: 'root' })
export class UsuariosService {
  private readonly api = inject(ApiService);

  listar(parametros: ParametrosUsuarios): Observable<RespuestaPaginada<Usuario>> {
    return this.api.listar<Usuario>(RUTA, { ...parametros });
  }

  crear(datos: CrearUsuario): Observable<Usuario> {
    return this.api.crear<Usuario>(RUTA, datos);
  }

  /** `password` ausente = no se cambia. Nunca se manda vacia. */
  actualizar(id: number, datos: ActualizarUsuario): Observable<Usuario> {
    return this.api.actualizar<Usuario>(`${RUTA}/${id}`, datos);
  }

  /** Baja logica: pone `enabled = false`. El servidor prohibe hacerlo con uno mismo. */
  deshabilitar(id: number): Observable<void> {
    return this.api.eliminar(`${RUTA}/${id}`);
  }
}
