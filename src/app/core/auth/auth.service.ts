import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, firstValueFrom, of, throwError } from 'rxjs';
import { catchError, finalize, map, shareReplay, tap } from 'rxjs/operators';

import {
  RespuestaAutenticacion,
  RespuestaSimple,
  Credenciales,
  Rol,
  Usuario,
} from '../api/modelos';

/** Rutas de autenticacion, relativas al prefijo /api/v1. */
export const RUTAS_AUTH = {
  login: '/auth/login',
  refresh: '/auth/refresh',
  logout: '/auth/logout',
  me: '/auth/me',
} as const;

/**
 * Sesion del usuario.
 *
 * El access token vive UNICAMENTE en un signal, en memoria. Nunca en
 * localStorage ni en sessionStorage: es la decision de seguridad central del
 * plan (§4.1). Con el token en memoria, un XSS solo alcanza la pestana activa;
 * el refresh token va en una cookie httpOnly que JavaScript no puede leer, asi
 * que ni siquiera puede renovar la sesion robada.
 *
 * Consecuencia asumida: al recargar la pagina el token se pierde, y por eso
 * `restaurarSesion()` intenta un refresh silencioso al arrancar.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);

  private readonly accessToken = signal<string | null>(null);
  private readonly usuarioActual = signal<Usuario | null>(null);

  /** Refresh en vuelo, compartido para no lanzar varios a la vez. */
  private refrescoEnCurso: Observable<string> | null = null;

  readonly usuario = this.usuarioActual.asReadonly();
  readonly estaAutenticado = computed(() => this.accessToken() !== null);
  readonly roles = computed<Rol[]>(() => this.usuarioActual()?.roles ?? []);
  readonly esAdmin = computed(() => this.roles().includes('ADMIN'));

  /** Lo lee el interceptor para poner el header Authorization. */
  token(): string | null {
    return this.accessToken();
  }

  tieneRol(rol: Rol): boolean {
    return this.roles().includes(rol);
  }

  login(credenciales: Credenciales): Observable<Usuario> {
    return this.http
      .post<RespuestaAutenticacion>(RUTAS_AUTH.login, credenciales)
      .pipe(map((respuesta) => this.aplicarSesion(respuesta)));
  }

  /**
   * Renueva el access token con la cookie httpOnly.
   *
   * Single-flight: si ya hay un refresh en vuelo, devuelve el mismo observable
   * en lugar de lanzar otro. Sin esto, varias peticiones que reciben 401 a la
   * vez dispararian refrescos en paralelo y, como el backend rota la cookie y
   * mete la anterior en la denylist, todos menos uno fallarian y cerrarian la
   * sesion del usuario sin motivo.
   */
  refrescar(): Observable<string> {
    if (this.refrescoEnCurso) return this.refrescoEnCurso;

    this.refrescoEnCurso = this.http.post<RespuestaAutenticacion>(RUTAS_AUTH.refresh, null).pipe(
      tap((respuesta) => this.aplicarSesion(respuesta)),
      map((respuesta) => respuesta.access_token),
      catchError((error: unknown) => {
        this.limpiarSesion();
        return throwError(() => error);
      }),
      finalize(() => (this.refrescoEnCurso = null)),
      shareReplay({ bufferSize: 1, refCount: false }),
    );

    return this.refrescoEnCurso;
  }

  /** Refresca los datos del usuario. */
  cargarUsuario(): Observable<Usuario> {
    return this.http.get<RespuestaSimple<Usuario>>(RUTAS_AUTH.me).pipe(
      map((respuesta) => respuesta.data),
      tap((usuario) => this.usuarioActual.set(usuario)),
    );
  }

  /**
   * El logout no exige autenticacion en el backend y siempre responde 200, asi
   * que la sesion local se limpia pase lo que pase: si el servidor no responde,
   * el usuario igualmente debe quedar fuera en este navegador.
   */
  logout(): Observable<void> {
    return this.http.post<void>(RUTAS_AUTH.logout, null).pipe(
      catchError(() => of(void 0)),
      tap(() => this.limpiarSesion()),
      map(() => void 0),
    );
  }

  /**
   * Se ejecuta al arrancar la aplicacion (provideAppInitializer). Intenta
   * recuperar la sesion con la cookie de refresco.
   *
   * Si falla NO redirige a ningun sitio: simplemente se arranca sin sesion y
   * los guards deciden. Redirigir aqui provocaria un bucle en /login.
   */
  restaurarSesion(): Promise<void> {
    return firstValueFrom(
      this.refrescar().pipe(
        map(() => void 0),
        catchError(() => of(void 0)),
      ),
    );
  }

  limpiarSesion(): void {
    this.accessToken.set(null);
    this.usuarioActual.set(null);
    void borrarCacheDeConsulta();
  }

  private aplicarSesion(respuesta: RespuestaAutenticacion): Usuario {
    this.accessToken.set(respuesta.access_token);
    // login, refresh y /auth/me devuelven el usuario bajo `data`.
    this.usuarioActual.set(respuesta.data);
    return respuesta.data;
  }
}

/**
 * Borra del disco las respuestas de la API que el service worker guardó para la
 * consulta offline.
 *
 * Es la contrapartida del modo offline: para poder consultar el padrón sin red,
 * el service worker escribe en disco 392 nombres con sus domicilios y teléfonos.
 * Al cerrar sesión eso tiene que desaparecer, o el siguiente que use la PC
 * —incluso sin poder entrar al sistema— tendría los datos personales del pueblo
 * en la caché del navegador.
 *
 * El token vive solo en memoria y el refresh en una cookie httpOnly que el
 * logout borra en el servidor; esta es la tercera pieza. Solo toca las cachés
 * `:data:` de `ngsw`, no las del código de la aplicación: borrar esas obligaría
 * a descargar todo otra vez en el próximo inicio de sesión.
 */
async function borrarCacheDeConsulta(): Promise<void> {
  if (typeof caches === 'undefined') return;

  try {
    const nombres = await caches.keys();
    await Promise.all(
      nombres.filter((nombre) => nombre.includes(':data:')).map((nombre) => caches.delete(nombre)),
    );
  } catch {
    // Si el navegador no deja tocar la Cache API, no hay nada que hacer aqui:
    // el cierre de sesion no puede fallar por esto.
  }
}
