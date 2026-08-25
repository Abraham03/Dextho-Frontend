import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ConfirmationService, MessageService } from 'primeng/api';
import { providePrimeNG } from 'primeng/config';

import { Multa } from '../../core/api/modelos';
import { Multas, estadoDeMulta } from './multas';

/**
 * Pruebas de la pantalla de multas.
 *
 * Lo que fijan: el nombre de los parametros (el filtro es `ciudadano_id` y el
 * campo del cuerpo `ciudadanos_id`, y confundirlos no da error, solo devuelve
 * todo sin filtrar), las reglas de fecha y el manejo de `fecha_pagada`.
 */

function multaDePrueba(parcial: Partial<Multa> = {}): Multa {
  return {
    id: 5,
    descripcion: 'Pelea en vía pública',
    monto: 500,
    pagado: false,
    activo: true,
    fecha_emitida: '2026-08-01',
    fecha_limite: '2026-08-31',
    fecha_pagada: null,
    ciudadanos_id: 7,
    ...parcial,
  };
}

function paginaDePrueba(datos: Multa[], total = datos.length, ultimaPagina = 1) {
  return {
    data: datos,
    links: { first: null, last: null, prev: null, next: null },
    meta: {
      current_page: 1,
      from: 1,
      last_page: ultimaPagina,
      links: [],
      path: '/multas',
      per_page: 25,
      to: datos.length,
      total,
    },
  };
}

describe('estadoDeMulta', () => {
  const hoy = '2026-08-18';

  it('una multa pagada está Pagada aunque se haya pasado del límite', () => {
    expect(estadoDeMulta(multaDePrueba({ pagado: true, fecha_limite: '2026-01-01' }), hoy)).toBe(
      'Pagada',
    );
  });

  it('sin pagar y con el límite vencido, Vencida', () => {
    expect(estadoDeMulta(multaDePrueba({ fecha_limite: '2026-08-17' }), hoy)).toBe('Vencida');
  });

  it('el mismo día del límite todavía es Pendiente, no Vencida', () => {
    expect(estadoDeMulta(multaDePrueba({ fecha_limite: hoy }), hoy)).toBe('Pendiente');
  });

  it('sin fecha límite no se puede vencer', () => {
    expect(estadoDeMulta(multaDePrueba({ fecha_limite: null }), hoy)).toBe('Pendiente');
  });
});

