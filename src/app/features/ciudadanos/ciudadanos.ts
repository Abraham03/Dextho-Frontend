import {
  computed,
  inject,
  signal,
  viewChild,
  ChangeDetectionStrategy,
  Component,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormControl,
  FormGroup,
  FormsModule,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { ConfirmationService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DatePickerModule } from 'primeng/datepicker';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { SelectModule } from 'primeng/select';
import { TooltipModule } from 'primeng/tooltip';
import { firstValueFrom } from 'rxjs';

import {
  Ciudadano,
  ConstanciaDisponible,
  EstatusCiudadano,
  GuardarCiudadano,
} from '../../core/api/modelos';
import { ConexionService } from '../../core/ui/conexion.service';
import { NotificacionesService } from '../../core/ui/notificaciones.service';
import {
  Genero,
  aplicarErroresApi,
  limpiarErroresApi,
  mensajeDeControl,
} from '../../shared/formulario/errores-api';
import { aFechaLocal, aIsoLocal, aniosCumplidos, hoySinHora } from '../../shared/formulario/fechas';
import { ColumnaTabla, formatearFecha, formatearMoneda } from '../../shared/tabla/columna';
import { EstadoTabla, Tabla } from '../../shared/tabla/tabla';
import { EstatusService } from '../estatus/estatus.service';
import { CiudadanosService } from './ciudadanos.service';

interface FormularioCiudadano {
  nombre: FormControl<string>;
  apellido_p: FormControl<string>;
  apellido_m: FormControl<string>;
  fecha_nacimiento: FormControl<Date | null>;
  fecha_ingreso: FormControl<Date | null>;
  grupo: FormControl<number | null>;
  vive_pueblo: FormControl<boolean | null>;
  representante: FormControl<string>;
  id_status: FormControl<number | null>;
  curp: FormControl<string>;
  telefono: FormControl<string>;
  domicilio: FormControl<string>;
}

/** Un dato de la ficha, ya formateado: la plantilla solo lo pinta. */
export interface DatoFicha {
  etiqueta: string;
  valor: string;
  /** Ocupa la fila entera de la rejilla. Para domicilios, que son largos. */
  ancho?: boolean;
  /**
   * El padron no tiene el dato. Se pinta apagado en vez de con el peso de un
   * valor real: un guion negro se lee como informacion, y no lo es.
   */
  vacio?: boolean;
  /** `href`, cuando el dato se puede accionar. Hoy solo el telefono. */
  enlace?: string;
}

export interface GrupoFicha {
  titulo: string;
  /** Icono de PrimeIcons que encabeza el bloque. */
  icono: string;
  datos: DatoFicha[];
}

/** Etiqueta de la cabecera de la ficha: grupo, estatus, baja. */
export interface EtiquetaFicha {
  texto: string;
  clase: string;
}

/** Resumen de adeudos, destacado arriba de la ficha. */
export interface AdeudosFicha {
  multas: number;
  total: string;
  alCorriente: boolean;
}

/** Formato oficial de la CURP. Mismo patron que valida el backend. */
const PATRON_CURP = /^[A-Z][AEIOUX][A-Z]{2}\d{6}[HM][A-Z]{5}[A-Z\d]\d$/i;
const PATRON_TELEFONO = /^[\d\s()+-]{7,20}$/;

/** El padron actual usa los grupos 1 a 8; el backend admite hasta 99. */
const GRUPOS = Array.from({ length: 8 }, (_, i) => ({ label: `Grupo ${i + 1}`, value: i + 1 }));

/**
 * `fecha_ingreso` no puede ser anterior a `fecha_nacimiento` — la misma regla
 * que aplica el FormRequest del backend.
 *
 * Va como validador del grupo porque compara dos controles. El mensaje se pinta
 * bajo la fecha de ingreso, que es la que el usuario debe corregir.
 */
function ingresoPosteriorAlNacimiento(grupo: AbstractControl): ValidationErrors | null {
  const nacimiento = grupo.get('fecha_nacimiento')?.value as Date | null;
  const ingreso = grupo.get('fecha_ingreso')?.value as Date | null;
  if (!nacimiento || !ingreso) return null;

  return ingreso.getTime() < nacimiento.getTime() ? { ingresoAntesDeNacer: true } : null;
}

@Component({
  selector: 'app-ciudadanos',
  imports: [
    Tabla,
    ReactiveFormsModule,
    FormsModule,
    DialogModule,
    ButtonModule,
    InputTextModule,
    SelectModule,
    DatePickerModule,
    MessageModule,
    TooltipModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ciudadanos.html',
})
export class Ciudadanos {
  private readonly servicio = inject(CiudadanosService);
  private readonly estatusServicio = inject(EstatusService);
  private readonly avisos = inject(NotificacionesService);

  /**
   * Modo consulta (§4.2): sin red, guardar no llega a ninguna parte. El boton se
   * deshabilita aqui tambien, no solo en la tabla: el dialogo puede quedar
   * abierto cuando la conexion se cae.
   */
  protected readonly sinConexion = inject(ConexionService).sinConexion;
  private readonly confirmacion = inject(ConfirmationService);

  private readonly tabla = viewChild<Tabla<Ciudadano>>('tabla');

  /** Tope de los selectores de fecha: el backend rechaza fechas futuras. */
  readonly hoy = hoySinHora();

  /**
   * Tope de la fecha de nacimiento. El backend la exige ANTERIOR a hoy, no
   * «hasta hoy»: dejar elegir el dia de hoy solo consigue un 422 evitable.
   */
  readonly ayer = new Date(this.hoy.getFullYear(), this.hoy.getMonth(), this.hoy.getDate() - 1);

  // --- Constancias (§2.1) --------------------------------------------------
  readonly constanciasAbiertas = signal(false);
  readonly constanciaEnCurso = signal<string | null>(null);
  /** Constancia elegida, cuando pide datos antes de emitirse. */
  readonly constanciaElegida = signal<ConstanciaDisponible | null>(null);
  /**
   * Lo que el delegado ha tecleado, campo a campo.
   *
   * El valor es `string | undefined` a proposito: el registro arranca VACIO y
   * solo gana una clave cuando se escribe en ese campo. Declararlo como
   * `Record<string, string>` haria creer al compilador que todo campo existe
   * —y con ello que el `?? ''` de la plantilla sobra (NG8102)—, cuando quitarlo
   * pintaria la cadena «undefined» dentro del input.
   */
  readonly datosCapturados = signal<Record<string, string | undefined>>({});
  readonly erroresDeCampos = signal<Record<string, string>>({});
  /** Catalogo del servidor: que puede emitirse hoy para este ciudadano. */
  readonly constancias = signal<ConstanciaDisponible[]>([]);
  readonly cargandoConstancias = signal(false);
  readonly emitibles = computed(() => this.constancias().filter((c) => c.disponible).length);
  private readonly paraConstancia = signal<Ciudadano | null>(null);
  readonly nombreParaConstancia = computed(() => this.paraConstancia()?.nombre_completo ?? '');

  readonly filas = signal<Ciudadano[]>([]);
  readonly total = signal(0);
  readonly cargando = signal(true);

  readonly catalogoEstatus = signal<EstatusCiudadano[]>([]);
  readonly grupos = GRUPOS;

  /** Filtros propios de esta pantalla, fuera del buscador de la tabla. */
  readonly filtroGrupo = signal<number | null>(null);
  readonly filtroEstatus = signal<number | null>(null);
  /** Nunca es nulo: siempre se mira una de las dos listas (ver `opcionesActivo`). */
  readonly filtroActivo = signal<0 | 1>(1);

  /**
   * Solo dos opciones, a proposito.
   *
   * La API no sabe devolver activos y bajas a la vez: `?activo=` acepta 0 o 1, y
   * OMITIRLO no significa "todos" sino "solo los activos". Una opcion "Todos"
   * mostraria unicamente los activos bajo una etiqueta que promete lo contrario,
   * y el delegado concluiria que se perdieron registros.
   */
  readonly opcionesActivo = [
    { label: 'Activos', value: 1 as const },
    { label: 'Dados de baja', value: 0 as const },
  ];

  // --- Ficha del ciudadano -------------------------------------------------
  /**
   * El ciudadano abierto en la ficha, o `null` si esta cerrada.
   *
   * Se guarda la FILA del listado, no se pide `GET /ciudadanos/{id}`: el index
   * ya devuelve el recurso completo y, ademas, `show` no trae
   * `multas_adeudadas` ni `total_adeudado` —se calculan solo al listar—, asi
   * que consultarlo daria una ficha con MENOS datos y una peticion de mas.
   */
  readonly detalle = signal<Ciudadano | null>(null);

  /**
   * Iniciales para el avatar. Un circulo con «AH» identifica la ficha abierta
   * de un vistazo; el icono generico de usuario que habia antes no dice nada.
   */
  readonly iniciales = computed(() => {
    const c = this.detalle();
    if (!c) return '';

    return `${c.nombre.charAt(0)}${c.apellido_p.charAt(0)}`.toUpperCase();
  });

  /**
   * Grupo, estatus y baja, como etiquetas de la cabecera.
   *
   * Van arriba y no en la lista de datos a proposito: son lo que clasifica al
   * ciudadano, se consultan de un vistazo y repetirlos abajo como tres filas
   * mas solo alargaba la ficha.
   */
  readonly etiquetas = computed<EtiquetaFicha[]>(() => {
    const c = this.detalle();
    if (!c) return [];

    const etiquetas: EtiquetaFicha[] = [
      { texto: `Grupo ${c.grupo}`, clase: 'bg-surface-200 text-surface-700' },
    ];

    // `estatus` es una relacion opcional: sin ella, ninguna etiqueta.
    if (c.estatus) etiquetas.push({ texto: c.estatus.nombre, clase: 'bg-blue-100 text-blue-800' });
    if (!c.activo) etiquetas.push({ texto: 'Dado de baja', clase: 'bg-red-100 text-red-800' });

    return etiquetas;
  });

  /**
   * Lo primero que se mira al atender a un vecino. Va destacado arriba, no
   * perdido entre las fechas.
   *
   * `null` cuando no vienen calculados: los dos campos SOLO existen en el
   * listado (withCount/withSum), y pintar «0 multas» sobre un dato que nadie
   * calculo diria que esta al corriente cuando nadie lo ha comprobado.
   */
  readonly adeudos = computed<AdeudosFicha | null>(() => {
    const c = this.detalle();
    if (!c) return null;
    if (c.multas_adeudadas === undefined && c.total_adeudado === undefined) return null;

    const multas = c.multas_adeudadas ?? 0;

    return {
      multas,
      total: formatearMoneda(c.total_adeudado ?? 0),
      alCorriente: multas === 0,
    };
  });

  /**
   * La ficha, ya formateada y agrupada. Se arma aqui y no en la plantilla para
   * que el HTML sea un bucle y no cuarenta lineas de `@if` con guiones.
   */
  readonly ficha = computed<GrupoFicha[]>(() => {
    const c = this.detalle();
    if (!c) return [];

    /** Un opcional del padron: o su valor, o un hueco marcado como tal. */
    const texto = (valor: string | null | undefined): DatoFicha => {
      const limpio = valor?.trim();
      return limpio
        ? { etiqueta: '', valor: limpio }
        : { etiqueta: '', valor: 'Sin registrar', vacio: true };
    };

    const fecha = (valor: string | null | undefined): DatoFicha =>
      valor
        ? { etiqueta: '', valor: formatearFecha(valor) }
        : { etiqueta: '', valor: 'Sin registrar', vacio: true };

    /**
     * Cuanto lleva en el padron, en anios cumplidos. Se calcula aqui y no lo
     * manda el servidor porque depende del dia en que se mire: un campo asi en
     * la respuesta quedaria viejo en cuanto la respuesta se cacheara.
     */
    const antiguedad = (): DatoFicha => {
      const ingreso = aFechaLocal(c.fecha_ingreso);
      const anios = ingreso ? aniosCumplidos(ingreso) : null;

      if (anios === null) return { etiqueta: '', valor: 'Sin registrar', vacio: true };
      if (anios === 0) return { etiqueta: '', valor: 'Menos de un año' };

      return { etiqueta: '', valor: anios === 1 ? '1 año' : `${anios} años` };
    };

    /** El telefono se marca desde el movil, que es donde se consulta la ficha. */
    const telefono = (): DatoFicha => {
      const dato = texto(c.telefono);
      if (dato.vacio) return dato;

      return { ...dato, enlace: `tel:${dato.valor.replace(/[^\d+]/g, '')}` };
    };

    return [
      {
        titulo: 'Identificación',
        icono: 'pi pi-id-card',
        datos: [
          { ...texto(c.nombre_completo), etiqueta: 'Nombre completo', ancho: true },
          { ...texto(c.curp), etiqueta: 'CURP' },
          { ...fecha(c.fecha_nacimiento), etiqueta: 'Fecha de nacimiento' },
        ],
      },
      {
        titulo: 'Contacto y residencia',
        icono: 'pi pi-map-marker',
        datos: [
          { ...telefono(), etiqueta: 'Teléfono' },
          { etiqueta: 'Vive en la comunidad', valor: c.vive_pueblo ? 'Sí' : 'No' },
          { ...texto(c.domicilio), etiqueta: 'Domicilio', ancho: true },
        ],
      },
      {
        titulo: 'Padrón',
        icono: 'pi pi-book',
        datos: [
          { ...fecha(c.fecha_ingreso), etiqueta: 'Fecha de ingreso' },
          { ...antiguedad(), etiqueta: 'Antigüedad' },
          { ...texto(c.representante), etiqueta: 'Representante', ancho: true },
        ],
      },
    ];
  });

  readonly dialogoAbierto = signal(false);
  readonly guardando = signal(false);
  readonly editando = signal<Ciudadano | null>(null);
  readonly erroresGenerales = signal<string[]>([]);

  private ultimoEstado: EstadoTabla = { page: 1, per_page: 25 };

  /**
   * `ordenable` solo en columnas de la lista blanca del backend
   * (nombre, apellido_p, apellido_m, grupo, fecha_ingreso, id). El nombre
   * completo es un accessor calculado en PHP y no existe como columna, asi que
   * se ordena por apellido paterno, que ademas es como se consulta un padron.
   */
  readonly columnas: ColumnaTabla<Ciudadano>[] = [
    {
      campo: 'nombre_completo',
      campoOrden: 'apellido_p',
      encabezado: 'Nombre',
      ordenable: true,
      prioridad: 'siempre',
    },
    {
      campo: 'grupo',
      encabezado: 'Grupo',
      tipo: 'numero',
      ordenable: true,
      ancho: '6rem',
      alinear: 'centro',
    },
    { campo: 'estatus.nombre', encabezado: 'Estatus', prioridad: 'md', ancho: '9rem' },
    {
      campo: 'multas_adeudadas',
      encabezado: 'Multas',
      tipo: 'numero',
      prioridad: 'md',
      ancho: '6rem',
      alinear: 'centro',
    },
    {
      campo: 'total_adeudado',
      encabezado: 'Adeudo',
      tipo: 'moneda',
      prioridad: 'lg',
      ancho: '8rem',
      alinear: 'derecha',
    },
    {
      campo: 'vive_pueblo',
      encabezado: 'Vive Pueblo',
      tipo: 'booleano',
      soloExportacion: true,
    },
    {
      campo: 'fecha_ingreso',
      encabezado: 'F. Ingreso',
      tipo: 'fecha',
      ordenable: true,
      prioridad: 'lg',
      ancho: '9rem',
      alinear: 'centro',
    },
    /**
     * Fuera de la tabla, dentro del Excel. Ocho columnas dejaban el padron
     * ilegible en un portatil y estos dos se consultan de uno en uno —al
     * atender a un vecino—, no comparando la lista entera: su sitio es la
     * ficha. El archivo exportado, que es el que la delegacion guarda, los
     * sigue llevando.
     */
    { campo: 'representante', encabezado: 'Representante', soloExportacion: true },
  ];

  readonly formulario = new FormGroup<FormularioCiudadano>(
    {
      nombre: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required, Validators.maxLength(255)],
      }),
      apellido_p: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required, Validators.maxLength(255)],
      }),
      apellido_m: new FormControl('', {
        nonNullable: true,
        validators: [Validators.maxLength(255)],
      }),
      fecha_nacimiento: new FormControl<Date | null>(null),
      fecha_ingreso: new FormControl<Date | null>(null),
      grupo: new FormControl<number | null>(null, { validators: [Validators.required] }),
      vive_pueblo: new FormControl<boolean | null>(null, { validators: [Validators.required] }),
      representante: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required, Validators.maxLength(255)],
      }),
      id_status: new FormControl<number | null>(null, { validators: [Validators.required] }),
      curp: new FormControl('', {
        nonNullable: true,
        validators: [Validators.pattern(PATRON_CURP)],
      }),
      telefono: new FormControl('', {
        nonNullable: true,
        validators: [Validators.pattern(PATRON_TELEFONO)],
      }),
      domicilio: new FormControl('', {
        nonNullable: true,
        validators: [Validators.maxLength(255)],
      }),
    },
    { validators: [ingresoPosteriorAlNacimiento] },
  );

  readonly opcionesVivePueblo = [
    { label: 'Sí', value: true },
    { label: 'No', value: false },
  ];

  constructor() {
    // El catalogo se necesita para el desplegable del formulario y el filtro.
    this.estatusServicio.listar().subscribe({
      next: (datos) => this.catalogoEstatus.set(datos),
    });
    // La primera carga la dispara la propia tabla con su evento de carga
    // diferida; llamarla aqui provocaria dos peticiones identicas.
  }

  /** Lo llama la tabla al cambiar pagina, orden o busqueda. */
  cargar(estado: EstadoTabla): void {
    this.ultimoEstado = estado;
    this.cargando.set(true);

    this.servicio
      .listar({
        ...estado,
        grupo: this.filtroGrupo() ?? undefined,
        id_status: this.filtroEstatus() ?? undefined,
        activo: this.filtroActivo(),
      })
      .subscribe({
        next: (respuesta) => {
          this.filas.set(respuesta.data);
          this.total.set(respuesta.meta.total);
          this.cargando.set(false);
        },
        error: () => this.cargando.set(false),
      });
  }

  /**
   * Al cambiar un filtro se vuelve a la primera pagina.
   *
   * Hay que moverlo tambien en la tabla: pedir la pagina 1 sin tocar el
   * paginador deja al usuario viendo los primeros registros bajo el numero de
   * la pagina en la que estaba, y el siguiente clic en una cabecera vuelve a
   * pedir esa pagina vieja.
   */
  aplicarFiltros(): void {
    this.tabla()?.irAPrimeraPagina();
    this.cargar({ ...this.ultimoEstado, page: 1 });
  }

  /**
   * Filas que van al Excel y al PDF: el padron COMPLETO que coincide con los
   * filtros, no la pagina visible.
   *
   * En modo servidor `filas()` son 25 registros. Un «ciudadanos.xlsx» con 25 de
   * 392 filas y sin ningun aviso es peor que no poder exportar: el delegado lo
   * archiva creyendo que tiene el padron. Se recorren las paginas con el tope de
   * 200 del backend, respetando orden, busqueda y filtros vigentes.
   *
   * Va como propiedad de flecha, no como metodo: se pasa por referencia a la
   * tabla y necesita conservar su `this`.
   */
  /**
   * Una sola peticion a `/ciudadanos/exportar`, con los filtros vigentes. Antes
   * recorria las paginas de 200 en 200 porque el backend no tenia otra forma de
   * dar el padron completo (§1.7).
   */
  readonly exportarTodo = async (): Promise<Ciudadano[]> =>
    firstValueFrom(
      this.servicio.exportar({
        sort: this.ultimoEstado.sort,
        q: this.ultimoEstado.q,
        grupo: this.filtroGrupo() ?? undefined,
        id_status: this.filtroEstatus() ?? undefined,
        activo: this.filtroActivo(),
      }),
    );

  abrirConstancias(ciudadano: Ciudadano): void {
    this.paraConstancia.set(ciudadano);
    this.constancias.set([]);
    this.constanciaElegida.set(null);
    this.erroresDeCampos.set({});
    this.datosCapturados.set({});
    this.cargandoConstancias.set(true);
    this.constanciasAbiertas.set(true);

    // Las reglas de emision viven en el backend; aqui solo se muestran. Asi el
    // delegado ve de entrada que a este vecino le falta el domicilio, en vez de
    // descubrirlo al pulsar y recibir un 409.
    this.servicio.constanciasDisponibles(ciudadano.id).subscribe({
      next: (catalogo) => {
        this.constancias.set(catalogo.data);
        this.cargandoConstancias.set(false);
      },
      error: () => this.cargandoConstancias.set(false),
    });
  }

  cerrarConstancias(): void {
    this.constanciasAbiertas.set(false);
    this.constanciaEnCurso.set(null);
    this.constanciaElegida.set(null);
    this.erroresDeCampos.set({});
  }

  /**
   * Descarga la constancia. El 409 —sin domicilio, con multas pendientes— trae
   * el motivo en `message`, pero en una peticion `blob` el cuerpo del error
   * tambien llega como Blob y el interceptor no puede leerlo: se lee aqui, para
   * que el delegado sepa QUE le falta en vez de un "no se pudo".
   */
  /**
   * Un clic en la tarjeta: si la constancia pide datos —el oficio de una de
   * ingresos, el predio de una de posesion— se abre su formulario; si no, se
   * emite directo.
   */
  elegirConstancia(constancia: ConstanciaDisponible): void {
    if (!constancia.disponible || this.constanciaEnCurso()) return;

    this.erroresDeCampos.set({});

    if (constancia.campos.length === 0) {
      this.emitirConstancia(constancia);
      return;
    }

    this.datosCapturados.set({});
    this.constanciaElegida.set(constancia);
  }

  volverAlCatalogo(): void {
    this.constanciaElegida.set(null);
    this.erroresDeCampos.set({});
  }

  capturar(clave: string, valor: string): void {
    this.datosCapturados.update((datos) => ({ ...datos, [clave]: valor }));
  }

  /**
   * Descarga la constancia. El 409 —sin domicilio, con multas pendientes— y el
   * 422 de los campos traen el motivo en el cuerpo, pero en una peticion `blob`
   * ese cuerpo tambien llega como Blob y el interceptor no puede leerlo: se lee
   * aqui, para que el delegado sepa QUE le falta en vez de un "no se pudo".
   */
  emitirConstancia(constancia: ConstanciaDisponible): void {
    const ciudadano = this.paraConstancia();
    if (!ciudadano || !constancia.disponible || this.constanciaEnCurso()) return;

    this.constanciaEnCurso.set(constancia.clave);
    this.erroresDeCampos.set({});

    this.servicio.constancia(ciudadano.id, constancia.clave, this.datosCapturados()).subscribe({
      next: (blob) => {
        this.descargar(blob, `constancia-${constancia.clave}-${ciudadano.id}.docx`);
        this.constanciaEnCurso.set(null);
        this.cerrarConstancias();
      },
      error: async (error: unknown) => {
        this.constanciaEnCurso.set(null);

        const cuerpo = await cuerpoDelError(error);
        const errores = erroresPorCampo(cuerpo);

        if (Object.keys(errores).length > 0) {
          this.erroresDeCampos.set(errores);
          return;
        }

        this.avisos.advertencia(
          cuerpo?.message ?? 'No se pudo emitir la constancia.',
          'No se emitió la constancia',
        );
      },
    });
  }

  private descargar(blob: Blob, nombre: string): void {
    const url = URL.createObjectURL(blob);
    const enlace = document.createElement('a');
    enlace.href = url;
    enlace.download = nombre;
    enlace.click();
    URL.revokeObjectURL(url);
  }

  private recargar(): void {
    this.cargar(this.ultimoEstado);
  }

  /** Quita filtros y búsqueda y vuelve a la primera página, conservando el orden. */
  private volverAlListadoCompleto(): void {
    this.filtroGrupo.set(null);
    this.filtroEstatus.set(null);
    this.filtroActivo.set(1);
    this.tabla()?.limpiarBusqueda();
    this.cargar({ page: 1, per_page: this.ultimoEstado.per_page, sort: this.ultimoEstado.sort });
  }

  abrirAlta(): void {
    this.editando.set(null);
    this.erroresGenerales.set([]);
    this.dialogoAbierto.set(true);
  }

  /**
   * Ficha de solo lectura. No pide nada al servidor: la fila que la tabla
   * acaba de pintar ya trae el recurso entero.
   */
  abrirDetalle(ciudadano: Ciudadano): void {
    this.detalle.set(ciudadano);
  }

  cerrarDetalle(): void {
    this.detalle.set(null);
  }

  /**
   * Del vistazo a la correccion sin volver a la tabla: el caso normal es abrir
   * la ficha, notar que falta el telefono y quererlo capturar ahi mismo.
   */
  editarDesdeDetalle(): void {
    const ciudadano = this.detalle();
    if (!ciudadano) return;

    this.cerrarDetalle();
    this.abrirEdicion(ciudadano);
  }

  abrirEdicion(ciudadano: Ciudadano): void {
    this.editando.set(ciudadano);
    this.erroresGenerales.set([]);
    this.dialogoAbierto.set(true);
  }

  /**
   * Rellena el formulario cuando el dialogo YA esta en pantalla (`onShow`), no
   * al pulsar el boton.
   *
   * El contenido del `p-dialog` no existe hasta que se abre. Si se escribe antes,
   * `p-datepicker` recibe el valor cuando todavia no tiene su input y luego no
   * vuelve a repintarlo: el control guarda la fecha pero el campo se ve VACIO.
   * El usuario acaba guardando una fecha que nunca vio.
   */
  poblarFormulario(): void {
    const c = this.editando();

    this.formulario.reset({
      nombre: c?.nombre ?? '',
      apellido_p: c?.apellido_p ?? '',
      apellido_m: c?.apellido_m ?? '',
      fecha_nacimiento: aFechaLocal(c?.fecha_nacimiento),
      // En un alta se propone hoy como fecha de ingreso, que es el caso normal.
      fecha_ingreso: c ? aFechaLocal(c.fecha_ingreso) : hoySinHora(),
      grupo: c?.grupo ?? null,
      vive_pueblo: c?.vive_pueblo ?? null,
      representante: c?.representante ?? '',
      id_status: c?.id_status ?? null,
      curp: c?.curp ?? '',
      telefono: c?.telefono ?? '',
      domicilio: c?.domicilio ?? '',
    });
  }

  /**
   * Descripcion del estatus elegido, igual que el textarea deshabilitado del
   * sistema actual.
   *
   * Va como `computed` sobre un signal, no como metodo llamado desde la
   * plantilla: en modo zoneless un metodo solo se reevalua cuando corre la
   * deteccion de cambios de este componente, y elegir una opcion en el
   * desplegable no la garantiza. Con signals la vista se actualiza siempre.
   */
  private readonly idStatusElegido = toSignal(this.formulario.controls.id_status.valueChanges, {
    initialValue: null,
  });

  /**
   * Fecha de nacimiento elegida, para acotar el selector de la fecha de ingreso
   * y que la regla se vea antes de intentar guardar.
   */
  private readonly nacimientoElegido = toSignal(
    this.formulario.controls.fecha_nacimiento.valueChanges,
    { initialValue: null },
  );

  readonly minimoIngreso = computed(() => this.nacimientoElegido() ?? undefined);

  readonly descripcionEstatus = computed(
    () => this.catalogoEstatus().find((e) => e.id === this.idStatusElegido())?.descripcion ?? '',
  );

  guardar(): void {
    limpiarErroresApi(this.formulario);
    this.erroresGenerales.set([]);

    if (this.formulario.invalid) {
      this.formulario.markAllAsTouched();
      return;
    }

    const v = this.formulario.getRawValue();
    const cuerpo: GuardarCiudadano = {
      nombre: v.nombre.trim(),
      apellido_p: v.apellido_p.trim(),
      // Los opcionales van como null, no como cadena vacia: el backend los
      // valida con `nullable`, y '' no es null para una regla de tamano.
      apellido_m: v.apellido_m.trim() || null,
      fecha_nacimiento: v.fecha_nacimiento ? aIsoLocal(v.fecha_nacimiento) : null,
      fecha_ingreso: v.fecha_ingreso ? aIsoLocal(v.fecha_ingreso) : null,
      grupo: v.grupo!,
      vive_pueblo: v.vive_pueblo!,
      representante: v.representante.trim(),
      id_status: v.id_status!,
      curp: v.curp.trim().toUpperCase() || null,
      telefono: v.telefono.trim() || null,
      domicilio: v.domicilio.trim() || null,
    };

    this.guardando.set(true);
    const enEdicion = this.editando();
    const peticion = enEdicion
      ? this.servicio.actualizar(enEdicion.id, cuerpo)
      : this.servicio.crear(cuerpo);

    peticion.subscribe({
      next: () => {
        this.guardando.set(false);
        this.dialogoAbierto.set(false);
        this.avisos.exito(enEdicion ? 'Ciudadano actualizado.' : 'Ciudadano registrado.');

        if (enEdicion) {
          this.recargar();
        } else {
          // Tras un ALTA se limpian filtros y busqueda. Si no, un ciudadano
          // nuevo del grupo 1 creado mientras el filtro muestra el grupo 3
          // desaparece de la pantalla justo despues de guardarlo, y parece que
          // no se guardo.
          this.volverAlListadoCompleto();
        }
      },
      error: (error: unknown) => {
        this.guardando.set(false);
        this.erroresGenerales.set(aplicarErroresApi(this.formulario, error));
      },
    });
  }

  /** Viendo la lista de bajas, la segunda acción reactiva en vez de dar de baja. */
  readonly viendoBajas = computed(() => this.filtroActivo() === 0);

  alternarBaja(ciudadano: Ciudadano): void {
    if (this.viendoBajas()) {
      this.reactivar(ciudadano);
      return;
    }

    this.confirmacion.confirm({
      header: 'Dar de baja',
      // Se dice lo que realmente ocurre: es un borrado logico, el ciudadano
      // sigue en el padron con su historial de multas, cargos y documentos.
      message: `¿Dar de baja a ${ciudadano.nombre_completo}? Dejará de aparecer en el listado, pero se conserva su historial y podrá reactivarlo desde el filtro «Dados de baja».`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Dar de baja',
      rejectLabel: 'Cancelar',
      acceptButtonStyleClass: 'p-button-danger',
      rejectButtonProps: { severity: 'secondary', outlined: true },
      accept: () => {
        this.servicio.darDeBaja(ciudadano.id).subscribe({
          next: () => {
            this.avisos.exito('Ciudadano dado de baja.');
            this.recargar();
          },
        });
      },
    });
  }

  /**
   * Reactivar no necesita confirmacion: no destruye nada y se deshace dando de
   * baja otra vez. Pedir confirmacion para todo entrena al usuario a aceptar sin
   * leer, y entonces la confirmacion que si importa tampoco se lee.
   */
  private reactivar(ciudadano: Ciudadano): void {
    this.servicio.actualizar(ciudadano.id, { activo: true }).subscribe({
      next: () => {
        this.avisos.exito(`${ciudadano.nombre_completo} está activo de nuevo.`);
        this.recargar();
      },
    });
  }

  mensaje(campo: keyof FormularioCiudadano, etiqueta: string, genero: Genero = 'm'): string | null {
    const control = this.formulario.controls[campo];

    // `pattern` produce un mensaje generico inutil para CURP y telefono.
    if (control.touched && control.errors?.['pattern'] && !control.errors?.['servidor']) {
      if (campo === 'curp') return 'La CURP debe tener 18 caracteres con el formato oficial.';
      if (campo === 'telefono') return 'El teléfono solo admite dígitos, espacios y + - ( ).';
    }

    // El error cruzado vive en el grupo, no en el control; se pinta bajo la
    // fecha de ingreso, que es la que hay que corregir.
    if (
      campo === 'fecha_ingreso' &&
      control.touched &&
      !control.errors?.['servidor'] &&
      this.formulario.errors?.['ingresoAntesDeNacer']
    ) {
      return 'La fecha de ingreso no puede ser anterior a la de nacimiento.';
    }

    return mensajeDeControl(control, etiqueta, genero);
  }
}

/**
 * Cuerpo JSON de un error de una peticion `blob`. Llega como Blob, asi que hay
 * que leerlo antes de poder mostrarlo.
 */
async function cuerpoDelError(
  error: unknown,
): Promise<{ message?: string; errors?: Record<string, string[]> } | null> {
  const cuerpo = (error as { error?: unknown })?.error;

  if (cuerpo instanceof Blob) {
    try {
      return JSON.parse(await cuerpo.text());
    } catch {
      return null;
    }
  }

  return null;
}

/** Errores del 422, aplanados a un mensaje por campo. */
function erroresPorCampo(
  cuerpo: { errors?: Record<string, string[]> } | null,
): Record<string, string> {
  const errores: Record<string, string> = {};

  for (const [campo, mensajes] of Object.entries(cuerpo?.errors ?? {})) {
    if (mensajes?.[0]) errores[campo] = mensajes[0];
  }

  return errores;
}
