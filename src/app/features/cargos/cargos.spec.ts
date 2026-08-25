import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ConfirmationService, MessageService } from 'primeng/api';
import { providePrimeNG } from 'primeng/config';

import { Cargo, CargoTipo } from '../../core/api/modelos';
import { Cargos } from './cargos';

/**
 * Pruebas de la pantalla de cargos.
 *
 * Lo que fijan: que el filtro viaje como `ciudadano_id`, que el cuerpo use
 * `ciudadanos_id`, que el cargo se elija del catalogo (y `nombre` NO viaje: lo
 * pone el servidor), y que el borrado —que aqui es FISICO— pase por
 * confirmacion.
 */

const TIPO_CARGO: CargoTipo = {
  id: 2,
  nombre: 'Tesorero',
  descripcion: 'Maneja la caja del comité de agua.',
  orden: 0,
  activo: true,
  nombramientos: 1,
};

function cargoDePrueba(parcial: Partial<Cargo> = {}): Cargo {
  return {
    id: 4,
    tipo_cargo_id: TIPO_CARGO.id,
    nombre: 'Tesorero',
    descripcion: 'Maneja la caja del comité de agua.',
    fecha: '2024-01-15',
    ciudadanos_id: 7,
    ...parcial,
  };
}

function paginaDePrueba(datos: Cargo[], total = datos.length, ultimaPagina = 1) {
  return {
    data: datos,
    links: { first: null, last: null, prev: null, next: null },
    meta: {
      current_page: 1,
      from: 1,
      last_page: ultimaPagina,
      links: [],
      path: '/cargos',
      per_page: 25,
      to: datos.length,
      total,
    },
  };
}

