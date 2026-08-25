import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ConfirmationService, MessageService } from 'primeng/api';
import { providePrimeNG } from 'primeng/config';

import { Documento } from '../../core/api/modelos';
import { Documentos, formatearTamano, tipoDeVista } from './documentos';

/**
 * Pruebas de la pantalla de documentos.
 *
 * Lo que fijan: que la subida sea multipart con los seis campos, que el visor
 * descargue el binario y **libere** el object URL, y que se deduzca como mostrar
 * un archivo importado, que llega sin `mime_type`.
 */

function documentoDePrueba(parcial: Partial<Documento> = {}): Documento {
  return {
    id: 39,
    tipo_documento: 'Acta',
    nombre_documento: 'acta.pdf',
    descripcion: 'Acta de la asamblea',
    fecha_emitida: '2026-08-01',
    nombre_delegado: 'Delegado',
    mime_type: 'application/pdf',
    tamano_bytes: 2 * 1024 * 1024,
    estado_compresion: 'completada',
    ciudadanos_id: 7,
    url_archivo: 'http://localhost:8000/api/v1/documentos/39/archivo',
    ...parcial,
  };
}

function paginaDePrueba(datos: Documento[], total = datos.length, ultimaPagina = 1) {
  return {
    data: datos,
    links: { first: null, last: null, prev: null, next: null },
    meta: {
      current_page: 1,
      from: 1,
      last_page: ultimaPagina,
      links: [],
      path: '/documentos',
      per_page: 25,
      to: datos.length,
      total,
    },
  };
}

/** Un `change` de un `<input type="file">`, sin tocar el DOM. */
function eventoDeArchivo(archivo: File | null): Event {
  return {
    target: { files: archivo ? [archivo] : [], value: 'c:/fake' },
  } as unknown as Event;
}

describe('formatearTamano', () => {
  it('lo importado del sistema Java no trae tamaño', () => {
    expect(formatearTamano(null)).toBe('—');
  });

  it('escala a KB y MB', () => {
    expect(formatearTamano(512)).toBe('512 B');
    expect(formatearTamano(2048)).toBe('2 KB');
    expect(formatearTamano(3 * 1024 * 1024)).toBe('3.0 MB');
  });
});

describe('tipoDeVista', () => {
  it('un PDF importado, sin mime, se reconoce por la extensión', () => {
    expect(tipoDeVista('ABRAHAM CHAVEZ.pdf', null)).toBe('pdf');
  });

  it('reconoce imágenes por extensión y por mime', () => {
    expect(tipoDeVista('credencial.JPG', null)).toBe('imagen');
    expect(tipoDeVista('sin-extension', 'image/webp')).toBe('imagen');
  });

  it('lo demás no se previsualiza', () => {
    expect(tipoDeVista('oficio.docx', null)).toBe('otro');
  });
});

