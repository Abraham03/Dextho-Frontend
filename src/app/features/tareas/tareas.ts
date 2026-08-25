import {
  ChangeDetectionStrategy,
  Component,
  computed,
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
import { ConfirmationService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DatePickerModule } from 'primeng/datepicker';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { SelectModule } from 'primeng/select';
import { TextareaModule } from 'primeng/textarea';
import { firstValueFrom } from 'rxjs';

import {
  SITUACIONES_TAREA,
  SituacionTarea,
  GuardarTarea,
  PRIORIDADES_TAREA,
  PrioridadTarea,
  Tarea,
} from '../../core/api/modelos';
import { ConexionService } from '../../core/ui/conexion.service';
import { NotificacionesService } from '../../core/ui/notificaciones.service';
import {
  Genero,
  aplicarErroresApi,
  limpiarErroresApi,
  mensajeDeControl,
} from '../../shared/formulario/errores-api';
import { aFechaLocal, aIsoLocal, hoySinHora } from '../../shared/formulario/fechas';
import { ColumnaTabla } from '../../shared/tabla/columna';
import { EstadoTabla, Tabla } from '../../shared/tabla/tabla';
import { TareasService } from './tareas.service';

interface FormularioTarea {
  nombre: FormControl<string>;
  descripcion: FormControl<string>;
  situacion: FormControl<SituacionTarea | null>;
  prioridad: FormControl<PrioridadTarea | null>;
  fecha_creado: FormControl<Date | null>;
}

/** Freno de la exportacion, igual que en ciudadanos: 20 paginas y para. */

/** Los dos enums cerrados que valida el backend, ya listos para `p-select`. */
const OPCIONES_SITUACION = SITUACIONES_TAREA.map((valor) => ({ label: valor, value: valor }));
const OPCIONES_PRIORIDAD = PRIORIDADES_TAREA.map((valor) => ({ label: valor, value: valor }));

@Component({
  selector: 'app-tareas',
  imports: [
    Tabla,
    ReactiveFormsModule,
    FormsModule,
    DialogModule,
    ButtonModule,
    InputTextModule,
    TextareaModule,
    SelectModule,
    DatePickerModule,
    MessageModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './tareas.html',
})
export class Tareas {
  private readonly servicio = inject(TareasService);
  private readonly avisos = inject(NotificacionesService);

  /**
   * Modo consulta (§4.2): sin red, guardar no llega a ninguna parte. El boton se
   * deshabilita aqui tambien, no solo en la tabla: el dialogo puede quedar
   * abierto cuando la conexion se cae.
   */
  protected readonly sinConexion = inject(ConexionService).sinConexion;
  private readonly confirmacion = inject(ConfirmationService);

  private readonly tabla = viewChild<Tabla<Tarea>>('tabla');

  /** Una tarea no se «crea» en el futuro. */
  readonly hoy = hoySinHora();

  readonly filas = signal<Tarea[]>([]);
  readonly total = signal(0);
  readonly cargando = signal(true);

  readonly opcionesSituacion = OPCIONES_SITUACION;
  readonly opcionesPrioridad = OPCIONES_PRIORIDAD;

  readonly filtroSituacion = signal<SituacionTarea | null>(null);
  readonly filtroPrioridad = signal<PrioridadTarea | null>(null);
  /** Nunca es nulo: siempre se mira una de las dos listas (ver `opcionesActivo`). */
  readonly filtroActivo = signal<0 | 1>(1);

  /**
   * Dos opciones, por el mismo motivo que en ciudadanos: `?activo=` acepta 0 o
   * 1, y OMITIRLO no significa «todas» sino «solo las activas». Una opcion
   * «Todas» ensenaria solo las activas bajo una etiqueta que promete lo
   * contrario.
   */
  readonly opcionesActivo = [
    { label: 'Activas', value: 1 as const },
    { label: 'Archivadas', value: 0 as const },
  ];

  readonly dialogoAbierto = signal(false);
  readonly guardando = signal(false);
  readonly editando = signal<Tarea | null>(null);
  readonly erroresGenerales = signal<string[]>([]);

  private ultimoEstado: EstadoTabla = { page: 1, per_page: 25 };

  /**
   * `ordenable` solo en la lista blanca del backend: nombre, fecha_creado,
   * prioridad e id.
   *
   * **`prioridad` se queda fuera a proposito.** El servidor ordena por el valor
   * guardado, que es texto: saldria Alta, Baja, Media —alfabetico— cuando quien
   * pulsa esa cabecera espera Alta, Media, Baja. Para juntar las urgentes esta
   * el filtro, que si hace lo que promete.
   */
  readonly columnas: ColumnaTabla<Tarea>[] = [
    { campo: 'nombre', encabezado: 'Tarea', ordenable: true, prioridad: 'siempre' },
    { campo: 'descripcion', encabezado: 'Descripción', prioridad: 'lg' },
    { campo: 'situacion', encabezado: 'Situación', ancho: '9rem', alinear: 'centro' },
    {
      campo: 'prioridad',
      encabezado: 'Prioridad',
      prioridad: 'md',
      ancho: '8rem',
      alinear: 'centro',
    },
    {
      campo: 'fecha_creado',
      encabezado: 'F. Creación',
      tipo: 'fecha',
      ordenable: true,
      prioridad: 'md',
      ancho: '9rem',
      alinear: 'centro',
    },
  ];

  readonly formulario = new FormGroup<FormularioTarea>({
    nombre: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(255)],
    }),
    descripcion: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(255)],
    }),
    situacion: new FormControl<SituacionTarea | null>(null, { validators: [Validators.required] }),
    prioridad: new FormControl<PrioridadTarea | null>(null, { validators: [Validators.required] }),
    fecha_creado: new FormControl<Date | null>(null),
  });

  /** Lo llama la tabla al cambiar pagina u orden. */
  cargar(estado: EstadoTabla): void {
    this.ultimoEstado = estado;
    this.cargando.set(true);

    this.servicio
      .listar({
        ...estado,
        situacion: this.filtroSituacion() ?? undefined,
        prioridad: this.filtroPrioridad() ?? undefined,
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

  /** Al cambiar un filtro se vuelve a la pagina 1, paginador incluido. */
  aplicarFiltros(): void {
    this.tabla()?.irAPrimeraPagina();
    this.cargar({ ...this.ultimoEstado, page: 1 });
  }

  /**
   * Filas del Excel y del PDF: todas las que coinciden con los filtros, no la
   * pagina visible. Ver `proveedorExportacion` en la tabla generica.
   */
  /**
   * Una sola peticion a `/tareas/exportar`, con los filtros vigentes. Antes
   * recorria las paginas de 200 en 200 porque el backend no tenia otra forma de
   * dar el listado completo (§1.7).
   */
  readonly exportarTodo = async (): Promise<Tarea[]> =>
    firstValueFrom(
      this.servicio.exportar({
        sort: this.ultimoEstado.sort,
        q: this.ultimoEstado.q,
        situacion: this.filtroSituacion() ?? undefined,
        prioridad: this.filtroPrioridad() ?? undefined,
        activo: this.filtroActivo(),
      }),
    );

  private recargar(): void {
    this.cargar(this.ultimoEstado);
  }

  /** Quita los filtros y vuelve a la primera pagina, conservando el orden. */
  private volverAlListadoCompleto(): void {
    this.filtroSituacion.set(null);
    this.filtroPrioridad.set(null);
    this.filtroActivo.set(1);
    this.tabla()?.irAPrimeraPagina();
    this.cargar({ page: 1, per_page: this.ultimoEstado.per_page, sort: this.ultimoEstado.sort });
  }

  abrirAlta(): void {
    this.editando.set(null);
    this.erroresGenerales.set([]);
    this.dialogoAbierto.set(true);
  }

  abrirEdicion(tarea: Tarea): void {
    this.editando.set(tarea);
    this.erroresGenerales.set([]);
    this.dialogoAbierto.set(true);
  }

  /**
   * Se rellena en `(onShow)`, con el dialogo ya en pantalla: el contenido de un
   * `p-dialog` no existe hasta que se abre y el `p-datepicker` no repinta un
   * valor que reciba antes.
   */
  poblarFormulario(): void {
    const t = this.editando();

    this.formulario.reset({
      nombre: t?.nombre ?? '',
      descripcion: t?.descripcion ?? '',
      // Una tarea nueva nace pendiente; es lo que ocurre en el 100 % de los casos.
      situacion: t?.situacion ?? 'Pendiente',
      prioridad: t?.prioridad ?? 'Media',
      fecha_creado: t ? aFechaLocal(t.fecha_creado) : hoySinHora(),
    });
  }

  guardar(): void {
    limpiarErroresApi(this.formulario);
    this.erroresGenerales.set([]);

    if (this.formulario.invalid) {
      this.formulario.markAllAsTouched();
      return;
    }

    const v = this.formulario.getRawValue();
    const cuerpo: GuardarTarea = {
      nombre: v.nombre.trim(),
      descripcion: v.descripcion.trim(),
      situacion: v.situacion!,
      prioridad: v.prioridad!,
    };

    // `fecha_creado` es opcional en la API: si no va, el servidor pone hoy. Solo
    // se envia cuando hay valor, para no mandar un null que la regla `date`
    // rechazaria.
    if (v.fecha_creado) cuerpo.fecha_creado = aIsoLocal(v.fecha_creado);

    this.guardando.set(true);
    const enEdicion = this.editando();
    const peticion = enEdicion
      ? this.servicio.actualizar(enEdicion.id, cuerpo)
      : this.servicio.crear(cuerpo);

    peticion.subscribe({
      next: () => {
        this.guardando.set(false);
        this.dialogoAbierto.set(false);
        this.avisos.exito(enEdicion ? 'Tarea actualizada.' : 'Tarea registrada.');

        if (enEdicion) {
          this.recargar();
        } else {
          // Igual que en ciudadanos: una tarea nueva «Pendiente» creada mientras
          // el filtro muestra las «Completadas» desapareceria al guardarla, y
          // parece que no se guardo.
          this.volverAlListadoCompleto();
        }
      },
      error: (error: unknown) => {
        this.guardando.set(false);
        this.erroresGenerales.set(aplicarErroresApi(this.formulario, error));
      },
    });
  }

  /** Viendo las archivadas, la segunda accion restaura en vez de archivar. */
  readonly viendoArchivadas = computed(() => this.filtroActivo() === 0);

  alternarArchivado(tarea: Tarea): void {
    if (this.viendoArchivadas()) {
      this.restaurar(tarea);
      return;
    }

    this.confirmacion.confirm({
      header: 'Archivar tarea',
      // Se dice lo que de verdad ocurre: no se borra nada.
      message: `¿Archivar «${tarea.nombre}»? Dejará de aparecer en el listado, pero se conserva y puede restaurarla desde el filtro «Archivadas».`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Archivar',
      rejectLabel: 'Cancelar',
      acceptButtonStyleClass: 'p-button-danger',
      rejectButtonProps: { severity: 'secondary', outlined: true },
      accept: () => {
        this.servicio.archivar(tarea.id).subscribe({
          next: () => {
            this.avisos.exito('Tarea archivada.');
            this.recargar();
          },
        });
      },
    });
  }

  /** Restaurar no destruye nada y se deshace archivando otra vez: no se pregunta. */
  private restaurar(tarea: Tarea): void {
    this.servicio.actualizar(tarea.id, { activo: true }).subscribe({
      next: () => {
        this.avisos.exito(`«${tarea.nombre}» vuelve al listado.`);
        this.recargar();
      },
    });
  }

  mensaje(campo: keyof FormularioTarea, etiqueta: string, genero: Genero = 'm'): string | null {
    return mensajeDeControl(this.formulario.controls[campo], etiqueta, genero);
  }
}
