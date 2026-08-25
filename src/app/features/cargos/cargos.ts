import { ChangeDetectionStrategy, Component, inject, signal, viewChild } from '@angular/core';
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
import { SelectModule } from 'primeng/select';
import { MessageModule } from 'primeng/message';
import { TextareaModule } from 'primeng/textarea';
import { firstValueFrom } from 'rxjs';

import { Cargo, CargoTipo, GuardarCargo } from '../../core/api/modelos';
import { ConexionService } from '../../core/ui/conexion.service';
import { NotificacionesService } from '../../core/ui/notificaciones.service';
import { SelectorCiudadano } from '../../shared/ciudadano/selector-ciudadano';
import {
  Genero,
  aplicarErroresApi,
  limpiarErroresApi,
  mensajeDeControl,
} from '../../shared/formulario/errores-api';
import { aFechaLocal, aIsoLocal, hoySinHora } from '../../shared/formulario/fechas';
import { ColumnaTabla } from '../../shared/tabla/columna';
import { EstadoTabla, Tabla } from '../../shared/tabla/tabla';
import { CargosTiposService } from '../ajustes/cargos-tipos.service';
import { CargosService } from './cargos.service';

interface FormularioCargo {
  ciudadanos_id: FormControl<number | null>;
  /** El cargo se elige del catalogo; ya no se teclea. */
  tipo_cargo_id: FormControl<number | null>;
  descripcion: FormControl<string>;
  fecha: FormControl<Date | null>;
}

/** Freno de la exportacion: 20 paginas y para. */

