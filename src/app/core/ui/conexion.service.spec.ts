import { TestBed } from '@angular/core/testing';

import { ConexionService } from './conexion.service';

/**
 * El modo consulta del §4.2 se apoya en estos dos eventos del navegador. La
 * prueba fija que el servicio los escuche de verdad: si se quedara con el valor
 * inicial, el aviso de «sin conexión» nunca aparecería y los botones seguirían
 * habilitados justo cuando no sirven.
 */
describe('ConexionService', () => {
  const original = Object.getOwnPropertyDescriptor(Navigator.prototype, 'onLine');
  let enLinea = true;

  beforeEach(() => {
    enLinea = true;
    // `navigator.onLine` es un getter del prototipo: se sombrea en la instancia
    // en lugar de espiarlo, que en jsdom no tiene descriptor propio.
    Object.defineProperty(window.navigator, 'onLine', {
      configurable: true,
      get: () => enLinea,
    });

    TestBed.configureTestingModule({});
  });

  afterEach(() => {
    delete (window.navigator as unknown as Record<string, unknown>)['onLine'];
    if (original) Object.defineProperty(Navigator.prototype, 'onLine', original);
  });

  it('arranca leyendo el estado real del navegador', () => {
    enLinea = false;

    expect(TestBed.inject(ConexionService).sinConexion()).toBe(true);
  });

  it('el interceptor manda sobre el navegador: un fallo de red basta', () => {
    const servicio = TestBed.inject(ConexionService);
    expect(servicio.sinConexion()).toBe(false);

    // El caso real: wifi conectado a un router sin internet. `navigator.onLine`
    // sigue diciendo `true`, pero la petición no salió.
    servicio.reportarFalloDeRed();
    expect(servicio.sinConexion()).toBe(true);

    servicio.reportarRespuesta();
    expect(servicio.sinConexion()).toBe(false);
  });

  it('«Reintentar» da la conexión por buena hasta que se demuestre lo contrario', () => {
    const servicio = TestBed.inject(ConexionService);

    servicio.reportarFalloDeRed();
    servicio.reintentar();
    expect(servicio.sinConexion()).toBe(false);
  });

  it('recuperar la interfaz de red borra el fallo anterior', () => {
    const servicio = TestBed.inject(ConexionService);
    servicio.reportarFalloDeRed();

    enLinea = true;
    window.dispatchEvent(new Event('online'));

    expect(servicio.sinConexion()).toBe(false);
  });

  it('sin interfaz de red no hay conexión, aunque no haya fallado nada aún', () => {
    const servicio = TestBed.inject(ConexionService);

    enLinea = false;
    window.dispatchEvent(new Event('offline'));

    expect(servicio.sinConexion()).toBe(true);
  });

  it('sigue los eventos online y offline', () => {
    const servicio = TestBed.inject(ConexionService);
    expect(servicio.sinConexion()).toBe(false);

    enLinea = false;
    window.dispatchEvent(new Event('offline'));
    expect(servicio.sinConexion()).toBe(true);

    enLinea = true;
    window.dispatchEvent(new Event('online'));
    expect(servicio.sinConexion()).toBe(false);
  });
});
