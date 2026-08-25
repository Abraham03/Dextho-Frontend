import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

import { RespuestaLista, RespuestaPaginada, RespuestaSimple } from './modelos';

/**
 * Cliente unico de la API.
 *
 * Las URLs que se le pasan son relativas al prefijo /api/v1: el interceptor las
 * completa con la del entorno. Aqui solo vive la forma de las respuestas y la
 * construccion de los query params.
 */
@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);

  /** Listado paginado: devuelve la respuesta completa, con `meta` para el paginador. */
  listar<T>(ruta: string, parametros?: Record<string, unknown>): Observable<RespuestaPaginada<T>> {
    return this.http.get<RespuestaPaginada<T>>(ruta, { params: aParams(parametros) });
  }

  /** Listado sin paginar (hoy solo el catalogo de estatus). Desenvuelve `data`. */
  listarTodo<T>(ruta: string, parametros?: Record<string, unknown>): Observable<T[]> {
    return this.http
      .get<RespuestaLista<T>>(ruta, { params: aParams(parametros) })
      .pipe(map((r) => r.data));
  }

  /**
   * Respuesta que NO se desenvuelve: la usa el catalogo de constancias, que
   * ademas de `data` trae los formatos disponibles.
   */
  obtenerCrudo<T>(ruta: string, parametros?: Record<string, unknown>): Observable<T> {
    return this.http.get<T>(ruta, { params: aParams(parametros) });
  }

  /** Recurso individual. Desenvuelve `data`. */
  obtener<T>(ruta: string, parametros?: Record<string, unknown>): Observable<T> {
    return this.http
      .get<RespuestaSimple<T>>(ruta, { params: aParams(parametros) })
      .pipe(map((r) => r.data));
  }

  crear<T>(ruta: string, cuerpo: unknown): Observable<T> {
    return this.http.post<RespuestaSimple<T>>(ruta, cuerpo).pipe(map((r) => r.data));
  }

  actualizar<T>(ruta: string, cuerpo: unknown): Observable<T> {
    return this.http.put<RespuestaSimple<T>>(ruta, cuerpo).pipe(map((r) => r.data));
  }

  /**
   * Binario de un endpoint autorizado. Hoy solo el archivo de un documento:
   * vive fuera de `public/` y exige el Bearer, asi que no se puede enlazar
   * directamente desde un `src`.
   */
  descargar(ruta: string): Observable<Blob> {
    return this.http.get(ruta, { responseType: 'blob' });
  }

  /** Todos los `destroy` responden 204 sin cuerpo. */
  eliminar(ruta: string): Observable<void> {
    return this.http.delete<void>(ruta);
  }
}

/**
 * Convierte un objeto plano en HttpParams omitiendo null, undefined y cadenas
 * vacias, para no enviar `?q=&grupo=` y que el backend intente filtrar por vacio.
 */
function aParams(parametros?: Record<string, unknown>): HttpParams {
  let params = new HttpParams();
  if (!parametros) return params;

  for (const [clave, valor] of Object.entries(parametros)) {
    if (valor === null || valor === undefined || valor === '') continue;
    params = params.set(clave, String(valor));
  }
  return params;
}
