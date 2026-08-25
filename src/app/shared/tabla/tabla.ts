import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { IconFieldModule } from 'primeng/iconfield';
import { InputIconModule } from 'primeng/inputicon';
import { InputTextModule } from 'primeng/inputtext';
import { Table as TablaPrimeNG, TableLazyLoadEvent, TableModule } from 'primeng/table';
import { TooltipModule } from 'primeng/tooltip';

import { ConexionService } from '../../core/ui/conexion.service';
import { NotificacionesService } from '../../core/ui/notificaciones.service';
import { ExportacionService } from '../exportacion/exportacion.service';
import { ColumnaTabla, formatearCelda } from './columna';

/**
 * Espera tras la ultima pulsacion antes de consultar al servidor. 350 ms es el
 * punto donde deja de sentirse lento sin llegar a disparar una peticion por
 * letra.
 */
const RETARDO_BUSQUEDA_MS = 350;

/** Colores admitidos en el boton de la segunda accion. */
export type Severidad = 'danger' | 'success' | 'secondary';

/** Estado que la tabla pide al servidor cuando trabaja en modo paginado. */
export interface EstadoTabla {
  page: number;
  per_page: number;
  /** Con prefijo `-` para descendente, tal como lo espera la API. */
  sort?: string;
  q?: string;
}

/**
 * Tabla generica de la aplicacion.
 *
 * Reemplaza a DataTables + Buttons + jQuery del sistema actual, que ademas venia
 * por CDN. Cubre el patron que repiten las siete pantallas CRUD: barra con boton
 * de alta, buscador, exportacion, tabla y acciones por fila.
 *
 * Dos modos:
 * - **cliente** (`[servidor]="false"`): recibe todas las filas y pagina y filtra
 *   en el navegador. Para catalogos pequenos, como estatus.
 * - **servidor** (`[servidor]="true"`): emite `cambioEstado` con pagina, orden y
 *   busqueda, y la pantalla llama a la API. Obligatorio en ciudadanos: hoy el
 *   sistema manda los ~390 registros completos en cada carga.
 */