describe('Multas', () => {
  let fixture: ComponentFixture<Multas>;
  let componente: Multas;
  let http: HttpTestingController;

  /**
   * El selector Grupo → Ciudadano pide al padron lo que necesita para pintarse:
   * el ciudadano cuyo id recibe desde fuera y, despues, la lista de su grupo.
   * Ocurre tanto en el filtro como al abrir el dialogo de edicion, y no cuando
   * es el propio usuario quien elige el nombre (ahi ya lo tiene cargado).
   *
   * Se drenan aqui para que las pruebas hablen de multas y no de esas dos
   * peticiones de apoyo. Dos rondas: primero el detalle, luego la lista.
   */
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

  async function montar(filas: Multa[] = [multaDePrueba()]): Promise<void> {
    fixture = TestBed.createComponent(Multas);
    componente = fixture.componentInstance;
    await fixture.whenStable();

    http.expectOne((p) => p.url === '/multas').flush(paginaDePrueba(filas));
    await fixture.whenStable();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [Multas],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        providePrimeNG({}),
        MessageService,
        ConfirmationService,
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('la carga inicial pide las activas, sin filtro de pago ni búsqueda', async () => {
    fixture = TestBed.createComponent(Multas);
    await fixture.whenStable();

    const peticion = http.expectOne((p) => p.url === '/multas');

    expect(peticion.request.params.get('activo')).toBe('1');
    // Omitir `pagado` sí significa «todas»: el backend solo filtra si viene.
    expect(peticion.request.params.has('pagado')).toBe(false);
    expect(peticion.request.params.has('q')).toBe(false);
    peticion.flush(paginaDePrueba([]));
  });

  it('filtra por ciudadano con `ciudadano_id` y vuelve a la página 1', async () => {
    await montar();

    componente.cargar({ page: 3, per_page: 25 });
    http.expectOne((p) => p.url === '/multas').flush(paginaDePrueba([]));

    componente.filtroCiudadano.set(7);
    componente.filtroPagado.set(0);
    componente.aplicarFiltros();

    const peticion = http.expectOne((p) => p.url === '/multas');
    expect(peticion.request.params.get('page')).toBe('1');
    expect(peticion.request.params.get('ciudadano_id')).toBe('7');
    expect(peticion.request.params.get('pagado')).toBe('0');
    peticion.flush(paginaDePrueba([]));

    await drenarSelector();
  });

  it('una multa nueva propone hoy y un plazo de 30 días', async () => {
    await montar();

    componente.abrirAlta();
    componente.poblarFormulario();

    const { fecha_emitida, fecha_limite, pagado } = componente.formulario.getRawValue();
    expect(pagado).toBe(false);
    // Medianoche: con hora, el p-datepicker deja el campo vacío.
    expect(fecha_emitida?.getHours()).toBe(0);

    const dias = Math.round(
      (fecha_limite!.getTime() - fecha_emitida!.getTime()) / (1000 * 60 * 60 * 24),
    );
    expect(dias).toBe(30);
  });

  it('sin pagar, `fecha_pagada` viaja como null y no como la de hoy', async () => {
    await montar();

    componente.abrirAlta();
    componente.poblarFormulario();
    componente.formulario.patchValue({
      ciudadanos_id: 7,
      descripcion: '  Daño a la barda  ',
      monto: 1250.5,
      fecha_emitida: new Date(2026, 7, 1),
      fecha_limite: new Date(2026, 7, 31),
      pagado: false,
    });

    componente.guardar();

    const peticion = http.expectOne('/multas');
    expect(peticion.request.method).toBe('POST');
    expect(peticion.request.body).toEqual({
      ciudadanos_id: 7,
      descripcion: 'Daño a la barda',
      monto: 1250.5,
      fecha_emitida: '2026-08-01',
      fecha_limite: '2026-08-31',
      pagado: false,
      fecha_pagada: null,
    });

    peticion.flush({ data: multaDePrueba() });
    http.expectOne((p) => p.url === '/multas').flush(paginaDePrueba([]));
    await drenarSelector();
  });

  it('rechaza una fecha límite anterior a la de emisión sin llamar al servidor', async () => {
    await montar();

    componente.abrirAlta();
    componente.poblarFormulario();
    componente.formulario.patchValue({
      ciudadanos_id: 7,
      descripcion: 'Motivo',
      monto: 100,
      fecha_emitida: new Date(2026, 7, 10),
      fecha_limite: new Date(2026, 7, 1),
    });

    componente.guardar();

    expect(componente.formulario.errors?.['limiteAntesDeEmitida']).toBe(true);
    expect(componente.mensaje('fecha_limite', 'La fecha límite', 'f')).toBe(
      'La fecha límite no puede ser anterior a la de emisión.',
    );
    // Ninguna peticion a /multas: lo detiene el formulario.
    await drenarSelector();
  });

  it('viendo las canceladas, la acción de la fila reactiva', async () => {
    await montar();

    componente.filtroActivo.set(0);
    componente.aplicarFiltros();
    http.expectOne((p) => p.url === '/multas').flush(paginaDePrueba([]));

    componente.alternarCancelacion(multaDePrueba({ activo: false }));

    const peticion = http.expectOne('/multas/5');
    expect(peticion.request.method).toBe('PUT');
    expect(peticion.request.body).toEqual({ activo: true });
    peticion.flush({ data: multaDePrueba() });

    http.expectOne((p) => p.url === '/multas').flush(paginaDePrueba([]));
  });

  it('exportar pide el listado completo en una peticion, con los filtros vigentes', async () => {
    await montar();

    componente.filtroCiudadano.set(7);
    componente.aplicarFiltros();
    http.expectOne((p) => p.url === '/multas').flush(paginaDePrueba([]));
    await drenarSelector();

    const promesa = componente.exportarTodo();

    // Endpoint propio, sin paginar: ni `page` ni `per_page` que recorrer (§1.7).
    const peticion = http.expectOne((p) => p.url === '/multas/exportar');
    expect(peticion.request.params.get('ciudadano_id')).toBe('7');
    expect(peticion.request.params.get('page')).toBeNull();
    expect(peticion.request.params.get('per_page')).toBeNull();

    peticion.flush({ data: [multaDePrueba({ id: 1 }), multaDePrueba({ id: 2 })] });

    const filas = await promesa;
    expect(filas.map((m) => m.id)).toEqual([1, 2]);
  });
});
