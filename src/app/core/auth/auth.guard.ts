import { inject } from '@angular/core';
import { CanMatchFn, Route, Router, UrlSegment } from '@angular/router';

import { NotificacionesService } from '../ui/notificaciones.service';
import { AuthService } from './auth.service';

/** Exige sesion. Guarda la ruta pedida para volver a ella tras iniciar sesion. */
export const sesionGuard: CanMatchFn = (_ruta: Route, segmentos: UrlSegment[]) => {
  const auth = inject(AuthService);
  const router = inject(Router);

  if (auth.estaAutenticado()) return true;

  const returnUrl = '/' + segmentos.map((s) => s.path).join('/');
  return router.createUrlTree(['/login'], {
    queryParams: returnUrl === '/' ? {} : { returnUrl },
  });
};

/**
 * Exige rol ADMIN (usuarios y catalogo de estatus).
 *
 * Es solo comodidad de navegacion: la autorizacion real la aplican las Policies
 * del backend, que responden 403 aunque el cliente deje pasar la ruta.
 */
export const adminGuard: CanMatchFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const avisos = inject(NotificacionesService);

  if (auth.esAdmin()) return true;

  avisos.advertencia('Esta seccion es exclusiva del rol ADMIN.', 'Acceso denegado');
  return router.createUrlTree(['/dashboard']);
};

/** Impide volver a /login con la sesion abierta. */
export const invitadoGuard: CanMatchFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);

  return auth.estaAutenticado() ? router.createUrlTree(['/dashboard']) : true;
};
