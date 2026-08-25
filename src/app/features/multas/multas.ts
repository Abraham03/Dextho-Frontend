import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
  viewChild,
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
import { InputNumberModule } from 'primeng/inputnumber';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { SelectModule } from 'primeng/select';
import { firstValueFrom } from 'rxjs';

import { GuardarMulta, Multa } from '../../core/api/modelos';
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
import { MultasService } from './multas.service';

interface FormularioMulta {
  ciudadanos_id: FormControl<number | null>;
  descripcion: FormControl<string>;
  monto: FormControl<number | null>;
  fecha_emitida: FormControl<Date | null>;
  fecha_limite: FormControl<Date | null>;
  pagado: FormControl<boolean>;
  fecha_pagada: FormControl<Date | null>;
}

/** Freno de la exportacion: 20 paginas y para. */

/** `decimal(38,2)` en la base, pero el backend acota a esto para evitar capturas absurdas. */
const MONTO_MAXIMO = 9999999.99;

/** Plazo por defecto de una multa nueva. */
const DIAS_DE_PLAZO = 30;

/**
 * `fecha_limite` no puede ser anterior a `fecha_emitida`, y `fecha_pagada`
 * tampoco. Son las dos reglas `after_or_equal` del `MultaRequest`; se comprueban
 * aqui para que el usuario las vea antes de guardar, no como un 422.
 */
function fechasCoherentes(grupo: AbstractControl): ValidationErrors | null {
  const emitida = grupo.get('fecha_emitida')?.value as Date | null;
  const limite = grupo.get('fecha_limite')?.value as Date | null;
  const pagada = grupo.get('fecha_pagada')?.value as Date | null;
  if (!emitida) return null;

  const errores: ValidationErrors = {};
  if (limite && limite.getTime() < emitida.getTime()) errores['limiteAntesDeEmitida'] = true;
  if (pagada && pagada.getTime() < emitida.getTime()) errores['pagoAntesDeEmitida'] = true;

  return Object.keys(errores).length > 0 ? errores : null;
}

/**
 * Estado de cobro, que la API no manda como tal: se deduce de `pagado` y de la
 * fecha limite.
 *
 * Se comparan las cadenas `YYYY-MM-DD` directamente, sin `new Date()`: ese
 * constructor interpreta la cadena como UTC y en Mexico retrocede un dia, que
 * daria por vencida una multa el dia que aun se puede pagar.
 */
export function estadoDeMulta(multa: Multa, hoyIso: string): string {
  if (multa.pagado) return 'Pagada';
  if (multa.fecha_limite && multa.fecha_limite < hoyIso) return 'Vencida';
  return 'Pendiente';
}