describe('Cargos', () => {
  let fixture: ComponentFixture<Cargos>;
  let componente: Cargos;
  let http: HttpTestingController;
  let confirmacion: ConfirmationService;

  /** Drena las dos peticiones de apoyo del selector Grupo → Ciudadano. */
  async function drenarSelector(): Promise<void> {
    const CIUDADANO = {
      id: 7,
      nombre: 'Ana',
      apellido_p: 'Hernández',
      apellido_m: null,
      nombre_completo: 'Ana Hernández',
      fecha_nacimiento: null,
      fecha_ingreso: null,
      grupo: 3,
      vive_pueblo: true,
      representante: 'Ana Hernández',
      curp: null,
      telefono: null,
      domicilio: null,
      activo: true,
      id_status: 1,
    };

    const LISTA = {
      data: [CIUDADANO],
      links: { first: null, last: null, prev: null, next: null },
      meta: {
        current_page: 1,
        from: 1,
        last_page: 1,
        links: [],
        path: '/ciudadanos',
        per_page: 200,
        to: 1,
        total: 1,
      },
    };

    for (let ronda = 0; ronda < 3; ronda++) {
      await fixture.whenStable();
      const pendientes = http.match((peticion) => peticion.url.startsWith('/ciudadanos'));
      if (pendientes.length === 0) break;

      for (const peticion of pendientes) {
        peticion.flush(peticion.request.url === '/ciudadanos' ? LISTA : { data: CIUDADANO });
      }
    }

    await fixture.whenStable();
  }

  /** El desplegable de cargos se llena del catalogo al construir el componente. */
  function drenarCatalogo(): void {
    http.expectOne((p) => p.url === '/cargos-tipos').flush({ data: [TIPO_CARGO] });
  }

  async function montar(filas: Cargo[] = [cargoDePrueba()]): Promise<void> {
    fixture = TestBed.createComponent(Cargos);
    componente = fixture.componentInstance;
    await fixture.whenStable();

    drenarCatalogo();
    http.expectOne((p) => p.url === '/cargos').flush(paginaDePrueba(filas));
    await fixture.whenStable();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [Cargos],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        providePrimeNG({}),
        MessageService,
        ConfirmationService,
      ],
    });
    http = TestBed.inject(HttpTestingController);
    confirmacion = TestBed.inject(ConfirmationService);
  });

  afterEach(() => http.verify());

  it('la carga inicial no manda filtros que la API no entiende', async () => {
    fixture = TestBed.createComponent(Cargos);
    await fixture.whenStable();

    drenarCatalogo();

    const peticion = http.expectOne((p) => p.url === '/cargos');

    expect(peticion.request.params.get('page')).toBe('1');
    // Cargos no tiene ni búsqueda ni bandera de situación.
    expect(peticion.request.params.has('q')).toBe(false);
    expect(peticion.request.params.has('activo')).toBe(false);
    peticion.flush(paginaDePrueba([]));
  });

  it('filtra por ciudadano con `ciudadano_id` y vuelve a la página 1', async () => {
    await montar();

    componente.cargar({ page: 2, per_page: 25 });
    http.expectOne((p) => p.url === '/cargos').flush(paginaDePrueba([]));

    componente.filtroCiudadano.set(7);
    componente.aplicarFiltros();

    const peticion = http.expectOne((p) => p.url === '/cargos');
    expect(peticion.request.params.get('page')).toBe('1');
    expect(peticion.request.params.get('ciudadano_id')).toBe('7');
    peticion.flush(paginaDePrueba([]));

    await drenarSelector();
  });

  it('guarda el cuerpo con `ciudadanos_id` y la fecha en formato de la API', async () => {
    await montar();

    componente.abrirAlta();
    componente.poblarFormulario();
    componente.formulario.patchValue({
      ciudadanos_id: 7,
      tipo_cargo_id: TIPO_CARGO.id,
      descripcion: '  Maneja la caja.  ',
      fecha: new Date(2026, 0, 31),
    });

    componente.guardar();

    const peticion = http.expectOne('/cargos');
    expect(peticion.request.method).toBe('POST');
    // `nombre` NO viaja: lo pone el servidor desde el catalogo. Mandarlo desde
    // aqui reabriria la puerta al texto libre que se quiso cerrar.
    expect(peticion.request.body).toEqual({
      ciudadanos_id: 7,
      tipo_cargo_id: 2,
      descripcion: 'Maneja la caja.',
      // Enero, y el día 31 no retrocede al 30 por pasar por UTC.
      fecha: '2026-01-31',
    });

    peticion.flush({ data: cargoDePrueba() });
    http.expectOne((p) => p.url === '/cargos').flush(paginaDePrueba([]));
    await drenarSelector();
  });

  it('precarga la descripcion del catalogo al elegir un cargo', async () => {
    await montar();

    componente.abrirAlta();
    componente.poblarFormulario();
    componente.formulario.controls.tipo_cargo_id.setValue(TIPO_CARGO.id);
    componente.alElegirCargo();

    expect(componente.formulario.controls.descripcion.value).toBe(TIPO_CARGO.descripcion);

    await drenarSelector();
  });

  /* Es un punto de partida, no una imposicion. */
  it('no pisa la descripcion que ya escribio el delegado', async () => {
    await montar();

    componente.abrirAlta();
    componente.poblarFormulario();

    const descripcion = componente.formulario.controls.descripcion;
    descripcion.setValue('Tesorero del comité de agua, periodo 2026-2029.');
    descripcion.markAsDirty();

    componente.formulario.controls.tipo_cargo_id.setValue(TIPO_CARGO.id);
    componente.alElegirCargo();

    expect(descripcion.value).toBe('Tesorero del comité de agua, periodo 2026-2029.');

    await drenarSelector();
  });

  /* Desactivar un cargo sirve para dejar de ofrecerlo sin tocar el historial. */
  it('no ofrece los cargos desactivados', async () => {
    fixture = TestBed.createComponent(Cargos);
    componente = fixture.componentInstance;
    await fixture.whenStable();

    http
      .expectOne((p) => p.url === '/cargos-tipos')
      .flush({ data: [TIPO_CARGO, { ...TIPO_CARGO, id: 9, nombre: 'Vocal', activo: false }] });

    http.expectOne((p) => p.url === '/cargos').flush(paginaDePrueba([]));
    await fixture.whenStable();

    expect(componente.tiposActivos().map((t) => t.id)).toEqual([TIPO_CARGO.id]);
  });

  it('el borrado es físico: no se envía nada hasta confirmar', async () => {
    await montar();

    // El servicio emite `null` al cerrar el diálogo, de ahí la guarda.
    // `accept` está tipado como `Function` en PrimeNG, de ahí el cast.
    let confirmar: (() => void) | undefined;
    confirmacion.requireConfirmation$.subscribe((opciones) => {
      if (!opciones) return;
      confirmar = opciones.accept as () => void;
      expect(opciones.message).toContain('definitivamente');
    });

    componente.confirmarBorrado(cargoDePrueba());
    // Sin aceptar, ninguna petición: lo confirma el `verify()` del afterEach.

    confirmar!();

    const peticion = http.expectOne('/cargos/4');
    expect(peticion.request.method).toBe('DELETE');
    peticion.flush(null, { status: 204, statusText: 'No Content' });

    http.expectOne((p) => p.url === '/cargos').flush(paginaDePrueba([]));
  });

  it('exportar pide el listado completo en una peticion', async () => {
    await montar();

    const promesa = componente.exportarTodo();

    const peticion = http.expectOne((p) => p.url === '/cargos/exportar');
    expect(peticion.request.params.get('page')).toBeNull();
    expect(peticion.request.params.get('per_page')).toBeNull();

    peticion.flush({ data: [cargoDePrueba({ id: 1 }), cargoDePrueba({ id: 2 })] });

    const filas = await promesa;
    expect(filas.map((c) => c.id)).toEqual([1, 2]);
  });
});
