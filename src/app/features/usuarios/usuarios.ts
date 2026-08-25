import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ConfirmationService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { MultiSelectModule } from 'primeng/multiselect';
import { SelectModule } from 'primeng/select';
import { firstValueFrom } from 'rxjs';

import { ActualizarUsuario, CrearUsuario, ROLES, Rol, Usuario } from '../../core/api/modelos';
import { AuthService } from '../../core/auth/auth.service';
import { ConexionService } from '../../core/ui/conexion.service';
import { NotificacionesService } from '../../core/ui/notificaciones.service';
import {
  Genero,
  aplicarErroresApi,
  limpiarErroresApi,
  mensajeDeControl,
} from '../../shared/formulario/errores-api';
import { ColumnaTabla } from '../../shared/tabla/columna';
import { EstadoTabla, Severidad, Tabla } from '../../shared/tabla/tabla';
import { UsuariosService } from './usuarios.service';

interface FormularioUsuario {
  username: FormControl<string>;
  password: FormControl<string>;
  roles: FormControl<Rol[]>;
  enabled: FormControl<boolean>;
}

const POR_PAGINA_EXPORTACION = 200;
const MAXIMO_PAGINAS_EXPORTACION = 20;

/** BCrypt trunca a 72 bytes; el backend valida exactamente este rango. */
const PASSWORD_MINIMO = 8;
const PASSWORD_MAXIMO = 72;

const OPCIONES_ROL = ROLES.map((rol) => ({ label: rol, value: rol }));

