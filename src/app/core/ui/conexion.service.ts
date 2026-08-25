import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';

/**
 * Estado de la conexión, para el **modo consulta** del §4.2 del plan.
 *
 * Sin red no hay refresco de token posible y ninguna escritura va a llegar. En
 * lugar de dejar que el usuario rellene un formulario que va a fallar, la
 * aplicación lo dice arriba —«Sin conexión: solo lectura»— y deshabilita lo que
 * escribe.
 *
 * **Dos fuentes, porque una sola no basta.**
 *
 * 1. Los eventos `online`/`offline` del navegador. Son inmediatos, pero
 *    `navigator.onLine` es **optimista**: vale `true` en cuanto hay una interfaz
 *    de red activa, aunque esa red no llegue a ninguna parte. Apagar el internet
 *    del router dejando el wifi conectado no lo cambia, y ahí la aplicación
 *    seguía dejando guardar.
 * 2. El interceptor, que avisa cuando una petición falla con `status: 0` —una
 *    petición que ni siquiera salió— y cuando vuelve a haber respuesta. Es la
 *    única prueba de verdad: la red o entrega o no entrega.
 */
@Injectable({ providedIn: 'root' })
export class ConexionService {
  /** Lo que dice el navegador. */
  private readonly navegadorEnLinea = signal(true);

  /** Lo que demostró la última petición: `true` si murió sin llegar. */
  private readonly ultimaPeticionFallo = signal(false);

  readonly sinConexion = computed(() => !this.navegadorEnLinea() || this.ultimaPeticionFallo());

  constructor() {
    // `window` no existe al renderizar en servidor. Hoy no se hace, pero este
    // servicio no debería ser el motivo de que no se pueda.
    if (typeof window === 'undefined') return;

    this.navegadorEnLinea.set(navigator.onLine !== false);

    const alCambiar = () => {
      const enLinea = navigator.onLine !== false;
      this.navegadorEnLinea.set(enLinea);
      // Volver a tener interfaz no demuestra que haya internet, pero sí merece
      // otra oportunidad: la próxima petición lo confirmará o lo desmentirá.
      if (enLinea) this.ultimaPeticionFallo.set(false);
    };

    window.addEventListener('online', alCambiar);
    window.addEventListener('offline', alCambiar);

    inject(DestroyRef).onDestroy(() => {
      window.removeEventListener('online', alCambiar);
      window.removeEventListener('offline', alCambiar);
    });
  }

  /** Lo llama el interceptor ante un `status: 0`: la petición no salió. */
  reportarFalloDeRed(): void {
    this.ultimaPeticionFallo.set(true);
  }

  /**
   * Lo llama el interceptor con cualquier respuesta del servidor, incluidos los
   * errores: un 422 o un 403 prueban que la red funciona igual de bien que un 200.
   */
  reportarRespuesta(): void {
    this.ultimaPeticionFallo.set(false);
  }

  /**
   * «Reintentar» de la franja de aviso: da por buena la conexión para que el
   * usuario pueda volver a intentarlo. Si sigue sin haber red, la propia
   * petición volverá a marcarlo en el acto.
   */
  reintentar(): void {
    this.ultimaPeticionFallo.set(false);
  }
}
