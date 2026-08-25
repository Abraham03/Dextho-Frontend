import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import {
  FormControl,
  FormGroup,
  FormsModule,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { DomSanitizer, SafeUrl } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { ConfirmationService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { CheckboxModule } from 'primeng/checkbox';
import { DialogModule } from 'primeng/dialog';
import { SelectModule } from 'primeng/select';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { TextareaModule } from 'primeng/textarea';

import {
  AjustesDelegacion,
  CampoPlantilla,
  CargoTipo,
  ConstanciaPlantilla,
  GuardarAjustes,
  MARCADORES_CONSTANCIA,
} from '../../core/api/modelos';
import { ConexionService } from '../../core/ui/conexion.service';
import { NotificacionesService } from '../../core/ui/notificaciones.service';
import {
  Genero,
  aplicarErroresApi,
  limpiarErroresApi,
  mensajeDeControl,
} from '../../shared/formulario/errores-api';
import { AjustesService } from './ajustes.service';
import { CargosTiposService } from './cargos-tipos.service';
import { PlantillasService } from './plantillas.service';

interface FormularioCargoTipo {
  nombre: FormControl<string>;
  descripcion: FormControl<string>;
  orden: FormControl<number>;
  activo: FormControl<boolean>;
}

interface FormularioAjustes {
  nombre_delegacion: FormControl<string>;
  municipio: FormControl<string>;
  estado: FormControl<string>;
  lugar_expedicion: FormControl<string>;
  delegado_nombre: FormControl<string>;
  delegado_cargo: FormControl<string>;
  subdelegado_nombre: FormControl<string>;
  subdelegado_cargo: FormControl<string>;
  leyenda: FormControl<string>;
  pie_pagina: FormControl<string>;
}

interface FormularioPlantilla {
  clave: FormControl<string>;
  titulo: FormControl<string>;
  cuerpo: FormControl<string>;
  requisito: FormControl<string>;
  con_fotografia: FormControl<boolean>;
  activo: FormControl<boolean>;
  orden: FormControl<number>;
}

/** Tamano maximo del escudo, igual que el del backend. */
const ESCUDO_MAX_KB = 2048;

/**
 * Ajustes de la delegacion (§2.1).
 *
 * Es la pantalla que evita que cambiar de delegado —o corregir la redaccion que
 * pide el municipio— dependa de un programador con acceso al servidor. Solo
 * ADMIN llega aqui (`adminGuard` en la ruta), porque de estos campos sale un
 * documento oficial que la delegacion entrega firmado.
 */
@Component({
  selector: 'app-ajustes',
  imports: [
    RouterLink,
    ReactiveFormsModule,
    FormsModule,
    ButtonModule,
    InputTextModule,
    TextareaModule,
    MessageModule,
    DialogModule,
    SelectModule,
    CheckboxModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ajustes.html',
})
export class Ajustes {
  private readonly servicio = inject(AjustesService);
  private readonly servicioPlantillas = inject(PlantillasService);
  private readonly servicioCargos = inject(CargosTiposService);
  private readonly confirmacion = inject(ConfirmationService);
  private readonly avisos = inject(NotificacionesService);
  private readonly sanitizador = inject(DomSanitizer);

  protected readonly sinConexion = inject(ConexionService).sinConexion;

  readonly marcadores = MARCADORES_CONSTANCIA;

  // --- Secciones ----------------------------------------------------------
  //
  // Arranca en el índice y no en «sede»: Ajustes agrupa cuatro cosas que se
  // tocan en momentos distintos, y entrar directo a una escondía las otras
  // detrás de una pestaña que había que descubrir.
  readonly pestana = signal<'indice' | 'sede' | 'constancias' | 'cargos'>('indice');

  volverAlIndice(): void {
    this.pestana.set('indice');
  }

  // --- Catálogo de constancias (§2.1) -------------------------------------
  readonly plantillas = signal<ConstanciaPlantilla[]>([]);
  readonly requisitos = signal<{ clave: string; etiqueta: string }[]>([]);
  readonly cargandoPlantillas = signal(false);
  readonly plantillaEnEdicion = signal<ConstanciaPlantilla | null>(null);
  readonly editorAbierto = signal(false);
  readonly guardandoPlantilla = signal(false);

  readonly formularioPlantilla = new FormGroup<FormularioPlantilla>({
    clave: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    titulo: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    cuerpo: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    requisito: new FormControl('ninguno', { nonNullable: true, validators: [Validators.required] }),
    con_fotografia: new FormControl(false, { nonNullable: true }),
    activo: new FormControl(true, { nonNullable: true }),
    orden: new FormControl(0, { nonNullable: true }),
  });

  /** Campos propios de la plantilla que se edita: son marcadores adicionales. */
  readonly camposPlantilla = signal<CampoPlantilla[]>([]);

  readonly tiposDeCampo = [
    { valor: 'texto', etiqueta: 'Texto' },
    { valor: 'numero', etiqueta: 'Número' },
    { valor: 'fecha', etiqueta: 'Fecha' },
  ];

  // --- Catalogo de cargos -------------------------------------------------
  readonly cargosTipos = signal<CargoTipo[]>([]);
  readonly cargandoCargos = signal(false);
  readonly cargoEnEdicion = signal<CargoTipo | null>(null);
  readonly editorCargoAbierto = signal(false);
  readonly guardandoCargo = signal(false);

  readonly formularioCargoTipo = new FormGroup<FormularioCargoTipo>({
    nombre: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    descripcion: new FormControl('', { nonNullable: true }),
    orden: new FormControl(0, { nonNullable: true }),
    activo: new FormControl(true, { nonNullable: true }),
  });

  readonly cargando = signal(true);
  readonly guardando = signal(false);
  readonly subiendoEscudo = signal(false);
  readonly tieneEscudo = signal(false);
  readonly escudo = signal<SafeUrl | null>(null);
  readonly actualizado = signal<string | null>(null);

  private urlEscudo: string | null = null;

  readonly formulario = new FormGroup<FormularioAjustes>({
    nombre_delegacion: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required],
    }),
    municipio: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    estado: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    lugar_expedicion: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    delegado_nombre: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    delegado_cargo: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    subdelegado_nombre: new FormControl('', { nonNullable: true }),
    subdelegado_cargo: new FormControl('', { nonNullable: true }),
    leyenda: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    pie_pagina: new FormControl('', { nonNullable: true }),
  });

  /** Vista previa del encabezado, para no tener que emitir un PDF por cada retoque. */
  readonly vistaPreviaSede = computed(() => this.formulario.getRawValue().nombre_delegacion);

  constructor() {
    this.cargar();
  }

  mensaje(campo: keyof FormularioAjustes, etiqueta: string): string | null {
    return mensajeDeControl(this.formulario.controls[campo], etiqueta);
  }

  mensajeCargo(
    campo: keyof FormularioCargoTipo,
    etiqueta: string,
    genero: Genero = 'm',
  ): string | null {
    return mensajeDeControl(this.formularioCargoTipo.controls[campo], etiqueta, genero);
  }

  guardar(): void {
    if (this.formulario.invalid || this.guardando()) {
      this.formulario.markAllAsTouched();
      return;
    }

    this.guardando.set(true);
    limpiarErroresApi(this.formulario);

    this.servicio.guardar(this.cuerpo()).subscribe({
      next: (ajustes) => {
        this.actualizado.set(ajustes.actualizado);
        this.guardando.set(false);
        this.avisos.exito('Los cambios se aplican a la siguiente constancia que se emita.');
      },
      error: (error: unknown) => {
        this.guardando.set(false);
        // Los 422 traen el nombre del campo tal cual: un marcador desconocido
        // se pinta bajo el texto donde se escribio.
        aplicarErroresApi(this.formulario, error);
      },
    });
  }

  elegirEscudo(evento: Event): void {
    const entrada = evento.target as HTMLInputElement;
    const archivo = entrada.files?.[0];
    entrada.value = '';

    if (!archivo) return;

    if (archivo.size > ESCUDO_MAX_KB * 1024) {
      this.avisos.advertencia(`El escudo no puede pesar más de ${ESCUDO_MAX_KB / 1024} MB.`);
      return;
    }

    this.subiendoEscudo.set(true);

    this.servicio.subirEscudo(archivo).subscribe({
      next: () => {
        this.subiendoEscudo.set(false);
        this.tieneEscudo.set(true);
        this.cargarEscudo();
        this.avisos.exito('Escudo actualizado.');
      },
      error: () => this.subiendoEscudo.set(false),
    });
  }

  quitarEscudo(): void {
    this.servicio.eliminarEscudo().subscribe(() => {
      this.tieneEscudo.set(false);
      this.liberarEscudo();
      this.avisos.info('Las constancias saldrán sin escudo.');
    });
  }

  // --- Catálogo -----------------------------------------------------------

  abrirCatalogo(): void {
    this.pestana.set('constancias');

    if (this.plantillas().length > 0) return;

    this.cargandoPlantillas.set(true);

    this.servicioPlantillas.opciones().subscribe({
      next: (opciones) => this.requisitos.set(opciones.requisitos),
      error: () => undefined,
    });

    this.servicioPlantillas.listar().subscribe({
      next: (plantillas) => {
        this.plantillas.set(plantillas);
        this.cargandoPlantillas.set(false);
      },
      error: () => this.cargandoPlantillas.set(false),
    });
  }

  nuevaPlantilla(): void {
    this.plantillaEnEdicion.set(null);
    this.camposPlantilla.set([]);
    this.formularioPlantilla.reset({
      clave: '',
      titulo: '',
      cuerpo: '',
      requisito: 'ninguno',
      con_fotografia: false,
      activo: true,
      orden: (this.plantillas().at(-1)?.orden ?? 0) + 10,
    });
    this.editorAbierto.set(true);
  }

  editarPlantilla(plantilla: ConstanciaPlantilla): void {
    this.plantillaEnEdicion.set(plantilla);
    this.camposPlantilla.set(plantilla.campos.map((campo) => ({ ...campo })));
    this.formularioPlantilla.reset({
      clave: plantilla.clave,
      titulo: plantilla.titulo,
      cuerpo: plantilla.cuerpo,
      requisito: plantilla.requisito,
      con_fotografia: plantilla.con_fotografia,
      activo: plantilla.activo,
      orden: plantilla.orden,
    });
    this.editorAbierto.set(true);
  }

  agregarCampo(): void {
    this.camposPlantilla.update((campos) => [
      ...campos,
      { clave: '', etiqueta: '', tipo: 'texto', requerido: true },
    ]);
  }

  quitarCampo(indice: number): void {
    this.camposPlantilla.update((campos) => campos.filter((_, i) => i !== indice));
  }

  cambiarCampo(indice: number, parcial: Partial<CampoPlantilla>): void {
    this.camposPlantilla.update((campos) =>
      campos.map((campo, i) => (i === indice ? { ...campo, ...parcial } : campo)),
    );
  }

  guardarPlantilla(): void {
    if (this.formularioPlantilla.invalid || this.guardandoPlantilla()) {
      this.formularioPlantilla.markAllAsTouched();
      return;
    }

    this.guardandoPlantilla.set(true);
    limpiarErroresApi(this.formularioPlantilla);

    const datos = { ...this.formularioPlantilla.getRawValue(), campos: this.camposPlantilla() };
    const enEdicion = this.plantillaEnEdicion();

    const peticion = enEdicion
      ? this.servicioPlantillas.actualizar(enEdicion.clave, datos)
      : this.servicioPlantillas.crear(datos);

    peticion.subscribe({
      next: () => {
        this.guardandoPlantilla.set(false);
        this.editorAbierto.set(false);
        this.recargarPlantillas();
        this.avisos.exito('La constancia queda disponible para emitirse.');
      },
      error: (error: unknown) => {
        this.guardandoPlantilla.set(false);
        aplicarErroresApi(this.formularioPlantilla, error);
      },
    });
  }

  confirmarBorrado(plantilla: ConstanciaPlantilla): void {
    this.confirmacion.confirm({
      header: 'Eliminar constancia',
      message: `¿Eliminar «${plantilla.titulo}» del catálogo? Las constancias ya emitidas no cambian.`,
      acceptLabel: 'Eliminar',
      rejectLabel: 'Cancelar',
      acceptButtonStyleClass: 'p-button-danger',
      accept: () =>
        this.servicioPlantillas.eliminar(plantilla.clave).subscribe(() => {
          this.recargarPlantillas();
          this.avisos.info('La constancia ya no se ofrece.');
        }),
    });
  }

  // --- Catalogo de cargos -------------------------------------------------

  abrirCargos(): void {
    this.pestana.set('cargos');

    if (this.cargosTipos().length > 0) return;

    this.recargarCargos();
  }

  nuevoCargoTipo(): void {
    this.cargoEnEdicion.set(null);
    this.formularioCargoTipo.reset({
      nombre: '',
      descripcion: '',
      orden: (this.cargosTipos().at(-1)?.orden ?? 0) + 10,
      activo: true,
    });
    this.editorCargoAbierto.set(true);
  }

  editarCargoTipo(tipo: CargoTipo): void {
    this.cargoEnEdicion.set(tipo);
    this.formularioCargoTipo.reset({
      nombre: tipo.nombre,
      descripcion: tipo.descripcion,
      orden: tipo.orden,
      activo: tipo.activo,
    });
    this.editorCargoAbierto.set(true);
  }

  guardarCargoTipo(): void {
    if (this.formularioCargoTipo.invalid || this.guardandoCargo()) {
      this.formularioCargoTipo.markAllAsTouched();
      return;
    }

    this.guardandoCargo.set(true);
    limpiarErroresApi(this.formularioCargoTipo);

    const datos = this.formularioCargoTipo.getRawValue();
    const enEdicion = this.cargoEnEdicion();

    const peticion = enEdicion
      ? this.servicioCargos.actualizar(enEdicion.id, datos)
      : this.servicioCargos.crear(datos);

    peticion.subscribe({
      next: () => {
        this.guardandoCargo.set(false);
        this.editorCargoAbierto.set(false);
        this.recargarCargos();
        this.avisos.exito(
          enEdicion
            ? 'Cargo actualizado. Los nombramientos ya registrados no cambian.'
            : 'El cargo queda disponible al registrar nombramientos.',
        );
      },
      error: (error: unknown) => {
        this.guardandoCargo.set(false);
        aplicarErroresApi(this.formularioCargoTipo, error);
      },
    });
  }

  /**
   * Un cargo con nombramientos no se borra: el servidor responde 409. La
   * pantalla lo sabe de antemano —`nombramientos` viene en el listado— y ofrece
   * desactivarlo, que es lo que de verdad se quiere hacer.
   */
  confirmarBorradoCargo(tipo: CargoTipo): void {
    if ((tipo.nombramientos ?? 0) > 0) {
      this.confirmacion.confirm({
        header: 'Desactivar cargo',
        message: `«${tipo.nombre}» tiene ${tipo.nombramientos} nombramiento(s) registrados, asi que no puede eliminarse sin perder ese historial. Se puede desactivar: deja de ofrecerse al registrar nombramientos nuevos.`,
        acceptLabel: 'Desactivar',
        rejectLabel: 'Cancelar',
        accept: () =>
          this.servicioCargos.actualizar(tipo.id, { activo: false }).subscribe(() => {
            this.recargarCargos();
            this.avisos.info('El cargo ya no se ofrece en nombramientos nuevos.');
          }),
      });

      return;
    }

    this.confirmacion.confirm({
      header: 'Eliminar cargo',
      message: `¿Eliminar «${tipo.nombre}» del catalogo? Nadie lo ha ocupado todavia.`,
      acceptLabel: 'Eliminar',
      rejectLabel: 'Cancelar',
      acceptButtonStyleClass: 'p-button-danger',
      accept: () =>
        this.servicioCargos.eliminar(tipo.id).subscribe(() => {
          this.recargarCargos();
          this.avisos.info('Cargo eliminado del catalogo.');
        }),
    });
  }

  private recargarCargos(): void {
    this.cargandoCargos.set(true);

    this.servicioCargos.listar().subscribe({
      next: (tipos) => {
        this.cargosTipos.set(tipos);
        this.cargandoCargos.set(false);
      },
      error: () => this.cargandoCargos.set(false),
    });
  }

  private recargarPlantillas(): void {
    this.servicioPlantillas.listar().subscribe((plantillas) => this.plantillas.set(plantillas));
  }

  private cargar(): void {
    this.servicio.obtener().subscribe({
      next: (ajustes) => {
        this.formulario.patchValue(aFormulario(ajustes));
        this.tieneEscudo.set(ajustes.tiene_escudo);
        this.actualizado.set(ajustes.actualizado);
        this.cargando.set(false);

        if (ajustes.tiene_escudo) this.cargarEscudo();
      },
      error: () => this.cargando.set(false),
    });
  }

  private cargarEscudo(): void {
    this.servicio.escudo().subscribe({
      next: (blob) => {
        this.liberarEscudo();
        this.urlEscudo = URL.createObjectURL(blob);
        this.escudo.set(this.sanitizador.bypassSecurityTrustUrl(this.urlEscudo));
      },
      error: () => this.liberarEscudo(),
    });
  }

  private liberarEscudo(): void {
    if (this.urlEscudo) URL.revokeObjectURL(this.urlEscudo);
    this.urlEscudo = null;
    this.escudo.set(null);
  }

  private cuerpo(): GuardarAjustes {
    const v = this.formulario.getRawValue();

    return {
      ...v,
      // Los opcionales vacios viajan como null, no como cadena vacia: el
      // backend los declara nullable y una cadena vacia imprimiria una firma
      // sin nombre.
      subdelegado_nombre: v.subdelegado_nombre.trim() || null,
      subdelegado_cargo: v.subdelegado_cargo.trim() || null,
      pie_pagina: v.pie_pagina.trim() || null,
    };
  }
}

function aFormulario(ajustes: AjustesDelegacion): Partial<Record<keyof FormularioAjustes, string>> {
  return {
    nombre_delegacion: ajustes.nombre_delegacion,
    municipio: ajustes.municipio,
    estado: ajustes.estado,
    lugar_expedicion: ajustes.lugar_expedicion,
    delegado_nombre: ajustes.delegado_nombre,
    delegado_cargo: ajustes.delegado_cargo,
    subdelegado_nombre: ajustes.subdelegado_nombre ?? '',
    subdelegado_cargo: ajustes.subdelegado_cargo ?? '',
    leyenda: ajustes.leyenda,
    pie_pagina: ajustes.pie_pagina ?? '',
  };
}