describe('Documentos', () => {
  let fixture: ComponentFixture<Documentos>;
  let componente: Documentos;
  let http: HttpTestingController;

  /** Drena las peticiones de apoyo del selector Grupo → Ciudadano. */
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

    for (let ronda = 0; ronda < 3; ronda++) {
      await fixture.whenStable();
      const pendientes = http.match((p) => p.url.startsWith('/ciudadanos'));
      if (pendientes.length === 0) break;

      for (const peticion of pendientes) {
        peticion.flush(
          peticion.request.url === '/ciudadanos'
            ? {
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
              }
            : { data: CIUDADANO },
        );
      }
    }

    await fixture.whenStable();
  }

  async function montar(filas: Documento[] = [documentoDePrueba()]): Promise<void> {
    fixture = TestBed.createComponent(Documentos);
    componente = fixture.componentInstance;
    await fixture.whenStable();

    http.expectOne((p) => p.url === '/documentos').flush(paginaDePrueba(filas));
    await fixture.whenStable();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [Documentos],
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

  it('la carga inicial no manda filtros que la API no entiende', async () => {
    fixture = TestBed.createComponent(Documentos);
    await fixture.whenStable();

    const peticion = http.expectOne((p) => p.url === '/documentos');
    expect(peticion.request.params.get('page')).toBe('1');
    expect(peticion.request.params.has('q')).toBe(false);
    expect(peticion.request.params.has('activo')).toBe(false);
    peticion.flush(paginaDePrueba([]));
  });

  it('filtra por tipo y vuelve a la página 1', async () => {
    await montar();

    componente.cargar({ page: 2, per_page: 25 });
    http.expectOne((p) => p.url === '/documentos').flush(paginaDePrueba([]));

    componente.filtroTipo.set('Constancia');
    componente.aplicarFiltros();

    const peticion = http.expectOne((p) => p.url === '/documentos');
    expect(peticion.request.params.get('page')).toBe('1');
    expect(peticion.request.params.get('tipo_documento')).toBe('Constancia');
    peticion.flush(paginaDePrueba([]));
  });

  it('rechaza una extensión fuera de la lista blanca sin subir nada', async () => {
    await montar();

    componente.abrirAlta();
    componente.alElegirArchivo(eventoDeArchivo(new File(['x'], 'malicioso.exe')));

    expect(componente.archivo()).toBeNull();
    expect(componente.errorArchivo()).toContain('Solo se admiten');
  });

  it('avisa de un escaneo innecesariamente grande, pero lo acepta', async () => {
    await montar();

    componente.abrirAlta();
    const grande = new File([new Uint8Array(11 * 1024 * 1024)], 'escaneo.pdf');
    componente.alElegirArchivo(eventoDeArchivo(grande));

    expect(componente.archivo()).toBe(grande);
    expect(componente.errorArchivo()).toBeNull();
    expect(componente.avisoArchivo()).toContain('escala de grises');
  });

  it('una imagen grande avisa de que se reducirá sola, sin pedir nada al usuario', async () => {
    await montar();

    componente.abrirAlta();
    componente.alElegirArchivo(
      eventoDeArchivo(
        new File([new Uint8Array(11 * 1024 * 1024)], 'foto.jpg', { type: 'image/jpeg' }),
      ),
    );

    expect(componente.notaArchivo()).toContain('Se reducirá');
    // El consejo de reescanear es para los PDF, que aquí no se pueden comprimir.
    expect(componente.avisoArchivo()).toBeNull();
  });

  it('sube un multipart con el archivo y los cinco metadatos', async () => {
    await montar();

    componente.abrirAlta();
    componente.poblarFormulario();
    componente.alElegirArchivo(eventoDeArchivo(new File(['%PDF'], 'acta.pdf')));
    componente.formulario.patchValue({
      ciudadanos_id: 7,
      tipo_documento: 'Acta',
      descripcion: '  Acta de asamblea  ',
      fecha_emitida: new Date(2026, 7, 1),
      nombre_delegado: '  Delegado  ',
    });

    // `guardar` es async: antes del POST pasa por la compresión de la Capa 1.
    await componente.guardar();

    const peticion = http.expectOne('/documentos');
    expect(peticion.request.method).toBe('POST');

    const cuerpo = peticion.request.body as FormData;
    expect(cuerpo).toBeInstanceOf(FormData);
    // Sin Content-Type propio: lo pone el navegador con su boundary.
    expect(peticion.request.headers.has('Content-Type')).toBe(false);
    expect((cuerpo.get('file') as File).name).toBe('acta.pdf');
    expect(cuerpo.get('descripcion')).toBe('Acta de asamblea');
    expect(cuerpo.get('nombre_delegado')).toBe('Delegado');
    expect(cuerpo.get('fecha_emitida')).toBe('2026-08-01');
    expect(cuerpo.get('ciudadanos_id')).toBe('7');

    peticion.flush({ data: documentoDePrueba() });
    http.expectOne((p) => p.url === '/documentos').flush(paginaDePrueba([]));
    await drenarSelector();
  });

  it('el visor descarga el binario y libera el object URL al cerrar', async () => {
    await montar();

    const crear = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:falso');
    const revocar = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);

    componente.abrirVisor(documentoDePrueba());

    // La ruta se arma a mano, no se usa `url_archivo` (que trae el host del backend).
    const peticion = http.expectOne('/documentos/39/archivo');
    expect(peticion.request.responseType).toBe('blob');
    peticion.flush(new Blob(['%PDF'], { type: 'application/pdf' }));

    expect(crear).toHaveBeenCalledTimes(1);
    expect(componente.vista()).toBe('pdf');
    expect(componente.urlSegura()).not.toBeNull();

    componente.cerrarVisor();

    // La fuga del visor actual es exactamente esto: no revocarlo nunca.
    expect(revocar).toHaveBeenCalledWith('blob:falso');
    expect(componente.urlSegura()).toBeNull();

    crear.mockRestore();
    revocar.mockRestore();
  });

  it('si el archivo no está en el servidor, el visor lo dice en vez de quedarse en blanco', async () => {
    await montar();

    componente.abrirVisor(documentoDePrueba());
    // En una petición `blob`, hasta el cuerpo del error llega como Blob: el
    // mensaje del servidor no se puede leer como JSON.
    http
      .expectOne('/documentos/39/archivo')
      .flush(new Blob(['{"message":"El archivo no está disponible en el servidor."}']), {
        status: 404,
        statusText: 'Not Found',
      });

    expect(componente.vista()).toBe('error');
    expect(componente.cargandoArchivo()).toBe(false);
  });

  it('exportar pide el expediente completo en una peticion', async () => {
    await montar();

    const promesa = componente.exportarTodo();

    const peticion = http.expectOne((p) => p.url === '/documentos/exportar');
    expect(peticion.request.params.get('page')).toBeNull();
    expect(peticion.request.params.get('per_page')).toBeNull();

    peticion.flush({ data: [documentoDePrueba({ id: 1 }), documentoDePrueba({ id: 2 })] });

    const filas = await promesa;
    expect(filas.map((d) => d.id)).toEqual([1, 2]);
  });
});
