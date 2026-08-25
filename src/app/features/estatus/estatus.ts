import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ConfirmationService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DatePickerModule } from 'primeng/datepicker';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { TextareaModule } from 'primeng/textarea';

import { EstatusCiudadano } from '../../core/api/modelos';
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
import { Tabla } from '../../shared/tabla/tabla';
import { EstatusService } from './estatus.service';

interface FormularioEstatus {
  nombre: FormControl<string>;
  descripcion: FormControl<string>;
  fecha_emitida: FormControl<Date | null>;
}

@Component({
  selector: 'app-estatus',
  imports: [
    Tabla,
    ReactiveFormsModule,
    DialogModule,
    ButtonModule,
    InputTextModule,
    TextareaModule,
    DatePickerModule,
    MessageModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './estatus.html',
})
export class Estatus {
  private readonly servicio = inject(EstatusService);
  private readonly avisos = inject(NotificacionesService);

  /**
   * Modo consulta (§4.2): sin red, guardar no llega a ninguna parte. El boton se
   * deshabilita aqui tambien, no solo en la tabla: el dialogo puede quedar
   * abierto cuando la conexion se cae.
   */
  protected readonly sinConexion = inject(ConexionService).sinConexion;
  private readonly confirmacion = inject(ConfirmationService);

  readonly filas = signal<EstatusCiudadano[]>([]);
  readonly cargando = signal(true);

  readonly dialogoAbierto = signal(false);
  readonly guardando = signal(false);
  readonly editando = signal<EstatusCiudadano | null>(null);
  readonly erroresGenerales = signal<string[]>([]);

  /**
   * Este catalogo no se pagina ni se ordena en el servidor, asi que la tabla
   * trabaja en modo cliente y `ordenable` es libre.
   */
  readonly columnas: ColumnaTabla<EstatusCiudadano>[] = [
    { campo: 'nombre', encabezado: 'Nombre', ordenable: true, prioridad: 'siempre' },
    { campo: 'descripcion', encabezado: 'Descripción', prioridad: 'md' },
    {
      campo: 'fecha_emitida',
      encabezado: 'Fecha Emitida',
      tipo: 'fecha',
      ordenable: true,
      ancho: '10rem',
      alinear: 'centro',
    },
  ];

  readonly formulario = new FormGroup<FormularioEstatus>({
    nombre: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(255)],
    }),
    descripcion: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(255)],
    }),
    fecha_emitida: new FormControl<Date | null>(null, { validators: [Validators.required] }),
  });

  constructor() {
    this.cargar();
  }

  cargar(): void {
    this.cargando.set(true);
    this.servicio.listar().subscribe({
      next: (datos) => {
        this.filas.set(datos);
        this.cargando.set(false);
      },
      error: () => this.cargando.set(false),
    });
  }

  abrirAlta(): void {
    this.editando.set(null);
    this.erroresGenerales.set([]);
    this.dialogoAbierto.set(true);
  }

  abrirEdicion(estatus: EstatusCiudadano): void {
    this.editando.set(estatus);
    this.erroresGenerales.set([]);
    this.dialogoAbierto.set(true);
  }

  /**
   * Se rellena en `onShow`, con el dialogo ya en pantalla.
   *
   * El contenido del `p-dialog` no existe hasta que se abre; si se escribe antes,
   * `p-datepicker` recibe la fecha sin tener aun su input y luego no la repinta:
   * el control la guarda pero el campo se ve VACIO.
   */
  poblarFormulario(): void {
    const e = this.editando();
    this.formulario.reset({
      nombre: e?.nombre ?? '',
      descripcion: e?.descripcion ?? '',
      fecha_emitida: e ? aFechaLocal(e.fecha_emitida) : hoySinHora(),
    });
  }

  guardar(): void {
    limpiarErroresApi(this.formulario);
    this.erroresGenerales.set([]);

    if (this.formulario.invalid) {
      this.formulario.markAllAsTouched();
      return;
    }

    const valores = this.formulario.getRawValue();
    const cuerpo = {
      nombre: valores.nombre.trim(),
      descripcion: valores.descripcion.trim(),
      fecha_emitida: aIsoLocal(valores.fecha_emitida!),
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
        this.avisos.exito(enEdicion ? 'Estatus actualizado.' : 'Estatus creado.');
        this.cargar();
      },
      error: (error: unknown) => {
        this.guardando.set(false);
        // El interceptor ya avisó de todo lo que no sea un 422; el 422 se
        // reparte entre los controles y lo que sobre se muestra en el diálogo.
        this.erroresGenerales.set(aplicarErroresApi(this.formulario, error));
      },
    });
  }

  confirmarBorrado(estatus: EstatusCiudadano): void {
    // El sistema actual borra de un clic, sin preguntar nada.
    this.confirmacion.confirm({
      header: 'Eliminar estatus',
      message: `¿Eliminar «${estatus.nombre}»? Esta acción no se puede deshacer.`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Eliminar',
      rejectLabel: 'Cancelar',
      acceptButtonStyleClass: 'p-button-danger',
      rejectButtonProps: { severity: 'secondary', outlined: true },
      accept: () => this.eliminar(estatus),
    });
  }

  private eliminar(estatus: EstatusCiudadano): void {
    this.servicio.eliminar(estatus.id).subscribe({
      next: () => {
        this.avisos.exito('Estatus eliminado.');
        this.cargar();
      },
      error: (error: unknown) => {
        // 409: el servidor se niega porque hay ciudadanos con este estatus. Es
        // el único 409 del sistema y merece un mensaje que diga qué hacer.
        if (error instanceof HttpErrorResponse && error.status === 409) {
          this.avisos.advertencia(
            `«${estatus.nombre}» está asignado a ciudadanos del padrón. Reasígnelos antes de eliminarlo.`,
            'No se puede eliminar',
          );
        }
      },
    });
  }

  mensaje(campo: keyof FormularioEstatus, etiqueta: string, genero: Genero = 'm'): string | null {
    return mensajeDeControl(this.formulario.controls[campo], etiqueta, genero);
  }
}
