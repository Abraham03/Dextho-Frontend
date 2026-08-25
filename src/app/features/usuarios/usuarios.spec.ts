import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ConfirmationService, MessageService } from 'primeng/api';
import { providePrimeNG } from 'primeng/config';

import { Usuario } from '../../core/api/modelos';
import { AuthService } from '../../core/auth/auth.service';
import { Usuarios } from './usuarios';

/**
 * Pruebas de la pantalla de usuarios.
 *
 * Lo que fijan: que una contrasena vacia en edicion NO viaje (el backend la
 * trataria como intento de cambiarla), que la tabla no exponga nada parecido a
 * una contrasena, y los dos candados contra el autobloqueo del administrador.
 */

/** El usuario con la sesion abierta en todas las pruebas. */
const SESION: Usuario = { id: 1, username: 'Delegado', enabled: true, roles: ['ADMIN'] };

function usuarioDePrueba(parcial: Partial<Usuario> = {}): Usuario {
  return { id: 23, username: 'Secretario', enabled: true, roles: ['USER'], ...parcial };
}

function paginaDePrueba(datos: Usuario[], total = datos.length, ultimaPagina = 1) {
  return {
    data: datos,
    links: { first: null, last: null, prev: null, next: null },
    meta: {
      current_page: 1,
      from: 1,
      last_page: ultimaPagina,
      links: [],
      path: '/usuarios',
      per_page: 25,
      to: datos.length,
      total,
    },
  };
}

describe('Usuarios', () => {
  let fixture: ComponentFixture<Usuarios>;
  let componente: Usuarios;
  let http: HttpTestingController;

  async function montar(filas: Usuario[] = [SESION, usuarioDePrueba()]): Promise<void> {
    fixture = TestBed.createComponent(Usuarios);
    componente = fixture.componentInstance;
    await fixture.whenStable();

    http.expectOne((p) => p.url === '/usuarios').flush(paginaDePrueba(filas));
    await fixture.whenStable();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [Usuarios],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        providePrimeNG({}),
        MessageService,
        ConfirmationService,
        // Sesión falsa: la pantalla necesita saber quién es para no dejarle
        // cerrarse la puerta a sí mismo.
        { provide: AuthService, useValue: { usuario: signal(SESION) } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('la carga inicial no manda filtros: la API de usuarios no acepta ninguno', async () => {
    fixture = TestBed.createComponent(Usuarios);
    await fixture.whenStable();

    const peticion = http.expectOne((p) => p.url === '/usuarios');
    expect(peticion.request.params.get('page')).toBe('1');
    expect(peticion.request.params.has('q')).toBe(false);
    expect(peticion.request.params.has('enabled')).toBe(false);
    peticion.flush(paginaDePrueba([]));
  });

  it('ninguna columna se acerca a la contraseña', async () => {
    await montar();

    const campos = componente.columnas.map((c) => c.campo);
    expect(campos).toEqual(['username', 'roles', 'enabled']);
    expect(campos.join(' ')).not.toContain('password');
  });

  it('el alta manda la contraseña y los roles', async () => {
    await montar();

    componente.abrirAlta();
    componente.poblarFormulario();
    componente.formulario.patchValue({
      username: '  Tesorero  ',
      password: 'clave-larga-2026',
      roles: ['USER'],
      enabled: true,
    });

    componente.guardar();

    const peticion = http.expectOne('/usuarios');
    expect(peticion.request.method).toBe('POST');
    expect(peticion.request.body).toEqual({
      username: 'Tesorero',
      roles: ['USER'],
      enabled: true,
      password: 'clave-larga-2026',
    });

    peticion.flush({ data: usuarioDePrueba() });
    http.expectOne((p) => p.url === '/usuarios').flush(paginaDePrueba([]));
  });

  it('al crear, la contraseña es obligatoria', async () => {
    await montar();

    componente.abrirAlta();
    componente.poblarFormulario();
    componente.formulario.patchValue({ username: 'Tesorero', roles: ['USER'] });

    componente.guardar();

    expect(componente.formulario.controls.password.errors?.['required']).toBe(true);
    // Ninguna petición: lo confirma el `verify()`.
  });

  it('al editar, una contraseña vacía NO viaja en el cuerpo', async () => {
    await montar();

    componente.abrirEdicion(usuarioDePrueba());
    componente.poblarFormulario();
    componente.formulario.patchValue({ roles: ['ADMIN', 'USER'] });

    componente.guardar();

    const peticion = http.expectOne('/usuarios/23');
    expect(peticion.request.method).toBe('PUT');
    expect(peticion.request.body).toEqual({
      username: 'Secretario',
      roles: ['ADMIN', 'USER'],
      enabled: true,
    });
    expect('password' in (peticion.request.body as object)).toBe(false);

    peticion.flush({ data: usuarioDePrueba() });
    http.expectOne((p) => p.url === '/usuarios').flush(paginaDePrueba([]));
  });

  it('no deja deshabilitarse a uno mismo desde la fila', async () => {
    await montar();

    componente.alternarEstado(SESION);
    // Ni siquiera se intenta: el servidor respondería 403 y el aviso sería peor.
  });

  it('no deja quitarse el rol ADMIN ni deshabilitarse desde el formulario', async () => {
    await montar();

    componente.abrirEdicion(SESION);
    componente.poblarFormulario();

    componente.formulario.patchValue({ enabled: false });
    componente.guardar();
    expect(componente.erroresGenerales()[0]).toContain('deshabilitar su propia cuenta');

    componente.formulario.patchValue({ enabled: true, roles: ['USER'] });
    componente.guardar();
    expect(componente.erroresGenerales()[0]).toContain('rol ADMIN');
    // Ninguna de las dos llega a la API.
  });

  it('habilitar a un deshabilitado no pide confirmación', async () => {
    await montar();

    componente.alternarEstado(usuarioDePrueba({ enabled: false }));

    const peticion = http.expectOne('/usuarios/23');
    expect(peticion.request.method).toBe('PUT');
    expect(peticion.request.body).toEqual({ enabled: true });
    peticion.flush({ data: usuarioDePrueba() });

    http.expectOne((p) => p.url === '/usuarios').flush(paginaDePrueba([]));
  });

  it('la fila propia se marca y el botón cambia según el estado', async () => {
    await montar();

    const columnaUsuario = componente.columnas[0];
    expect(columnaUsuario.valor?.(SESION)).toBe('Delegado (usted)');
    expect(columnaUsuario.valor?.(usuarioDePrueba())).toBe('Secretario');

    expect(componente.iconoAccion(usuarioDePrueba({ enabled: true }))).toBe('pi pi-ban');
    expect(componente.iconoAccion(usuarioDePrueba({ enabled: false }))).toBe('pi pi-replay');
    expect(componente.severidadAccion(usuarioDePrueba({ enabled: false }))).toBe('success');
  });
});
