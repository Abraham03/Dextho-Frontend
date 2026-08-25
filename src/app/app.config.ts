import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import {
  ApplicationConfig,
  inject,
  isDevMode,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { provideRouter, withComponentInputBinding, withInMemoryScrolling } from '@angular/router';
import { provideServiceWorker } from '@angular/service-worker';
import { ConfirmationService, MessageService } from 'primeng/api';
import { providePrimeNG } from 'primeng/config';

import { routes } from './app.routes';
import { AuthService } from './core/auth/auth.service';
import { TRADUCCION_ES } from './core/config/primeng-es';
import { OPCIONES_TEMA } from './core/config/tema';
import { apiInterceptor } from './core/http/api.interceptor';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),

    provideRouter(
      routes,
      withComponentInputBinding(),
      withInMemoryScrolling({ scrollPositionRestoration: 'top', anchorScrolling: 'enabled' }),
    ),

    provideHttpClient(withFetch(), withInterceptors([apiInterceptor])),

    // PrimeNG 21 gestiona sus propias animaciones con @primeuix/motion y ya no
    // depende de @angular/animations: no hace falta provideAnimationsAsync().
    providePrimeNG({
      theme: OPCIONES_TEMA,
      ripple: true,
      translation: TRADUCCION_ES,
    }),

    MessageService,
    ConfirmationService,

    /**
     * Service worker: es lo que hace instalable la aplicacion (§8.1) y lo que
     * permite consultar el padron sin red (§8.2).
     *
     * `enabled: !isDevMode()` — en `ng serve` va desactivado a proposito: un
     * service worker sirviendo la version cacheada durante el desarrollo obliga a
     * vaciar cache a cada cambio y a perseguir bugs que no existen. Para probarlo
     * hay que servir el build de produccion.
     *
     * `registerWhenStable:30000` — se registra cuando la aplicacion queda
     * estable, no en el arranque, para no competir con el refresco silencioso de
     * la sesion; a los 30 s se registra de todos modos.
     */
    provideServiceWorker('ngsw-worker.js', {
      enabled: !isDevMode(),
      registrationStrategy: 'registerWhenStable:30000',
    }),

    // Intenta recuperar la sesion con la cookie de refresco antes de que el
    // router evalue los guards; si no hay cookie, arranca sin sesion.
    provideAppInitializer(() => inject(AuthService).restaurarSesion()),
  ],
};
