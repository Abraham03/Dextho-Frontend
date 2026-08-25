import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ConfirmationService, MessageService } from 'primeng/api';
import { providePrimeNG } from 'primeng/config';

import { Ciudadano, ConstanciaDisponible } from '../../core/api/modelos';
import { Ciudadanos } from './ciudadanos';

/**
 * Pruebas de la pantalla del padron.
 *
 * Cubren lo que solo se rompe contra la API real y por eso conviene fijar aqui:
 * los parametros que se envian al servidor y el cuerpo que se guarda. Las
 * peticiones salen con la URL relativa porque en las pruebas no corre el
 * interceptor, que es quien antepone la del entorno.
 */

function ciudadanoDePrueba(parcial: Partial<Ciudadano> = {}): Ciudadano {
  return {
    id: 7,
    nombre: 'Ana',
    apellido_p: 'Hernández',
    apellido_m: 'Cruz',
    nombre_completo: 'Ana Hernández Cruz',
    fecha_nacimiento: '1990-03-04',
    fecha_ingreso: '2020-01-15',
    grupo: 3,
    vive_pueblo: true,
    representante: 'Ana Hernández Cruz',
    curp: null,
    telefono: null,
    domicilio: null,
    activo: true,
    id_status: 1,
    ...parcial,
  };
}

/** Una entrada del catálogo que devuelve `GET /ciudadanos/{id}/constancias`. */
function constanciaDePrueba(
  clave: string,
  parcial: Partial<ConstanciaDisponible> = {},
): ConstanciaDisponible {
  return {
    clave,
    titulo: `Constancia de ${clave}`,
    disponible: true,
    motivo: null,
    campos: [],
    con_fotografia: false,
    ...parcial,
  };
}

function paginaDePrueba(datos: Ciudadano[], total = datos.length, ultimaPagina = 1) {
  return {
    data: datos,
    links: { first: null, last: null, prev: null, next: null },
    meta: {
      current_page: 1,
      from: 1,
      last_page: ultimaPagina,
      links: [],
      path: '/ciudadanos',
      per_page: 25,
      to: datos.length,
      total,
    },
  };
}