@Component({
  selector: 'app-cargos',
  imports: [
    Tabla,
    SelectorCiudadano,
    ReactiveFormsModule,
    FormsModule,
    DialogModule,
    ButtonModule,
    SelectModule,
    TextareaModule,
    DatePickerModule,
    MessageModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './cargos.html',
})
export class Cargos {
  private readonly servicio = inject(CargosService);
  private readonly catalogo = inject(CargosTiposService);
  private readonly avisos = inject(NotificacionesService);

  /**
   * Modo consulta (§4.2): sin red, guardar no llega a ninguna parte. El boton se
   * deshabilita aqui tambien, no solo en la tabla: el dialogo puede quedar
   * abierto cuando la conexion se cae.
   */
  protected readonly sinConexion = inject(ConexionService).sinConexion;
  private readonly confirmacion = inject(ConfirmationService);

  private readonly tabla = viewChild<Tabla<Cargo>>('tabla');

  readonly hoy = hoySinHora();

  readonly filas = signal<Cargo[]>([]);
  readonly total = signal(0);
  readonly cargando = signal(true);

  /** Unico filtro que admite la API de cargos. */
  readonly filtroCiudadano = signal<number | null>(null);

  /**
   * Solo los cargos ACTIVOS: desactivar uno sirve justo para dejar de ofrecerlo
   * en nombramientos nuevos sin tocar los ya registrados. El servidor tambien lo
   * valida, esto es para no ofrecer lo que va a rechazar.
   */
  readonly tiposActivos = signal<CargoTipo[]>([]);

  readonly dialogoAbierto = signal(false);
  readonly guardando = signal(false);
  readonly editando = signal<Cargo | null>(null);
  readonly erroresGenerales = signal<string[]>([]);

  private ultimoEstado: EstadoTabla = { page: 1, per_page: 25 };

  /**
   * `ordenable` solo en la lista blanca del backend: nombre, fecha e id. El
   * ciudadano se muestra pero vive en otra tabla y no se puede ordenar por el.
   */
  readonly columnas: ColumnaTabla<Cargo>[] = [
    { campo: 'ciudadano.nombre_completo', encabezado: 'Ciudadano', prioridad: 'siempre' },
    { campo: 'nombre', encabezado: 'Cargo', ordenable: true, prioridad: 'siempre' },
    { campo: 'descripcion', encabezado: 'Descripción', prioridad: 'lg' },
    {
      campo: 'fecha',
      encabezado: 'Fecha',
      tipo: 'fecha',
      ordenable: true,
      prioridad: 'md',
      ancho: '9rem',
      alinear: 'centro',
    },
  ];

  readonly formulario = new FormGroup<FormularioCargo>({
    ciudadanos_id: new FormControl<number | null>(null, { validators: [Validators.required] }),
    tipo_cargo_id: new FormControl<number | null>(null, { validators: [Validators.required] }),
    descripcion: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(255)],
    }),
    fecha: new FormControl<Date | null>(null, { validators: [Validators.required] }),
  });

  constructor() {
    // Una sola vez al entrar a la pantalla: la ruta es lazy, asi que volver
    // desde Ajustes recrea el componente y trae los cargos recien agregados.
    this.catalogo.listar().subscribe({
      next: (tipos) => this.tiposActivos.set(tipos.filter((t) => t.activo)),
    });
  }

  /** Lo llama la tabla al cambiar pagina u orden. */
  cargar(estado: EstadoTabla): void {
    this.ultimoEstado = estado;
    this.cargando.set(true);

    this.servicio
      .listar({ ...estado, ciudadano_id: this.filtroCiudadano() ?? undefined })
      .subscribe({
        next: (respuesta) => {
          this.filas.set(respuesta.data);
          this.total.set(respuesta.meta.total);
          this.cargando.set(false);
        },
        error: () => this.cargando.set(false),
      });
  }

  aplicarFiltros(): void {
    this.tabla()?.irAPrimeraPagina();
    this.cargar({ ...this.ultimoEstado, page: 1 });
  }

  /** Todos los cargos que coinciden con el filtro, no solo la página visible. */
  /**
   * Una sola peticion a `/cargos/exportar`, con los filtros vigentes. Antes
   * recorria las paginas de 200 en 200 porque el backend no tenia otra forma de
   * dar el listado completo (§1.7).
   */
  readonly exportarTodo = async (): Promise<Cargo[]> =>
    firstValueFrom(
      this.servicio.exportar({
        sort: this.ultimoEstado.sort,
        q: this.ultimoEstado.q,
        ciudadano_id: this.filtroCiudadano() ?? undefined,
      }),
    );

  private recargar(): void {
    this.cargar(this.ultimoEstado);
  }

  private volverAlListadoCompleto(): void {
    this.filtroCiudadano.set(null);
    this.tabla()?.irAPrimeraPagina();
    this.cargar({ page: 1, per_page: this.ultimoEstado.per_page, sort: this.ultimoEstado.sort });
  }

  abrirAlta(): void {
    this.editando.set(null);
    this.erroresGenerales.set([]);
    this.dialogoAbierto.set(true);
  }

  abrirEdicion(cargo: Cargo): void {
    this.editando.set(cargo);
    this.erroresGenerales.set([]);
    this.dialogoAbierto.set(true);
  }

  /** Se rellena en `(onShow)`: antes de abrirse, el diálogo no tiene contenido. */
  poblarFormulario(): void {
    const c = this.editando();

    this.formulario.reset({
      ciudadanos_id: c?.ciudadanos_id ?? null,
      tipo_cargo_id: c?.tipo_cargo_id ?? null,
      descripcion: c?.descripcion ?? '',
      fecha: c ? aFechaLocal(c.fecha) : hoySinHora(),
    });
  }

  /**
   * Al elegir un cargo, su descripcion se precarga.
   *
   * Solo si el delegado no ha escrito nada suyo: es un punto de partida, no una
   * imposicion, y pisar lo que alguien acaba de redactar seria peor que no
   * ayudar. El servidor aplica la misma regla al guardar.
   */
  alElegirCargo(): void {
    const elegido = this.formulario.controls.tipo_cargo_id.value;
    const tipo = this.tiposActivos().find((t) => t.id === elegido);

    if (!tipo) {
      return;
    }

    const descripcion = this.formulario.controls.descripcion;

    if (descripcion.pristine || descripcion.value.trim() === '') {
      descripcion.setValue(tipo.descripcion);
    }
  }

  guardar(): void {
    limpiarErroresApi(this.formulario);
    this.erroresGenerales.set([]);

    if (this.formulario.invalid) {
      this.formulario.markAllAsTouched();
      return;
    }

    const v = this.formulario.getRawValue();
    // `nombre` no viaja: lo pone el servidor desde el catalogo.
    const cuerpo: GuardarCargo = {
      ciudadanos_id: v.ciudadanos_id!,
      tipo_cargo_id: v.tipo_cargo_id!,
      descripcion: v.descripcion.trim(),
      fecha: aIsoLocal(v.fecha!),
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
        this.avisos.exito(enEdicion ? 'Cargo actualizado.' : 'Cargo registrado.');

        if (enEdicion) {
          this.recargar();
        } else {
          // Un cargo nuevo de otro ciudadano desaparecería al guardarlo si el
          // filtro está puesto en uno distinto.
          this.volverAlListadoCompleto();
        }
      },
      error: (error: unknown) => {
        this.guardando.set(false);
        this.erroresGenerales.set(aplicarErroresApi(this.formulario, error));
      },
    });
  }

  /**
   * Aquí no hay baja lógica que valga: el servidor BORRA la fila.
   *
   * Por eso la confirmación dice «se elimina definitivamente» y no la fórmula
   * suave de multas o tareas. Prometer que se puede deshacer algo que no se
   * puede es peor que no avisar.
   */
  confirmarBorrado(cargo: Cargo): void {
    const nombre = cargo.ciudadano?.nombre_completo ?? 'este ciudadano';

    this.confirmacion.confirm({
      header: 'Eliminar cargo',
      message: `¿Eliminar «${cargo.nombre}» de ${nombre}? Se elimina definitivamente: no queda registro ni se puede recuperar.`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Eliminar',
      rejectLabel: 'Cancelar',
      acceptButtonStyleClass: 'p-button-danger',
      rejectButtonProps: { severity: 'secondary', outlined: true },
      accept: () => {
        this.servicio.eliminar(cargo.id).subscribe({
          next: () => {
            this.avisos.exito('Cargo eliminado.');
            this.recargar();
          },
        });
      },
    });
  }

  mensaje(campo: keyof FormularioCargo, etiqueta: string, genero: Genero = 'm'): string | null {
    return mensajeDeControl(this.formulario.controls[campo], etiqueta, genero);
  }
}