@Component({
  selector: 'app-usuarios',
  imports: [
    Tabla,
    ReactiveFormsModule,
    DialogModule,
    ButtonModule,
    InputTextModule,
    SelectModule,
    MultiSelectModule,
    MessageModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './usuarios.html',
})
export class Usuarios {
  private readonly servicio = inject(UsuariosService);
  private readonly avisos = inject(NotificacionesService);

  /**
   * Modo consulta (§4.2): sin red, guardar no llega a ninguna parte. El boton se
   * deshabilita aqui tambien, no solo en la tabla: el dialogo puede quedar
   * abierto cuando la conexion se cae.
   */
  protected readonly sinConexion = inject(ConexionService).sinConexion;
  private readonly confirmacion = inject(ConfirmationService);
  private readonly auth = inject(AuthService);

  private readonly tabla = viewChild<Tabla<Usuario>>('tabla');

  readonly filas = signal<Usuario[]>([]);
  readonly total = signal(0);
  readonly cargando = signal(true);

  readonly opcionesRol = OPCIONES_ROL;
  readonly opcionesEnabled = [
    { label: 'Activo', value: true },
    { label: 'Deshabilitado', value: false },
  ];

  readonly dialogoAbierto = signal(false);
  readonly guardando = signal(false);
  readonly editando = signal<Usuario | null>(null);
  readonly erroresGenerales = signal<string[]>([]);

  private ultimoEstado: EstadoTabla = { page: 1, per_page: 25 };

  /** El usuario con la sesión abierta, para no dejarle cerrarse la puerta. */
  private readonly usuarioActual = this.auth.usuario;

  esUsuarioActual(usuario: Usuario): boolean {
    return usuario.id === this.usuarioActual()?.id;
  }

  /** Se está editando la propia cuenta. */
  readonly editandoseASiMismo = computed(() => {
    const enEdicion = this.editando();
    return enEdicion !== null && enEdicion.id === this.usuarioActual()?.id;
  });

  /**
   * `ordenable` solo en la lista blanca del backend: username e id.
   *
   * **Aquí NO hay columna de contraseña.** El sistema Java manda el hash BCrypt
   * al navegador en una columna oculta de su DataTable: cualquiera con la
   * pestaña de red abierta se lo lleva. La API ni siquiera lo expone.
   */
  readonly columnas: ColumnaTabla<Usuario>[] = [
    {
      campo: 'username',
      encabezado: 'Usuario',
      ordenable: true,
      prioridad: 'siempre',
      valor: (usuario) =>
        this.esUsuarioActual(usuario) ? `${usuario.username} (usted)` : usuario.username,
    },
    {
      campo: 'roles',
      encabezado: 'Roles',
      valor: (usuario) => usuario.roles?.join(', ') ?? '—',
      prioridad: 'siempre',
    },
    {
      campo: 'enabled',
      encabezado: 'Estado',
      valor: (usuario) => (usuario.enabled ? 'Activo' : 'Deshabilitado'),
      ancho: '10rem',
      alinear: 'centro',
    },
  ];

  /**
   * El listado trae activos y deshabilitados a la vez, así que el aspecto de la
   * segunda acción se decide por fila y no por pantalla.
   */
  readonly iconoAccion = (usuario: Usuario): string =>
    usuario.enabled ? 'pi pi-ban' : 'pi pi-replay';

  readonly tooltipAccion = (usuario: Usuario): string =>
    usuario.enabled ? 'Deshabilitar' : 'Habilitar';

  readonly severidadAccion = (usuario: Usuario): Severidad =>
    usuario.enabled ? 'danger' : 'success';

  readonly formulario = new FormGroup<FormularioUsuario>({
    username: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(255)],
    }),
    // Los validadores de longitud se ponen y se quitan según sea alta o edición.
    password: new FormControl('', { nonNullable: true }),
    roles: new FormControl<Rol[]>([], {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(1)],
    }),
    enabled: new FormControl(true, { nonNullable: true }),
  });

  cargar(estado: EstadoTabla): void {
    this.ultimoEstado = estado;
    this.cargando.set(true);

    this.servicio.listar(estado).subscribe({
      next: (respuesta) => {
        this.filas.set(respuesta.data);
        this.total.set(respuesta.meta.total);
        this.cargando.set(false);
      },
      error: () => this.cargando.set(false),
    });
  }

  readonly exportarTodo = async (): Promise<Usuario[]> => {
    const filas: Usuario[] = [];
    let pagina = 1;
    let ultimaPagina = 1;

    do {
      const respuesta = await firstValueFrom(
        this.servicio.listar({
          page: pagina,
          per_page: POR_PAGINA_EXPORTACION,
          sort: this.ultimoEstado.sort,
        }),
      );

      filas.push(...respuesta.data);
      ultimaPagina = respuesta.meta.last_page;
      pagina++;
    } while (pagina <= ultimaPagina && pagina <= MAXIMO_PAGINAS_EXPORTACION);

    return filas;
  };

  private recargar(): void {
    this.cargar(this.ultimoEstado);
  }

  abrirAlta(): void {
    this.editando.set(null);
    this.erroresGenerales.set([]);
    this.dialogoAbierto.set(true);
  }

  abrirEdicion(usuario: Usuario): void {
    this.editando.set(usuario);
    this.erroresGenerales.set([]);
    this.dialogoAbierto.set(true);
  }

  /**
   * Se rellena en `(onShow)`, con el diálogo ya montado.
   *
   * La contraseña **siempre** empieza vacía, también al editar: no hay nada que
   * precargar porque la API no devuelve ni el hash, y en edición vacía significa
   * «no la cambies».
   */
  poblarFormulario(): void {
    const u = this.editando();

    this.formulario.reset({
      username: u?.username ?? '',
      password: '',
      roles: u?.roles ? [...u.roles] : [],
      enabled: u?.enabled ?? true,
    });

    const password = this.formulario.controls.password;
    password.setValidators(
      u
        ? [Validators.minLength(PASSWORD_MINIMO), Validators.maxLength(PASSWORD_MAXIMO)]
        : [
            Validators.required,
            Validators.minLength(PASSWORD_MINIMO),
            Validators.maxLength(PASSWORD_MAXIMO),
          ],
    );
    password.updateValueAndValidity();
  }

  guardar(): void {
    limpiarErroresApi(this.formulario);
    this.erroresGenerales.set([]);

    if (this.formulario.invalid) {
      this.formulario.markAllAsTouched();
      return;
    }

    const v = this.formulario.getRawValue();

    /**
     * Candado contra el autobloqueo.
     *
     * El servidor impide borrarse a uno mismo, pero no impide quitarse el rol
     * ADMIN ni deshabilitarse por la vía de `update`. Cualquiera de las dos deja
     * la delegación sin quien administre y solo se arregla entrando a la base de
     * datos a mano. Con dos usuarios en total, es un escenario real.
     */
    if (this.editandoseASiMismo()) {
      if (!v.enabled) {
        this.erroresGenerales.set([
          'No puede deshabilitar su propia cuenta: perdería el acceso al sistema de inmediato.',
        ]);
        return;
      }
      if (!v.roles.includes('ADMIN')) {
        this.erroresGenerales.set([
          'No puede quitarse el rol ADMIN a usted mismo: nadie podría volver a administrar usuarios.',
        ]);
        return;
      }
    }

    const enEdicion = this.editando();
    const cuerpo: CrearUsuario | ActualizarUsuario = {
      username: v.username.trim(),
      roles: v.roles,
      enabled: v.enabled,
    };

    // En edición, una contraseña vacía NO se manda: el backend la trata como
    // «no cambiar», pero enviar la cadena vacía dispararía la regla de longitud.
    if (v.password) cuerpo.password = v.password;

    this.guardando.set(true);
    const peticion = enEdicion
      ? this.servicio.actualizar(enEdicion.id, cuerpo)
      : this.servicio.crear(cuerpo as CrearUsuario);

    peticion.subscribe({
      next: () => {
        this.guardando.set(false);
        this.dialogoAbierto.set(false);
        this.avisos.exito(enEdicion ? 'Usuario actualizado.' : 'Usuario creado.');
        this.recargar();
      },
      error: (error: unknown) => {
        this.guardando.set(false);
        this.erroresGenerales.set(aplicarErroresApi(this.formulario, error));
      },
    });
  }

  /** Habilita o deshabilita, según cómo esté la fila. */
  alternarEstado(usuario: Usuario): void {
    if (this.esUsuarioActual(usuario)) {
      // El servidor responde 403 igualmente; decirlo aquí evita el viaje y da
      // un motivo en lugar de un «no tiene permisos».
      this.avisos.advertencia(
        'No puede deshabilitar su propia cuenta. Pídaselo a otro administrador.',
        'Acción no permitida',
      );
      return;
    }

    if (!usuario.enabled) {
      this.habilitar(usuario);
      return;
    }

    this.confirmacion.confirm({
      header: 'Deshabilitar usuario',
      message: `¿Deshabilitar a «${usuario.username}»? No podrá iniciar sesión, pero su cuenta se conserva y puede volver a habilitarla desde esta misma pantalla.`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Deshabilitar',
      rejectLabel: 'Cancelar',
      acceptButtonStyleClass: 'p-button-danger',
      rejectButtonProps: { severity: 'secondary', outlined: true },
      accept: () => {
        this.servicio.deshabilitar(usuario.id).subscribe({
          next: () => {
            this.avisos.exito('Usuario deshabilitado.');
            this.recargar();
          },
        });
      },
    });
  }

  /** Habilitar no destruye nada y se deshace deshabilitando: no se pregunta. */
  private habilitar(usuario: Usuario): void {
    this.servicio.actualizar(usuario.id, { enabled: true }).subscribe({
      next: () => {
        this.avisos.exito(`«${usuario.username}» puede volver a entrar.`);
        this.recargar();
      },
    });
  }

  mensaje(campo: keyof FormularioUsuario, etiqueta: string, genero: Genero = 'm'): string | null {
    const control = this.formulario.controls[campo];

    // `minlength` sobre un arreglo produce «debe tener al menos 1 caracteres».
    if (campo === 'roles' && control.touched && control.errors && !control.errors['servidor']) {
      return 'Elija al menos un rol.';
    }

    return mensajeDeControl(control, etiqueta, genero);
  }
}
