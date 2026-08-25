import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import {
  FormControl,
  FormGroup,
  FormsModule,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { ConfirmationService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DatePickerModule } from 'primeng/datepicker';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { SelectModule } from 'primeng/select';
import { firstValueFrom } from 'rxjs';

import { Documento, SubirDocumento, TIPOS_DOCUMENTO, TipoDocumento } from '../../core/api/modelos';
import { AuthService } from '../../core/auth/auth.service';
import { ConexionService } from '../../core/ui/conexion.service';
import { NotificacionesService } from '../../core/ui/notificaciones.service';
import { SelectorCiudadano } from '../../shared/ciudadano/selector-ciudadano';
import {
  Genero,
  aplicarErroresApi,
  limpiarErroresApi,
  mensajeDeControl,
} from '../../shared/formulario/errores-api';
import { aIsoLocal, hoySinHora } from '../../shared/formulario/fechas';
import { LADO_MAXIMO, comprimirImagen, esImagenComprimible } from '../../shared/imagen/comprimir';
import { ColumnaTabla } from '../../shared/tabla/columna';
import { EstadoTabla, Tabla } from '../../shared/tabla/tabla';
import { DocumentosService } from './documentos.service';

interface FormularioDocumento {
  ciudadanos_id: FormControl<number | null>;
  tipo_documento: FormControl<TipoDocumento | null>;
  descripcion: FormControl<string>;
  fecha_emitida: FormControl<Date | null>;
  nombre_delegado: FormControl<string>;
}


/**
 * Misma lista blanca que `config('delegacion.documentos.extensiones')`. Aqui es
 * cortesia —avisar antes de subir 200 MB para nada—; la autoridad es el
 * servidor, que ademas comprueba el MIME real con finfo.
 */
const EXTENSIONES = ['pdf', 'jpg', 'jpeg', 'png', 'webp', 'doc', 'docx', 'xls', 'xlsx'] as const;

/** `DOCUMENTOS_MAX_KB` del backend: 256 MB. */
const MAXIMO_BYTES = 262144 * 1024;

/**
 * A partir de aqui se avisa de que el escaneo es innecesariamente grande. No
 * bloquea: solo sugiere reescanear en escala de grises, que es lo que de verdad
 * arregla un PDF de 40 MB.
 */
const AVISO_BYTES = 10 * 1024 * 1024;

const OPCIONES_TIPO = TIPOS_DOCUMENTO.map((t) => ({ label: t, value: t }));

/** Bytes a algo legible. La API los manda crudos, y en `null` para lo importado. */
export function formatearTamano(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined) return '—';
  if (bytes < 1024) return `${bytes} B`;

  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(0)} KB`;

  return `${(kb / 1024).toFixed(1)} MB`;
}

/**
 * Como se puede mostrar el archivo. Se mira primero la extension del nombre y
 * despues el MIME: los documentos importados del sistema Java tienen
 * `mime_type` en `null`, y sin esto todos caerian en «no previsualizable».
 */
export function tipoDeVista(nombre: string, mime: string | null): 'pdf' | 'imagen' | 'otro' {
  const extension = nombre.split('.').pop()?.toLowerCase() ?? '';

  if (extension === 'pdf' || mime === 'application/pdf') return 'pdf';
  if (['jpg', 'jpeg', 'png', 'webp'].includes(extension)) return 'imagen';
  if (mime?.startsWith('image/')) return 'imagen';

  return 'otro';
}

@Component({
  selector: 'app-documentos',
  imports: [
    Tabla,
    SelectorCiudadano,
    ReactiveFormsModule,
    FormsModule,
    DialogModule,
    ButtonModule,
    InputTextModule,
    SelectModule,
    DatePickerModule,
    MessageModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './documentos.html',
})
export class Documentos {
  private readonly servicio = inject(DocumentosService);
  private readonly avisos = inject(NotificacionesService);

  /**
   * Modo consulta (§4.2): sin red, guardar no llega a ninguna parte. El boton se
   * deshabilita aqui tambien, no solo en la tabla: el dialogo puede quedar
   * abierto cuando la conexion se cae.
   */
  protected readonly sinConexion = inject(ConexionService).sinConexion;
  private readonly confirmacion = inject(ConfirmationService);
  private readonly sanitizador = inject(DomSanitizer);
  private readonly auth = inject(AuthService);

  private readonly tabla = viewChild<Tabla<Documento>>('tabla');

  readonly hoy = hoySinHora();
  readonly extensionesTexto = EXTENSIONES.join(', ');

  readonly filas = signal<Documento[]>([]);
  readonly total = signal(0);
  readonly cargando = signal(true);

  readonly opcionesTipo = OPCIONES_TIPO;
  readonly filtroCiudadano = signal<number | null>(null);
  readonly filtroTipo = signal<TipoDocumento | null>(null);

  readonly dialogoAbierto = signal(false);
  readonly guardando = signal(false);
  readonly erroresGenerales = signal<string[]>([]);

  /** Archivo elegido en el diálogo de alta. No es parte del `FormGroup`. */
  readonly archivo = signal<File | null>(null);
  readonly errorArchivo = signal<string | null>(null);
  readonly avisoArchivo = signal<string | null>(null);
  /** Informativo, no una advertencia: lo que la aplicación va a hacer sola. */
  readonly notaArchivo = signal<string | null>(null);

  // --- Visor ---------------------------------------------------------------
  readonly visorAbierto = signal(false);
  readonly viendo = signal<Documento | null>(null);
  readonly cargandoArchivo = signal(false);
  readonly vista = signal<'pdf' | 'imagen' | 'otro' | 'error'>('otro');
  readonly urlSegura = signal<SafeResourceUrl | null>(null);

  /** El object URL sin sanear, que es el que hay que revocar. */
  private urlObjeto: string | null = null;

  private ultimoEstado: EstadoTabla = { page: 1, per_page: 25 };

  constructor() {
    // Si se cierra la pantalla con el visor abierto, el blob se queda en memoria.
    inject(DestroyRef).onDestroy(() => this.liberarArchivo());
  }

  /**
   * `ordenable` solo en la lista blanca del backend: fecha_emitida,
   * tipo_documento e id.
   */
  readonly columnas: ColumnaTabla<Documento>[] = [
    { campo: 'ciudadano.nombre_completo', encabezado: 'Ciudadano', prioridad: 'siempre' },
    { campo: 'nombre_documento', encabezado: 'Archivo', prioridad: 'siempre' },
    {
      campo: 'tipo_documento',
      encabezado: 'Tipo',
      ordenable: true,
      prioridad: 'md',
      ancho: '9rem',
      alinear: 'centro',
    },
    { campo: 'descripcion', encabezado: 'Descripción', prioridad: 'lg' },
    {
      campo: 'fecha_emitida',
      encabezado: 'Emitido',
      tipo: 'fecha',
      ordenable: true,
      prioridad: 'md',
      ancho: '8rem',
      alinear: 'centro',
    },
    {
      campo: 'tamano_bytes',
      encabezado: 'Tamaño',
      valor: (documento) => formatearTamano(documento.tamano_bytes),
      prioridad: 'lg',
      ancho: '7rem',
      alinear: 'derecha',
    },
    { campo: 'nombre_delegado', encabezado: 'Registró', prioridad: 'lg' },
  ];

  readonly formulario = new FormGroup<FormularioDocumento>({
    ciudadanos_id: new FormControl<number | null>(null, { validators: [Validators.required] }),
    tipo_documento: new FormControl<TipoDocumento | null>(null, {
      validators: [Validators.required],
    }),
    descripcion: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(255)],
    }),
    fecha_emitida: new FormControl<Date | null>(null, { validators: [Validators.required] }),
    nombre_delegado: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(255)],
    }),
  });

  cargar(estado: EstadoTabla): void {
    this.ultimoEstado = estado;
    this.cargando.set(true);

    this.servicio.listar({ ...estado, ...this.filtros() }).subscribe({
      next: (respuesta) => {
        this.filas.set(respuesta.data);
        this.total.set(respuesta.meta.total);
        this.cargando.set(false);
      },
      error: () => this.cargando.set(false),
    });
  }

  private filtros() {
    return {
      ciudadano_id: this.filtroCiudadano() ?? undefined,
      tipo_documento: this.filtroTipo() ?? undefined,
    };
  }

  aplicarFiltros(): void {
    this.tabla()?.irAPrimeraPagina();
    this.cargar({ ...this.ultimoEstado, page: 1 });
  }

  /** El índice completo de documentos, no la página visible. */
  /**
   * Una sola peticion a `/documentos/exportar`, con los filtros vigentes. Antes
   * recorria las paginas de 200 en 200 porque el backend no tenia otra forma de
   * dar el listado completo (§1.7).
   */
  readonly exportarTodo = async (): Promise<Documento[]> =>
    firstValueFrom(
      this.servicio.exportar({
        sort: this.ultimoEstado.sort,
        q: this.ultimoEstado.q,
        ...this.filtros(),
      }),
    );

  private recargar(): void {
    this.cargar(this.ultimoEstado);
  }

  private volverAlListadoCompleto(): void {
    this.filtroCiudadano.set(null);
    this.filtroTipo.set(null);
    this.tabla()?.irAPrimeraPagina();
    this.cargar({ page: 1, per_page: this.ultimoEstado.per_page, sort: this.ultimoEstado.sort });
  }

  // --- Alta ----------------------------------------------------------------

  abrirAlta(): void {
    this.archivo.set(null);
    this.errorArchivo.set(null);
    this.avisoArchivo.set(null);
    this.notaArchivo.set(null);
    this.erroresGenerales.set([]);
    this.dialogoAbierto.set(true);
  }

  /** Se rellena en `(onShow)`, con el diálogo ya montado. */
  poblarFormulario(): void {
    this.formulario.reset({
      ciudadanos_id: null,
      tipo_documento: null,
      descripcion: '',
      fecha_emitida: hoySinHora(),
      // Quien registra es quien tiene la sesión abierta; se puede corregir.
      nombre_delegado: this.auth.usuario()?.username ?? '',
    });
  }

  /**
   * Comprueba extensión y tamaño **antes** de subir.
   *
   * El servidor rechazaría igual, pero después de que el archivo haya viajado
   * entero: con un escaneo de 40 MB por un internet rural, eso son varios
   * minutos para acabar en un 422.
   */
  alElegirArchivo(evento: Event): void {
    const entrada = evento.target as HTMLInputElement;
    const elegido = entrada.files?.[0] ?? null;

    this.errorArchivo.set(null);
    this.avisoArchivo.set(null);
    this.notaArchivo.set(null);
    this.archivo.set(elegido);

    if (!elegido) return;

    const extension = elegido.name.split('.').pop()?.toLowerCase() ?? '';
    if (!EXTENSIONES.includes(extension as (typeof EXTENSIONES)[number])) {
      this.archivo.set(null);
      entrada.value = '';
      this.errorArchivo.set(`Solo se admiten archivos ${this.extensionesTexto}.`);
      return;
    }

    if (elegido.size > MAXIMO_BYTES) {
      this.archivo.set(null);
      entrada.value = '';
      this.errorArchivo.set(
        `El archivo pesa ${formatearTamano(elegido.size)} y el máximo son ${formatearTamano(MAXIMO_BYTES)}.`,
      );
      return;
    }

    // Una imagen grande se arregla sola al subirla (Capa 1 del §5); un PDF no,
    // y ahí lo único que ayuda es reescanearlo. Son dos mensajes distintos
    // porque son dos situaciones distintas.
    if (esImagenComprimible(elegido)) {
      this.notaArchivo.set(
        `Pesa ${formatearTamano(elegido.size)}. Se reducirá a ${LADO_MAXIMO} px de lado mayor antes de subirla, sin que tenga que hacer nada.`,
      );
      return;
    }

    if (elegido.size > AVISO_BYTES) {
      this.avisoArchivo.set(
        `Pesa ${formatearTamano(elegido.size)}. Subirlo puede tardar; si es un escaneo, reescanearlo en escala de grises o a menor resolución lo reduce mucho.`,
      );
    }
  }

  nombreArchivo(): string {
    const elegido = this.archivo();
    return elegido
      ? `${elegido.name} · ${formatearTamano(elegido.size)}`
      : 'Ningún archivo elegido';
  }

  /**
   * Es `async` por la compresión: la imagen se reduce **antes** de salir a la
   * red (Capa 1 del §5). El `await` ocurre con el botón ya en «cargando», así que
   * el usuario no puede pulsarlo dos veces mientras trabaja el canvas.
   */
  async guardar(): Promise<void> {
    limpiarErroresApi(this.formulario);
    this.erroresGenerales.set([]);

    const elegido = this.archivo();
    if (!elegido) {
      this.errorArchivo.set('Elija el archivo que va a subir.');
    }

    if (this.formulario.invalid || !elegido) {
      this.formulario.markAllAsTouched();
      return;
    }

    this.guardando.set(true);

    const resultado = await comprimirImagen(elegido);
    if (resultado.comprimida) {
      this.avisos.info(
        `Imagen reducida de ${formatearTamano(resultado.bytesOriginales)} a ${formatearTamano(resultado.bytesFinales)} antes de subirla.`,
        'Optimizada',
      );
    }

    const v = this.formulario.getRawValue();
    const datos: SubirDocumento = {
      file: resultado.archivo,
      tipo_documento: v.tipo_documento!,
      descripcion: v.descripcion.trim(),
      fecha_emitida: aIsoLocal(v.fecha_emitida!),
      nombre_delegado: v.nombre_delegado.trim(),
      ciudadanos_id: v.ciudadanos_id!,
    };

    this.servicio.subir(datos).subscribe({
      next: () => {
        this.guardando.set(false);
        this.dialogoAbierto.set(false);
        this.avisos.exito('Documento subido.');
        this.volverAlListadoCompleto();
      },
      error: (error: unknown) => {
        this.guardando.set(false);
        // El 422 de `file` no tiene control propio: cae en la lista general.
        this.erroresGenerales.set(aplicarErroresApi(this.formulario, error));
      },
    });
  }

  // --- Visor ---------------------------------------------------------------

  /**
   * Abre el archivo.
   *
   * `url_archivo` exige el header `Authorization`, así que **no sirve como `src`**:
   * hay que traer el binario y envolverlo en un object URL. Ese object URL vive
   * hasta que alguien lo revoca; el visor del sistema Java nunca lo hace y por eso
   * va acumulando megabytes según se abren documentos.
   */
  abrirVisor(documento: Documento): void {
    this.liberarArchivo();
    this.viendo.set(documento);
    this.visorAbierto.set(true);
    this.cargandoArchivo.set(true);

    this.servicio.descargar(documento.id).subscribe({
      next: (blob) => {
        this.urlObjeto = URL.createObjectURL(blob);
        this.urlSegura.set(this.sanitizador.bypassSecurityTrustResourceUrl(this.urlObjeto));
        this.vista.set(tipoDeVista(documento.nombre_documento, documento.mime_type));
        this.cargandoArchivo.set(false);
      },
      error: () => {
        // Pasa con los documentos importados cuyo binario no se migró. El
        // interceptor avisa, pero con su texto genérico: en una petición `blob`
        // el cuerpo del error también llega como Blob y su `message` no se puede
        // leer. Por eso el diálogo explica aquí lo que ocurre.
        this.vista.set('error');
        this.cargandoArchivo.set(false);
      },
    });
  }

  cerrarVisor(): void {
    this.visorAbierto.set(false);
    this.liberarArchivo();
  }

  /** Descarga a disco lo que ya está en memoria: no se vuelve a pedir al servidor. */
  descargarArchivo(): void {
    const url = this.urlObjeto;
    const documento = this.viendo();
    if (!url || !documento) return;

    const enlace = document.createElement('a');
    enlace.href = url;
    enlace.download = documento.nombre_documento;
    enlace.click();
  }

  private liberarArchivo(): void {
    if (this.urlObjeto) URL.revokeObjectURL(this.urlObjeto);
    this.urlObjeto = null;
    this.urlSegura.set(null);
    this.vista.set('otro');
  }

  // --- Borrado -------------------------------------------------------------

  /**
   * El borrado es FÍSICO. El servidor conserva el binario si otro documento
   * comparte su hash (deduplicación), pero la fila desaparece igualmente.
   */
  confirmarBorrado(documento: Documento): void {
    this.confirmacion.confirm({
      header: 'Eliminar documento',
      message: `¿Eliminar «${documento.nombre_documento}»? Se elimina definitivamente, junto con el archivo: no se puede recuperar.`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Eliminar',
      rejectLabel: 'Cancelar',
      acceptButtonStyleClass: 'p-button-danger',
      rejectButtonProps: { severity: 'secondary', outlined: true },
      accept: () => {
        this.servicio.eliminar(documento.id).subscribe({
          next: () => {
            this.avisos.exito('Documento eliminado.');
            this.recargar();
          },
        });
      },
    });
  }

  mensaje(campo: keyof FormularioDocumento, etiqueta: string, genero: Genero = 'm'): string | null {
    return mensajeDeControl(this.formulario.controls[campo], etiqueta, genero);
  }
}
