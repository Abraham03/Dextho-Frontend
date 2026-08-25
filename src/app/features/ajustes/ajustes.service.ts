import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { ApiService } from '../../core/api/api.service';
import { AjustesDelegacion, GuardarAjustes, RespuestaSimple } from '../../core/api/modelos';

const RUTA = '/ajustes';

/**
 * Ajustes de la delegacion: la sede, quien firma y el texto de las constancias.
 *
 * Viven en la base y no en el `.env` del servidor a proposito: los edita la
 * delegacion, no un programador. Cambiar de delegado no puede exigir un
 * despliegue (§2.1 de HALLAZGOS-BACKEND.md).
 */
@Injectable({ providedIn: 'root' })
export class AjustesService {
  private readonly api = inject(ApiService);
  private readonly http = inject(HttpClient);

  obtener(): Observable<AjustesDelegacion> {
    return this.api.obtener<AjustesDelegacion>(RUTA);
  }

  guardar(datos: GuardarAjustes): Observable<AjustesDelegacion> {
    return this.api.actualizar<AjustesDelegacion>(RUTA, datos);
  }

  /** Marcadores que el backend acepta en los textos. */
  marcadores(): Observable<string[]> {
    return this.api.listarTodo<string>(`${RUTA}/marcadores`);
  }

  /**
   * El escudo se sirve por un endpoint autorizado —vive fuera de public/—, asi
   * que se pide como blob y se pinta desde memoria.
   */
  escudo(): Observable<Blob> {
    return this.api.descargar(`${RUTA}/escudo`);
  }

  subirEscudo(archivo: File): Observable<AjustesDelegacion> {
    const cuerpo = new FormData();
    cuerpo.append('file', archivo);

    return this.http
      .post<RespuestaSimple<AjustesDelegacion>>(`${RUTA}/escudo`, cuerpo)
      .pipe(map((r) => r.data));
  }

  eliminarEscudo(): Observable<void> {
    return this.api.eliminar(`${RUTA}/escudo`);
  }
}
