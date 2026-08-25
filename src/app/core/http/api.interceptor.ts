import {
  HttpErrorResponse,
  HttpEvent,
  HttpHandlerFn,
  HttpInterceptorFn,
  HttpRequest,
} from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, throwError } from 'rxjs';
import { catchError, switchMap, tap } from 'rxjs/operators';

import { environment } from '../../../environments/environment';
import { RUTAS_AUTH, AuthService } from '../auth/auth.service';
import { ConexionService } from '../ui/conexion.service';
import { NotificacionesService } from '../ui/notificaciones.service';

/**
 * UN SOLO interceptor para token, renovacion y errores, como exige el plan
 * (§3.2). Todo lo transversal del HTTP pasa por aqui.
 */
export const apiInterceptor: HttpInterceptorFn = (peticion, siguiente) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const avisos = inject(NotificacionesService);
  const conexion = inject(ConexionService);

  const original = prepararPeticion(peticion, auth);

  return siguiente(original).pipe(
    // Cualquier respuesta del servidor prueba que hay red. Es aqui donde se
    // entera la aplicacion de que volvio la conexion.
    tap(() => conexion.reportarRespuesta()),
    catchError((error: unknown) => {
      if (!(error instanceof HttpErrorResponse)) return throwError(() => error);

      /**
       * `status: 0` = la peticion no llego a salir. Es la unica prueba fiable de
       * que no hay red: `navigator.onLine` sigue diciendo `true` con el wifi
       * conectado a un router sin internet, y con eso la aplicacion dejaba
       * rellenar formularios que no podian guardarse.
       */
      if (error.status === 0) {
        conexion.reportarFalloDeRed();
      } else {
        conexion.reportarRespuesta();
      }

      if (error.status === 401 && debeIntentarRenovar(original)) {
        return renovarYReintentar(original, siguiente, auth, router, avisos);
      }

      notificar(error, original, avisos);
      return throwError(() => error);
    }),
  );
};

/**
 * Completa la URL, adjunta el Bearer y activa las credenciales donde toca.
 *
 * `withCredentials` se limita a /auth/*: la cookie de refresco tiene
 * path=/api/v1/auth y no viajaria a ninguna otra ruta de todos modos. Enviarla
 * en cada peticion solo ampliaria la superficie sin ganar nada.
 */
function prepararPeticion(peticion: HttpRequest<unknown>, auth: AuthService): HttpRequest<unknown> {
  const esAbsoluta = /^https?:\/\//i.test(peticion.url);
  const url = esAbsoluta ? peticion.url : `${environment.apiUrl}${peticion.url}`;

  const cabeceras: Record<string, string> = {};
  const token = auth.token();
  if (token && !esRutaSinToken(peticion.url)) {
    cabeceras['Authorization'] = `Bearer ${token}`;
  }

  return peticion.clone({
    url,
    setHeaders: cabeceras,
    withCredentials: esRutaDeAuth(peticion.url),
  });
}

/** login y refresh no llevan Bearer: uno no lo tiene todavia y el otro se autentica con la cookie. */
function esRutaSinToken(url: string): boolean {
  return url.includes(RUTAS_AUTH.login) || url.includes(RUTAS_AUTH.refresh);
}

function esRutaDeAuth(url: string): boolean {
  return url.includes('/auth/');
}

/**
 * Un 401 en login significa credenciales malas y en refresh que la sesion
 * murio: en ninguno de los dos casos tiene sentido renovar.
 */
function debeIntentarRenovar(peticion: HttpRequest<unknown>): boolean {
  return !esRutaSinToken(peticion.url) && !peticion.url.includes(RUTAS_AUTH.logout);
}

/**
 * Renovacion silenciosa ante el primer 401 (§4.1).
 *
 * `AuthService.refrescar()` es single-flight: las peticiones que fallan a la vez
 * se cuelgan del mismo refresh y se reintentan con el token nuevo, en lugar de
 * disparar varias renovaciones que se invalidarian entre si.
 */
function renovarYReintentar(
  peticion: HttpRequest<unknown>,
  siguiente: HttpHandlerFn,
  auth: AuthService,
  router: Router,
  avisos: NotificacionesService,
): Observable<HttpEvent<unknown>> {
  return auth.refrescar().pipe(
    switchMap((token) =>
      siguiente(peticion.clone({ setHeaders: { Authorization: `Bearer ${token}` } })),
    ),
    catchError((error: unknown) => {
      auth.limpiarSesion();
      avisos.advertencia('La sesión expiró. Vuelva a iniciar sesión.', 'Sesión cerrada');
      void router.navigate(['/login'], {
        queryParams: { returnUrl: router.url },
      });
      return throwError(() => error);
    }),
  );
}

/**
 * Traduce el error a un aviso.
 *
 * Dos codigos NO se notifican aqui, porque la pantalla sabe explicarlos mejor
 * que un mensaje generico:
 *
 * - **422**: los mensajes van a los controles del formulario, junto a su campo.
 * - **409**: siempre es un conflicto de dominio concreto. Hoy solo lo devuelve
 *   `DELETE /estatus/{id}` cuando el estatus tiene ciudadanos asignados, y la
 *   pantalla de estatus lo convierte en una instruccion ("reasígnelos antes de
 *   eliminarlo") en lugar del escueto mensaje del servidor. Toda pantalla que
 *   provoque un 409 debe manejarlo; si no, el usuario no vera nada.
 *
 * En ambos casos un toast adicional seria ruido duplicado y, peor, taparia el
 * mensaje util: los toasts se apilan y el primero es el que se lee.
 */
function notificar(
  error: HttpErrorResponse,
  peticion: HttpRequest<unknown>,
  avisos: NotificacionesService,
): void {
  if (error.status === 422 || error.status === 409) return;

  // La pantalla de login muestra sus propios errores en linea.
  if (esRutaSinToken(peticion.url)) return;

  const mensaje = (error.error as { message?: string } | null)?.message;

  switch (error.status) {
    case 0:
      /**
       * Se distingue lectura de escritura a proposito. Ante un guardado que no
       * sale, la duda del usuario es «¿se guardo o no?», y dejarla sin responder
       * lleva a capturar el mismo registro dos veces. Aqui no hay cola offline:
       * si la peticion no salio, no se guardo nada en ninguna parte.
       */
      avisos.error(
        peticion.method === 'GET'
          ? 'No hay conexión con el servidor. Se muestra lo último que se pudo consultar.'
          : 'Sin conexión: NO se guardó nada. Vuelva a intentarlo cuando regrese la red.',
        'Sin conexión',
      );
      break;
    case 403:
      // El backend responde este 403 en ingles: lang/es solo traduce validacion.
      avisos.error(
        mensaje && mensaje !== 'This action is unauthorized.'
          ? mensaje
          : 'No tiene permisos para realizar esta acción.',
        'Acceso denegado',
      );
      break;
    case 404:
      avisos.error(mensaje ?? 'No se encontró el recurso solicitado.', 'No encontrado');
      break;
    case 429: {
      const espera = error.headers.get('Retry-After');
      avisos.advertencia(
        espera
          ? `Demasiados intentos. Espere ${espera} segundos.`
          : 'Demasiados intentos. Espere un momento.',
        'Límite alcanzado',
      );
      break;
    }
    default:
      if (error.status >= 500) {
        avisos.error('El servidor no pudo completar la operación.', 'Error del servidor');
      } else {
        avisos.error(mensaje ?? 'Ocurrió un error inesperado.');
      }
  }
}