@Component({
  selector: 'app-tabla',
  imports: [
    TableModule,
    ButtonModule,
    InputTextModule,
    IconFieldModule,
    InputIconModule,
    TooltipModule,
    FormsModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './tabla.html',
})
export class Tabla<T extends { id: number }> {
  private readonly exportacion = inject(ExportacionService);
  private readonly avisos = inject(NotificacionesService);
  private readonly conexion = inject(ConexionService);

  readonly titulo = input.required<string>();
  readonly descripcion = input<string>('');
  readonly columnas = input.required<ColumnaTabla<T>[]>();
  readonly filas = input.required<T[]>();
  readonly cargando = input(false);

  /** Modo servidor: paginacion, orden y busqueda los resuelve la API. */
  readonly servidor = input(false);
  readonly total = input(0);
  readonly porPagina = input(25);

  readonly conBusqueda = input(true);
  readonly marcadorBusqueda = input('Buscar…');

  readonly textoNuevo = input('Nuevo');
  readonly puedeCrear = input(true);
  readonly puedeEditar = input(true);
  readonly puedeEliminar = input(true);

  /**
   * Aspecto de la PRIMERA accion de la fila. Normalmente es editar, pero no
   * siempre: documentos no tiene `update` en la API y ahi esa ranura abre el
   * visor. El evento sigue llamandose `editar`.
   */
  readonly iconoEditar = input('pi pi-pencil');
  readonly tooltipEditar = input('Editar');

  /**
   * La primera accion no escribe nada, asi que sigue disponible sin conexion.
   * Hoy solo documentos, donde ese boton abre el visor.
   */
  readonly accionPrincipalDeLectura = input(false);

  /**
   * Aspecto del boton de la segunda accion. Se parametriza porque no siempre es
   * destructiva: en ciudadanos, viendo la lista de bajas, esa misma accion
   * REACTIVA al ciudadano, y pintarla como una papelera roja seria enganoso.
   *
   * Admite una funcion de la fila para los listados donde ambos casos conviven:
   * usuarios muestra a la vez los activos y los deshabilitados, asi que el mismo
   * boton deshabilita en una fila y reactiva en la siguiente.
   */
  /**
   * Tercera accion de la fila, opcional y de solo lectura. Apagada por defecto:
   * las pantallas que no la configuran no cambian. Hoy solo el padron la usa,
   * para emitir constancias.
   */
  readonly puedeAccionExtra = input(false);
  readonly iconoExtra = input('pi pi-file-pdf');
  readonly tooltipExtra = input('Acción');

  /**
   * Ficha de solo lectura, la primera de la fila. Apagada por defecto, como la
   * accion extra: las pantallas que no la configuran no cambian.
   *
   * Existe porque una tabla no puede pintar las quince columnas de un registro
   * sin volverse ilegible, y esconder la mitad tras `prioridad: 'lg'` deja al
   * usuario sin forma de consultarlas desde el movil. Abrir el formulario de
   * edicion para MIRAR un dato es peor: invita a tocar lo que solo se venia a
   * leer y no esta disponible sin conexion.
   *
   * No escribe nada, asi que ni se deshabilita sin red (§4.2) ni pide permisos:
   * quien puede listar el registro puede ver su ficha.
   */
  readonly puedeVer = input(false);
  readonly iconoVer = input('pi pi-eye');
  readonly tooltipVer = input('Ver detalle');

  readonly iconoEliminar = input<string | ((fila: T) => string)>('pi pi-trash');
  readonly tooltipEliminar = input<string | ((fila: T) => string)>('Eliminar');
  readonly severidadEliminar = input<Severidad | ((fila: T) => Severidad)>('danger');

  /** Base del nombre de archivo de las exportaciones. */
  readonly nombreArchivo = input.required<string>();

  /**
   * De donde salen las filas al exportar, cuando no basta con las que hay en
   * pantalla.
   *
   * En modo servidor `[filas]` es SOLO la pagina visible: exportar el padron
   * daria un Excel de 25 de 392 ciudadanos, con el nombre y el titulo del
   * listado completo, y nadie notaria que faltan 367. La pantalla que trabaja
   * contra el servidor pasa aqui una funcion que recorre todas las paginas con
   * los filtros vigentes. Sin proveedor se exporta lo que hay cargado, que es lo
   * correcto en modo cliente: ahi estan todas las filas.
   */
  readonly proveedorExportacion = input<(() => Promise<T[]>) | null>(null);

  readonly nuevo = output<void>();
  readonly ver = output<T>();
  readonly editar = output<T>();
  readonly eliminar = output<T>();
  readonly accionExtra = output<T>();
  readonly cambioEstado = output<EstadoTabla>();

  /** Texto del buscador en modo cliente; en modo servidor viaja como `?q=`. */
  protected busqueda = '';

  /** Bloquea los dos botones mientras se reunen las filas y se genera el archivo. */
  protected readonly exportando = signal(false);

  private estado: EstadoTabla = { page: 1, per_page: this.porPagina() };
  private temporizadorBusqueda?: ReturnType<typeof setTimeout>;

  private readonly tablaPrimeNG = viewChild<TablaPrimeNG>('tabla');

  constructor() {
    /**
     * Vuelve a aplicar el filtro cuando llegan datos nuevos.
     *
     * En modo cliente, `p-table` guarda el resultado del filtro en
     * `filteredValue` y NO lo recalcula al cambiar `value`. Sin esto, tras
     * guardar o borrar con una busqueda activa la tabla sigue mostrando las
     * filas viejas: el usuario edita un registro, ve el nombre anterior y cree
     * que no se guardo.
     */
    effect(() => {
      const filas = this.filas();
      const tabla = this.tablaPrimeNG();
      if (this.servidor() || !tabla || !this.busqueda) return;

      void filas;
      queueMicrotask(() => tabla.filterGlobal(this.busqueda, 'contains'));
    });
  }

  protected readonly hayAcciones = computed(
    () => this.puedeVer() || this.puedeEditar() || this.puedeEliminar() || this.puedeAccionExtra(),
  );

  /**
   * Ancho de la columna de acciones. Cada boton redondeado ocupa ~2.5rem; con
   * los cuatro de ciudadanos, las 8rem fijas de antes los apretaban hasta
   * solaparse con el borde de la celda.
   */
  protected readonly anchoAcciones = computed(() => {
    const botones =
      (this.puedeVer() ? 1 : 0) +
      (this.puedeEditar() ? 1 : 0) +
      (this.puedeAccionExtra() ? 1 : 0) +
      (this.puedeEliminar() ? 1 : 0);
    return `${botones * 2.75 + 1}rem`;
  });

  /**
   * Modo consulta (§4.2): sin red se deshabilita todo lo que escribe, aqui, en el
   * origen. Es mejor que dejar abrir el dialogo, rellenarlo y perderlo al
   * guardar.
   *
   * Se exceptua la primera accion cuando la pantalla declara que solo lee
   * (`accionPrincipalDeLectura`): en documentos ese boton abre el visor, y un
   * archivo ya cacheado se puede seguir viendo sin red.
   */
  protected readonly sinConexion = this.conexion.sinConexion;

  protected readonly bloquearPrincipal = computed(
    () => this.sinConexion() && !this.accionPrincipalDeLectura(),
  );

  protected readonly camposBusqueda = computed(() => this.columnasVisibles().map((c) => c.campo));

  /**
   * Las que se pintan. Las declaradas `soloExportacion` siguen en `columnas()`
   * —y por tanto en el Excel y el PDF— pero no ocupan sitio en pantalla.
   */
  protected readonly columnasVisibles = computed(() =>
    this.columnas().filter((c) => !c.soloExportacion),
  );

  /** Total de columnas pintadas, para el `colspan` del mensaje de tabla vacia. */
  protected readonly numeroColumnas = computed(
    () => this.columnasVisibles().length + (this.hayAcciones() ? 1 : 0),
  );

  /** Resuelve un aspecto que puede venir fijo o calculado por fila. */
  protected aspecto<V>(valor: V | ((fila: T) => V), fila: T): V {
    return typeof valor === 'function' ? (valor as (fila: T) => V)(fila) : valor;
  }

  protected celda(fila: T, columna: ColumnaTabla<T>): string {
    return formatearCelda(fila, columna);
  }

  /** Columna que viaja como `?sort=`, que no siempre es la que se muestra. */
  protected campoDeOrden(columna: ColumnaTabla<T>): string {
    return columna.campoOrden ?? columna.campo;
  }

  /** Clases de visibilidad segun la prioridad declarada en la columna. */
  protected clasesColumna(columna: ColumnaTabla<T>): string {
    const alineacion =
      columna.alinear === 'derecha'
        ? 'text-right'
        : columna.alinear === 'centro'
          ? 'text-center'
          : '';

    switch (columna.prioridad) {
      case 'md':
        return `hidden md:table-cell ${alineacion}`;
      case 'lg':
        return `hidden lg:table-cell ${alineacion}`;
      default:
        return alineacion;
    }
  }

  /**
   * PrimeNG entrega el orden como campo + direccion; la API lo espera como
   * `sort=campo` o `sort=-campo`.
   */
  protected alCargarPerezoso(evento: TableLazyLoadEvent): void {
    const porPagina = evento.rows ?? this.porPagina();
    const pagina = Math.floor((evento.first ?? 0) / porPagina) + 1;

    const campo = typeof evento.sortField === 'string' ? evento.sortField : undefined;
    const sort = campo ? `${evento.sortOrder === -1 ? '-' : ''}${campo}` : undefined;

    this.estado = { page: pagina, per_page: porPagina, sort, q: this.busqueda || undefined };
    this.cambioEstado.emit(this.estado);
  }

  protected alBuscar(tabla: TablaPrimeNG): void {
    if (!this.servidor()) {
      tabla.filterGlobal(this.busqueda, 'contains');
      return;
    }

    /**
     * En modo servidor cada pulsacion seria una peticion. Se espera a que el
     * usuario deje de teclear: sin esto, escribir "Juan" lanza cuatro consultas
     * y las respuestas pueden llegar desordenadas, dejando en pantalla el
     * resultado de "Jua".
     */
    clearTimeout(this.temporizadorBusqueda);
    this.temporizadorBusqueda = setTimeout(() => {
      // Vuelve a la primera pagina: quedarse en la 7 tras filtrar deja la tabla vacia.
      tabla.first = 0;
      this.estado = { ...this.estado, page: 1, q: this.busqueda || undefined };
      this.cambioEstado.emit(this.estado);
    }, RETARDO_BUSQUEDA_MS);
  }

  /**
   * Fuerza una recarga con el estado actual (pagina, orden y busqueda), para
   * usar despues de guardar o borrar sin perder donde estaba el usuario.
   */
  recargar(): void {
    if (this.servidor()) this.cambioEstado.emit(this.estado);
  }

  /**
   * Devuelve el paginador a la primera pagina, sin emitir nada: quien la llama
   * decide cuando recargar.
   *
   * Hace falta porque la pantalla no puede mover el paginador por su cuenta. Al
   * cambiar un filtro se pide la pagina 1, pero si el paginador se queda
   * marcando la 3 el usuario ve datos de la primera pagina bajo el numero de la
   * tercera, y el siguiente clic en una cabecera vuelve a pedir la 3.
   */
  irAPrimeraPagina(): void {
    this.estado = { ...this.estado, page: 1 };

    const tabla = this.tablaPrimeNG();
    if (tabla) tabla.first = 0;
  }

  /**
   * Vacia el buscador y vuelve a la primera pagina, sin emitir nada: quien la
   * llama decide cuando recargar.
   */
  limpiarBusqueda(): void {
    clearTimeout(this.temporizadorBusqueda);
    this.busqueda = '';
    this.estado = { ...this.estado, q: undefined };
    this.irAPrimeraPagina();

    const tabla = this.tablaPrimeNG();
    if (tabla && !this.servidor()) tabla.filterGlobal('', 'contains');
  }

  protected async exportarExcel(): Promise<void> {
    this.exportando.set(true);
    try {
      const filas = await this.filasAExportar();
      if (filas) await this.exportacion.excel(filas, this.columnas(), this.nombreArchivo());
    } finally {
      this.exportando.set(false);
    }
  }

  protected async exportarPdf(): Promise<void> {
    this.exportando.set(true);
    try {
      const filas = await this.filasAExportar();
      if (filas) {
        await this.exportacion.pdf(filas, this.columnas(), this.nombreArchivo(), this.titulo());
      }
    } finally {
      this.exportando.set(false);
    }
  }

  /**
   * Filas que van al archivo: las cargadas, o las que devuelva el proveedor si
   * la pantalla dio uno (ver `proveedorExportacion`).
   *
   * `null` significa que el proveedor fallo y ya se aviso: no hay que generar
   * nada. Un arreglo vacio es distinto —no hay datos— y lo resuelve el propio
   * servicio de exportacion.
   */
  private async filasAExportar(): Promise<T[] | null> {
    const proveedor = this.proveedorExportacion();
    if (!proveedor) return [...this.filas()];

    try {
      return await proveedor();
    } catch {
      this.avisos.error('No se pudieron reunir los datos para exportar.');
      return null;
    }
  }
}
