import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ConfirmationService, MessageService } from 'primeng/api';
import { providePrimeNG } from 'primeng/config';

import { Tarea } from '../../core/api/modelos';
import { Tareas } from './tareas';

/**
 * Pruebas de la pantalla de tareas.
 *
 * Fijan el contrato con la API: que no se invente un `?q=` que el backend no
 * tiene, que los filtros devuelvan a la pagina 1 y que la exportacion recorra
 * todas las paginas.
 */

function tareaDePrueba(parcial: Partial<Tarea> = {}): Tarea {
  return {
    id: 17,
    nombre: 'Citar a tales personas',
    descripcion: 'Pelea en vía pública.',
    situacion: 'Pendiente',
    prioridad: 'Media',
    fecha_creado: '2023-08-16',
    activo: true,
    ...parcial,
  };
}

function paginaDePrueba(datos: Tarea[], total = datos.length, ultimaPagina = 1) {
  return {
    data: datos,
    links: { first: null, last: null, prev: null, next: null },
    meta: {
      current_page: 1,
      from: 1,
      last_page: ultimaPagina,
      links: [],
      path: '/tareas',
      per_page: 25,
      to: datos.length,
      total,
    },
  };
}

describe('Tareas', () => {
  let fixture: ComponentFixture<Tareas>;
  let componente: Tareas;
  let http: HttpTestingController;

  async function montar(filas: Tarea[] = [tareaDePrueba()]): Promise<void> {
    fixture = TestBed.createComponent(Tareas);
    componente = fixture.componentInstance;
    await fixture.whenStable();

    http.expectOne((p) => p.url === '/tareas').flush(paginaDePrueba(filas));
    await fixture.whenStable();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [Tareas],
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

  it('la carga inicial pide solo las activas y no manda ninguna busqueda', async () => {
    fixture = TestBed.createComponent(Tareas);
    await fixture.whenStable();

    const peticion = http.expectOne((p) => p.url === '/tareas');

    expect(peticion.request.params.get('page')).toBe('1');
    expect(peticion.request.params.get('activo')).toBe('1');
    // La API de tareas no acepta `?q=`; mandarlo seria inventarse un filtro.
    expect(peticion.request.params.has('q')).toBe(false);
    peticion.flush(paginaDePrueba([]));
  });

  it('los filtros de situacion y prioridad vuelven a la pagina 1', async () => {
    await montar();

    componente.cargar({ page: 4, per_page: 25 });
    http.expectOne((p) => p.url === '/tareas').flush(paginaDePrueba([]));

    componente.filtroSituacion.set('Completada');
    componente.filtroPrioridad.set('Alta');
    componente.aplicarFiltros();

    const peticion = http.expectOne((p) => p.url === '/tareas');
    expect(peticion.request.params.get('page')).toBe('1');
    expect(peticion.request.params.get('situacion')).toBe('Completada');
    expect(peticion.request.params.get('prioridad')).toBe('Alta');
    peticion.flush(paginaDePrueba([]));
  });

  it('una tarea nueva nace Pendiente, con prioridad Media y la fecha de hoy', async () => {
    await montar();

    componente.abrirAlta();
    componente.poblarFormulario();

    const valores = componente.formulario.getRawValue();
    expect(valores.situacion).toBe('Pendiente');
    expect(valores.prioridad).toBe('Media');
    // Medianoche: el p-datepicker deja el campo vacio si la fecha lleva hora.
    expect(valores.fecha_creado?.getHours()).toBe(0);
  });

  it('guarda el cuerpo recortado y con la fecha en formato de la API', async () => {
    await montar();

    componente.abrirAlta();
    componente.poblarFormulario();
    componente.formulario.patchValue({
      nombre: '  Reunión de comité  ',
      descripcion: '  Convocar a los ocho grupos.  ',
      situacion: 'En proceso',
      prioridad: 'Alta',
      fecha_creado: new Date(2026, 7, 17),
    });

    componente.guardar();

    const peticion = http.expectOne('/tareas');
    expect(peticion.request.method).toBe('POST');
    expect(peticion.request.body).toEqual({
      nombre: 'Reunión de comité',
      descripcion: 'Convocar a los ocho grupos.',
      situacion: 'En proceso',
      prioridad: 'Alta',
      // Agosto, no julio: sin pasar por UTC.
      fecha_creado: '2026-08-17',
    });

    peticion.flush({ data: tareaDePrueba() });
    // Tras un alta se limpian los filtros y se recarga el listado completo.
    http.expectOne((p) => p.url === '/tareas').flush(paginaDePrueba([]));
  });

  it('viendo las archivadas, la accion de la fila restaura en vez de archivar', async () => {
    await montar();

    componente.filtroActivo.set(0);
    componente.aplicarFiltros();
    http.expectOne((p) => p.url === '/tareas').flush(paginaDePrueba([]));

    componente.alternarArchivado(tareaDePrueba({ activo: false }));

    const peticion = http.expectOne('/tareas/17');
    expect(peticion.request.method).toBe('PUT');
    expect(peticion.request.body).toEqual({ activo: true });
    peticion.flush({ data: tareaDePrueba() });

    http.expectOne((p) => p.url === '/tareas').flush(paginaDePrueba([]));
  });

  it('exportar pide el listado completo en una peticion, con los filtros vigentes', async () => {
    await montar();

    componente.filtroPrioridad.set('Alta');
    componente.aplicarFiltros();
    http.expectOne((p) => p.url === '/tareas').flush(paginaDePrueba([]));

    const promesa = componente.exportarTodo();

    const peticion = http.expectOne((p) => p.url === '/tareas/exportar');
    expect(peticion.request.params.get('prioridad')).toBe('Alta');
    expect(peticion.request.params.get('page')).toBeNull();
    expect(peticion.request.params.get('per_page')).toBeNull();

    peticion.flush({ data: [tareaDePrueba({ id: 1 }), tareaDePrueba({ id: 2 })] });

    const filas = await promesa;
    expect(filas.map((t) => t.id)).toEqual([1, 2]);
  });
});
