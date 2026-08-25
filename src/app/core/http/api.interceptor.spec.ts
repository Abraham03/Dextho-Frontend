import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MessageService } from 'primeng/api';

import { environment } from '../../../environments/environment';
import { ConexionService } from '../ui/conexion.service';
import { apiInterceptor } from './api.interceptor';

/**
 * El interceptor es la pieza mas delicada del sistema: si su renovacion falla,
 * cierra la sesion del delegado a mitad del trabajo y nadie sabe por que.
 *
 * Estas pruebas fijan las cuatro cosas que no se pueden romper: el prefijo y el
 * Bearer, la renovacion single-flight, el aviso honesto cuando la peticion no
 * sale, y que el estado de conexion se deduzca de las respuestas reales.
 */

const API = environment.apiUrl;

describe('apiInterceptor', () => {
  let http: HttpClient;
  let control: HttpTestingController;
  let conexion: ConexionService;
  let avisos: MessageService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([apiInterceptor])),
        provideHttpClientTesting(),
        provideRouter([]),
        MessageService,
      ],
    });

    http = TestBed.inject(HttpClient);
    control = TestBed.inject(HttpTestingController);
    conexion = TestBed.inject(ConexionService);
    avisos = TestBed.inject(MessageService);
  });

  afterEach(() => control.verify());

  it('completa la URL relativa con la del entorno', () => {
    http.get('/ciudadanos').subscribe();

    const peticion = control.expectOne(`${API}/ciudadanos`);
    // Sin sesion no se manda Authorization; tampoco credenciales fuera de /auth.
    expect(peticion.request.headers.has('Authorization')).toBe(false);
    expect(peticion.request.withCredentials).toBe(false);
    peticion.flush({});
  });

  it('manda credenciales solo en las rutas de autenticación', () => {
    http.post('/auth/refresh', null).subscribe({ error: () => undefined });

    const peticion = control.expectOne(`${API}/auth/refresh`);
    // La cookie de refresco tiene path=/api/v1/auth: no viajaría a otra ruta.
    expect(peticion.request.withCredentials).toBe(true);
    peticion.flush(null, { status: 401, statusText: 'Unauthorized' });
  });

  describe('sin red (status 0)', () => {
    it('marca la aplicación como sin conexión', () => {
      expect(conexion.sinConexion()).toBe(false);

      http.get('/ciudadanos').subscribe({ error: () => undefined });
      control
        .expectOne(`${API}/ciudadanos`)
        .error(new ProgressEvent('error'), { status: 0, statusText: 'Unknown Error' });

      // `navigator.onLine` no se entera de un router sin internet; esto sí.
      expect(conexion.sinConexion()).toBe(true);
    });

    it('al guardar dice que NO se guardó nada, que es la duda real del usuario', () => {
      const mensajes = vi.spyOn(avisos, 'add');

      http.post('/ciudadanos', { nombre: 'Ana' }).subscribe({ error: () => undefined });
      control
        .expectOne(`${API}/ciudadanos`)
        .error(new ProgressEvent('error'), { status: 0, statusText: 'Unknown Error' });

      expect(mensajes.mock.calls[0][0].detail).toContain('NO se guardó nada');
      mensajes.mockRestore();
    });

    it('al consultar avisa de otra forma: no se perdió nada', () => {
      const mensajes = vi.spyOn(avisos, 'add');

      http.get('/ciudadanos').subscribe({ error: () => undefined });
      control
        .expectOne(`${API}/ciudadanos`)
        .error(new ProgressEvent('error'), { status: 0, statusText: 'Unknown Error' });

      expect(mensajes.mock.calls[0][0].detail).not.toContain('NO se guardó');
      mensajes.mockRestore();
    });

    it('cualquier respuesta posterior devuelve la aplicación a modo normal', () => {
      http.get('/ciudadanos').subscribe({ error: () => undefined });
      control
        .expectOne(`${API}/ciudadanos`)
        .error(new ProgressEvent('error'), { status: 0, statusText: 'Unknown Error' });
      expect(conexion.sinConexion()).toBe(true);

      http.get('/estatus').subscribe();
      control.expectOne(`${API}/estatus`).flush({ data: [] });

      expect(conexion.sinConexion()).toBe(false);
    });

    it('un 422 también demuestra que hay red', () => {
      conexion.reportarFalloDeRed();
      expect(conexion.sinConexion()).toBe(true);

      http.post('/ciudadanos', {}).subscribe({ error: () => undefined });
      control
        .expectOne(`${API}/ciudadanos`)
        .flush(
          { message: 'Datos inválidos.', errors: {} },
          { status: 422, statusText: 'Unprocessable' },
        );

      expect(conexion.sinConexion()).toBe(false);
    });
  });

  describe('renovación ante un 401', () => {
    it('varias peticiones que fallan a la vez comparten UN SOLO refresh', async () => {
      const respuestas: string[] = [];
      http.get<{ id: string }>('/ciudadanos').subscribe((r) => respuestas.push(r.id));
      http.get<{ id: string }>('/multas').subscribe((r) => respuestas.push(r.id));

      control
        .expectOne(`${API}/ciudadanos`)
        .flush(null, { status: 401, statusText: 'Unauthorized' });
      control.expectOne(`${API}/multas`).flush(null, { status: 401, statusText: 'Unauthorized' });

      /**
       * Aquí está el bug que esto previene: el servidor rota la cookie de refresco
       * y mete la anterior en la denylist. Dos refrescos en paralelo harían que el
       * segundo fallara y cerrara la sesión sin motivo.
       */
      const refrescos = control.match(`${API}/auth/refresh`);
      expect(refrescos.length).toBe(1);

      refrescos[0].flush({
        access_token: 'token-nuevo',
        token_type: 'bearer',
        expires_in: 900,
        data: { id: 1, username: 'Delegado', enabled: true, roles: ['ADMIN'] },
      });
      await Promise.resolve();

      // Las dos se reintentan, ya con el token nuevo.
      const reintentos = [
        control.expectOne(`${API}/ciudadanos`),
        control.expectOne(`${API}/multas`),
      ];
      for (const reintento of reintentos) {
        expect(reintento.request.headers.get('Authorization')).toBe('Bearer token-nuevo');
      }
      reintentos[0].flush({ id: 'ciudadanos' });
      reintentos[1].flush({ id: 'multas' });

      expect(respuestas.sort()).toEqual(['ciudadanos', 'multas']);
    });

    it('el propio refresh no intenta renovarse: eso sería un bucle', () => {
      http.post('/auth/refresh', null).subscribe({ error: () => undefined });

      control.expectOne(`${API}/auth/refresh`).flush(null, {
        status: 401,
        statusText: 'Unauthorized',
      });

      // Ninguna petición más: el 401 de un refresh es el final del camino.
    });
  });
});