@Component({
  selector: 'app-multas',
  imports: [
    Tabla,
    SelectorCiudadano,
    ReactiveFormsModule,
    FormsModule,
    DialogModule,
    ButtonModule,
    InputTextModule,
    InputNumberModule,
    SelectModule,
    DatePickerModule,
    MessageModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './multas.html',
})
export class Multas {
  private readonly servicio = inject(MultasService);
  private readonly avisos = inject(NotificacionesService);

  /**
   * Modo consulta (§4.2): sin red, guardar no llega a ninguna parte. El boton se
   * deshabilita aqui tambien, no solo en la tabla: el dialogo puede quedar
   * abierto cuando la conexion se cae.
   */
  protected readonly sinConexion = inject(ConexionService).sinConexion;
  private readonly confirmacion = inject(ConfirmationService);

  private readonly tabla = viewChild<Tabla<Multa>>('tabla');

  readonly hoy = hoySinHora();
  private readonly hoyIso = aIsoLocal(this.hoy);

  readonly montoMaximo = MONTO_MAXIMO;

  readonly filas = signal<Multa[]>([]);
  readonly total = signal(0);
  readonly cargando = signal(true);

  readonly filtroCiudadano = signal<number | null>(null);
  /**
   * `?pagado=` SI admite «todas»: el backend lo filtra solo si el parametro
   * viene (`$request->has(...)` sin rama alternativa). Es la diferencia con
   * `?activo=`, donde omitirlo significa «solo las activas».
   */
  readonly filtroPagado = signal<0 | 1 | null>(null);
  readonly filtroActivo = signal<0 | 1>(1);

  readonly opcionesPagado = [
    { label: 'Pendientes', value: 0 as const },
    { label: 'Pagadas', value: 1 as const },
  ];

  readonly opcionesActivo = [
    { label: 'Activas', value: 1 as const },
    { label: 'Canceladas', value: 0 as const },
  ];

  readonly opcionesSiNo = [
    { label: 'Sí', value: true },
    { label: 'No', value: false },
  ];

  readonly dialogoAbierto = signal(false);
  readonly guardando = signal(false);
  readonly editando = signal<Multa | null>(null);
  readonly erroresGenerales = signal<string[]>([]);

  private ultimoEstado: EstadoTabla = { page: 1, per_page: 25 };

  /**
   * `ordenable` solo en la lista blanca del backend: fecha_emitida,
   * fecha_limite, monto e id. El ciudadano se muestra pero no se ordena —vive en
   * otra tabla— y el estado es un calculo del cliente.
   */
  readonly columnas: ColumnaTabla<Multa>[] = [
    {
      campo: 'ciudadano.nombre_completo',
      encabezado: 'Ciudadano',
      prioridad: 'siempre',
    },
    { campo: 'descripcion', encabezado: 'Motivo', prioridad: 'lg' },
    {
      campo: 'monto',
      encabezado: 'Monto',
      tipo: 'moneda',
      ordenable: true,
      ancho: '8rem',
      alinear: 'derecha',
    },
    {
      campo: 'estado',
      encabezado: 'Estado',
      valor: (multa) => estadoDeMulta(multa, this.hoyIso),
      ancho: '8rem',
      alinear: 'centro',
    },
    {
      campo: 'fecha_emitida',
      encabezado: 'Emitida',
      tipo: 'fecha',
      ordenable: true,
      prioridad: 'md',
      ancho: '8rem',
      alinear: 'centro',
    },
    {
      campo: 'fecha_limite',
      encabezado: 'Límite',
      tipo: 'fecha',
      ordenable: true,
      prioridad: 'md',
      ancho: '8rem',
      alinear: 'centro',
    },
    {
      campo: 'fecha_pagada',
      encabezado: 'Pagada el',
      tipo: 'fecha',
      prioridad: 'lg',
      ancho: '8rem',
      alinear: 'centro',
    },
  ];

  readonly formulario = new FormGroup<FormularioMulta>(
    {
      ciudadanos_id: new FormControl<number | null>(null, { validators: [Validators.required] }),
      descripcion: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required, Validators.maxLength(255)],
      }),
      monto: new FormControl<number | null>(null, {
        // `gt:0` en el servidor: un centavo es el minimo que tiene sentido.
        validators: [Validators.required, Validators.min(0.01), Validators.max(MONTO_MAXIMO)],
      }),
      fecha_emitida: new FormControl<Date | null>(null, { validators: [Validators.required] }),
      fecha_limite: new FormControl<Date | null>(null, { validators: [Validators.required] }),
      pagado: new FormControl(false, { nonNullable: true }),
      fecha_pagada: new FormControl<Date | null>(null),
    },
    { validators: [fechasCoherentes] },
  );

  /** Solo con la multa marcada como pagada tiene sentido pedir la fecha de pago. */
  readonly estaPagada = toSignal(this.formulario.controls.pagado.valueChanges, {
    initialValue: false,
  });

  /** Tope inferior de las fechas de límite y de pago: el día en que se emitió. */
  private readonly emitidaElegida = toSignal(this.formulario.controls.fecha_emitida.valueChanges, {
    initialValue: null,
  });

  readonly minimoDesdeEmision = computed(() => this.emitidaElegida() ?? undefined);

  /** Lo llama la tabla al cambiar pagina u orden. */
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

  /** El filtro del listado es `ciudadano_id`; el campo del cuerpo, `ciudadanos_id`. */
  private filtros() {
    return {
      ciudadano_id: this.filtroCiudadano() ?? undefined,
      pagado: this.filtroPagado() ?? undefined,
      activo: this.filtroActivo(),
    };
  }

  aplicarFiltros(): void {
    this.tabla()?.irAPrimeraPagina();
    this.cargar({ ...this.ultimoEstado, page: 1 });
  }

  /** Todas las multas que coinciden con los filtros, no solo la página visible. */
  /**
   * Una sola peticion a `/multas/exportar`, con los filtros vigentes. Antes
   * recorria las paginas de 200 en 200 porque el backend no tenia otra forma de
   * dar el listado completo (§1.7).
   */
  readonly exportarTodo = async (): Promise<Multa[]> =>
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
    this.filtroPagado.set(null);
    this.filtroActivo.set(1);
    this.tabla()?.irAPrimeraPagina();
    this.cargar({ page: 1, per_page: this.ultimoEstado.per_page, sort: this.ultimoEstado.sort });
  }

  abrirAlta(): void {
    this.editando.set(null);
    this.erroresGenerales.set([]);
    this.dialogoAbierto.set(true);
  }

  abrirEdicion(multa: Multa): void {
    this.editando.set(multa);
    this.erroresGenerales.set([]);
    this.dialogoAbierto.set(true);
  }

  /** Se rellena en `(onShow)`: antes de abrirse, el diálogo no tiene contenido. */
  poblarFormulario(): void {
    const m = this.editando();
    const emitida = m ? aFechaLocal(m.fecha_emitida) : hoySinHora();

    this.formulario.reset({
      ciudadanos_id: m?.ciudadanos_id ?? null,
      descripcion: m?.descripcion ?? '',
      monto: m?.monto ?? null,
      fecha_emitida: emitida,
      // Un plazo por defecto evita que el delegado tenga que calcularlo cada vez.
      fecha_limite: m ? aFechaLocal(m.fecha_limite) : this.enDias(DIAS_DE_PLAZO),
      pagado: m?.pagado ?? false,
      fecha_pagada: m ? aFechaLocal(m.fecha_pagada) : null,
    });
  }

  private enDias(dias: number): Date {
    return new Date(this.hoy.getFullYear(), this.hoy.getMonth(), this.hoy.getDate() + dias);
  }

  guardar(): void {
    limpiarErroresApi(this.formulario);
    this.erroresGenerales.set([]);

    if (this.formulario.invalid) {
      this.formulario.markAllAsTouched();
      return;
    }

    const v = this.formulario.getRawValue();
    const cuerpo: GuardarMulta = {
      ciudadanos_id: v.ciudadanos_id!,
      descripcion: v.descripcion.trim(),
      monto: v.monto!,
      fecha_emitida: aIsoLocal(v.fecha_emitida!),
      fecha_limite: aIsoLocal(v.fecha_limite!),
      pagado: v.pagado,
      // Marcada como pagada sin fecha, el servidor pone hoy; al desmarcarla, la
      // borra. Por eso se manda null en vez de omitir el campo.
      fecha_pagada: v.pagado && v.fecha_pagada ? aIsoLocal(v.fecha_pagada) : null,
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
        this.avisos.exito(enEdicion ? 'Multa actualizada.' : 'Multa registrada.');

        if (enEdicion) {
          this.recargar();
        } else {
          // Una multa nueva es «Pendiente»: creada mientras el filtro muestra las
          // pagadas, desaparecería justo al guardarla.
          this.volverAlListadoCompleto();
        }
      },
      error: (error: unknown) => {
        this.guardando.set(false);
        this.erroresGenerales.set(aplicarErroresApi(this.formulario, error));
      },
    });
  }

  /** Viendo las canceladas, la segunda acción reactiva en vez de cancelar. */
  readonly viendoCanceladas = computed(() => this.filtroActivo() === 0);

  alternarCancelacion(multa: Multa): void {
    if (this.viendoCanceladas()) {
      this.reactivar(multa);
      return;
    }

    const nombre = multa.ciudadano?.nombre_completo ?? 'el ciudadano';
    this.confirmacion.confirm({
      header: 'Cancelar multa',
      message: `¿Cancelar la multa de ${nombre}? Deja de contar como adeudo, pero se conserva y puede reactivarla desde el filtro «Canceladas».`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Cancelar multa',
      rejectLabel: 'Volver',
      acceptButtonStyleClass: 'p-button-danger',
      rejectButtonProps: { severity: 'secondary', outlined: true },
      accept: () => {
        this.servicio.cancelar(multa.id).subscribe({
          next: () => {
            this.avisos.exito('Multa cancelada.');
            this.recargar();
          },
        });
      },
    });
  }

  private reactivar(multa: Multa): void {
    this.servicio.actualizar(multa.id, { activo: true }).subscribe({
      next: () => {
        this.avisos.exito('Multa reactivada.');
        this.recargar();
      },
    });
  }

  mensaje(campo: keyof FormularioMulta, etiqueta: string, genero: Genero = 'm'): string | null {
    const control = this.formulario.controls[campo];

    // Los errores cruzados viven en el grupo; se pintan bajo el campo que hay
    // que corregir.
    if (control.touched && !control.errors?.['servidor']) {
      const grupo = this.formulario.errors;
      if (campo === 'fecha_limite' && grupo?.['limiteAntesDeEmitida']) {
        return 'La fecha límite no puede ser anterior a la de emisión.';
      }
      if (campo === 'fecha_pagada' && grupo?.['pagoAntesDeEmitida']) {
        return 'La fecha de pago no puede ser anterior a la de emisión.';
      }
    }

    return mensajeDeControl(control, etiqueta, genero);
  }
}