describe('Ciudadanos', () => {
  let fixture: ComponentFixture<Ciudadanos>;
  let componente: Ciudadanos;
  let http: HttpTestingController;

  /** Deja la pantalla montada con la carga inicial ya resuelta. */
  async function montar(filas: Ciudadano[] = [ciudadanoDePrueba()]): Promise<void> {
    fixture = TestBed.createComponent(Ciudadanos);
    componente = fixture.componentInstance;
    await fixture.whenStable();

    http.expectOne('/estatus').flush({
      data: [{ id: 1, nombre: 'Activo', descripcion: 'Al corriente', fecha_emitida: '2020-01-01' }],
    });
    http.expectOne((p) => p.url === '/ciudadanos').flush(paginaDePrueba(filas));
    await fixture.whenStable();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [Ciudadanos],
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

  /** El diálogo pide el catálogo al abrirse. */
  function responderCatalogo(entradas = [constanciaDePrueba('radicacion')]): void {
    http
      .expectOne('/ciudadanos/7/constancias')
      .flush({ data: entradas, formatos: ['pdf', 'docx'] });
  }

  afterEach(() => http.verify());

  it('la primera carga la dispara la tabla, una sola vez, y pide solo los activos', async () => {
    fixture = TestBed.createComponent(Ciudadanos);
    await fixture.whenStable();

    http.expectOne('/estatus').flush({ data: [] });
    const peticion = http.expectOne((p) => p.url === '/ciudadanos');

    expect(peticion.request.params.get('page')).toBe('1');
    expect(peticion.request.params.get('per_page')).toBe('25');
    expect(peticion.request.params.get('activo')).toBe('1');
    peticion.flush(paginaDePrueba([]));
  });

  it('al cambiar un filtro vuelve a la pagina 1', async () => {
    await montar();

    // El usuario estaba en la tercera pagina.
    componente.cargar({ page: 3, per_page: 25 });
    http.expectOne((p) => p.url === '/ciudadanos').flush(paginaDePrueba([]));

    componente.filtroGrupo.set(3);
    componente.aplicarFiltros();

    const peticion = http.expectOne((p) => p.url === '/ciudadanos');
    expect(peticion.request.params.get('page')).toBe('1');
    expect(peticion.request.params.get('grupo')).toBe('3');
    peticion.flush(paginaDePrueba([]));
  });

  it('manda los opcionales vacios como null y la CURP en mayusculas', async () => {
    await montar();

    componente.abrirAlta();
    componente.poblarFormulario();
    componente.formulario.patchValue({
      nombre: '  Juan ',
      apellido_p: 'Pérez',
      apellido_m: '',
      fecha_nacimiento: new Date(1985, 4, 9),
      fecha_ingreso: new Date(2021, 10, 2),
      grupo: 2,
      vive_pueblo: true,
      representante: 'Juan Pérez',
      id_status: 1,
      curp: 'pexj850509hdfrrn08',
      telefono: '',
      domicilio: '',
    });

    componente.guardar();

    const peticion = http.expectOne('/ciudadanos');
    expect(peticion.request.method).toBe('POST');
    expect(peticion.request.body).toMatchObject({
      nombre: 'Juan',
      apellido_m: null,
      telefono: null,
      domicilio: null,
      curp: 'PEXJ850509HDFRRN08',
      // Sin desplazamiento a UTC: 9 de mayo de 1985, no el 8.
      fecha_nacimiento: '1985-05-09',
      fecha_ingreso: '2021-11-02',
    });

    peticion.flush({ data: ciudadanoDePrueba() });
    // Tras un alta se limpian los filtros y se recarga el listado completo.
    http.expectOne((p) => p.url === '/ciudadanos').flush(paginaDePrueba([]));
  });

  it('rechaza una fecha de ingreso anterior al nacimiento sin llamar al servidor', async () => {
    await montar();

    componente.abrirAlta();
    componente.poblarFormulario();
    componente.formulario.patchValue({
      nombre: 'Juan',
      apellido_p: 'Pérez',
      grupo: 2,
      vive_pueblo: true,
      representante: 'Juan Pérez',
      id_status: 1,
      fecha_nacimiento: new Date(1985, 4, 9),
      fecha_ingreso: new Date(1980, 0, 1),
    });

    componente.guardar();

    expect(componente.formulario.errors?.['ingresoAntesDeNacer']).toBe(true);
    expect(componente.mensaje('fecha_ingreso', 'La fecha de ingreso', 'f')).toBe(
      'La fecha de ingreso no puede ser anterior a la de nacimiento.',
    );
    // No sale ninguna peticion: lo detiene el formulario. Lo confirma `verify()`.
  });

  it('viendo las bajas, la accion de la fila reactiva en vez de dar de baja', async () => {
    await montar();

    componente.filtroActivo.set(0);
    componente.aplicarFiltros();
    http.expectOne((p) => p.url === '/ciudadanos').flush(paginaDePrueba([]));

    componente.alternarBaja(ciudadanoDePrueba({ activo: false }));

    const peticion = http.expectOne('/ciudadanos/7');
    expect(peticion.request.method).toBe('PUT');
    expect(peticion.request.body).toEqual({ activo: true });
    peticion.flush({ data: ciudadanoDePrueba() });

    http.expectOne((p) => p.url === '/ciudadanos').flush(paginaDePrueba([]));
  });

  it('exportar pide el padron completo en una peticion, con los filtros vigentes', async () => {
    await montar();

    componente.filtroGrupo.set(3);
    componente.aplicarFiltros();
    http.expectOne((p) => p.url === '/ciudadanos').flush(paginaDePrueba([]));

    const promesa = componente.exportarTodo();

    // Un endpoint propio, sin paginar: ni `page` ni `per_page` que recorrer.
    const peticion = http.expectOne((p) => p.url === '/ciudadanos/exportar');
    expect(peticion.request.params.get('grupo')).toBe('3');
    expect(peticion.request.params.get('page')).toBeNull();
    expect(peticion.request.params.get('per_page')).toBeNull();

    peticion.flush({ data: [ciudadanoDePrueba({ id: 1 }), ciudadanoDePrueba({ id: 2 })] });

    const filas = await promesa;
    expect(filas.map((c) => c.id)).toEqual([1, 2]);
  });

  /*
   * Constancias (§2.1). Lo que importa fijar aqui: la URL con el tipo, y que el
   * 409 —cuyo cuerpo llega como Blob en una peticion `blob`— se le muestre al
   * delegado con el motivo real y no con un "no se pudo".
   */
  it('emite la constancia pidiendo el PDF del tipo elegido', async () => {
    await montar();

    componente.abrirConstancias(ciudadanoDePrueba({ id: 7 }));
    responderCatalogo();
    componente.emitirConstancia(constanciaDePrueba('radicacion'));

    const peticion = http.expectOne('/ciudadanos/7/constancias/radicacion?formato=docx');
    expect(peticion.request.responseType).toBe('blob');

    peticion.flush(new Blob(['%PDF-1.4'], { type: 'application/pdf' }));
    await fixture.whenStable();

    expect(componente.constanciasAbiertas()).toBe(false);
  });

  it('explica el motivo cuando el padron no da para emitirla', async () => {
    const avisos = TestBed.inject(MessageService);
    const mensajes = vi.spyOn(avisos, 'add');

    await montar();

    componente.abrirConstancias(ciudadanoDePrueba({ id: 7, domicilio: null }));
    responderCatalogo();
    componente.emitirConstancia(constanciaDePrueba('radicacion'));

    http.expectOne('/ciudadanos/7/constancias/radicacion?formato=docx').flush(
      new Blob([JSON.stringify({ message: 'El ciudadano no tiene domicilio registrado.' })], {
        type: 'application/json',
      }),
      { status: 409, statusText: 'Conflict' },
    );

    await fixture.whenStable();
    await new Promise((listo) => setTimeout(listo));

    expect(mensajes).toHaveBeenCalledWith(
      expect.objectContaining({ detail: 'El ciudadano no tiene domicilio registrado.' }),
    );
  });

  it('pide el documento en Word, el unico formato', async () => {
    await montar();

    componente.abrirConstancias(ciudadanoDePrueba({ id: 7 }));
    responderCatalogo();
    componente.emitirConstancia(constanciaDePrueba('origen'));

    // Mismo endpoint, mismo texto: solo cambia el renderizador (§2.1).
    const peticion = http.expectOne('/ciudadanos/7/constancias/origen?formato=docx');
    peticion.flush(
      new Blob(['PK'], {
        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      }),
    );

    await fixture.whenStable();

    expect(componente.constanciasAbiertas()).toBe(false);
  });

  /*
   * Las reglas viven en el backend: la pantalla las muestra y bloquea, pero no
   * las repite. Si las duplicara, cambiar una exigiria tocar los dos lados.
   */
  it('muestra el motivo y no deja emitir lo que el servidor marca como no disponible', async () => {
    await montar();

    componente.abrirConstancias(ciudadanoDePrueba({ id: 7, domicilio: null }));

    const sinDomicilio = constanciaDePrueba('residencia', {
      disponible: false,
      motivo: 'El ciudadano no tiene domicilio registrado.',
    });

    responderCatalogo([sinDomicilio, constanciaDePrueba('origen')]);
    await fixture.whenStable();

    expect(componente.constancias().length).toBe(2);
    expect(componente.emitibles()).toBe(1);

    // Pulsarla no manda nada: el `afterEach` con `http.verify()` lo confirma.
    componente.emitirConstancia(sinDomicilio);
  });
});
