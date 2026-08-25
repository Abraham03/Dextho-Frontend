import {
  ChangeDetectionStrategy,
  Component,
  computed,
  forwardRef,
  inject,
  input,
  signal,
} from '@angular/core';
import { ControlValueAccessor, FormsModule, NG_VALUE_ACCESSOR } from '@angular/forms';
import { SelectModule } from 'primeng/select';

import { Ciudadano } from '../../core/api/modelos';
import { CiudadanosService } from '../../features/ciudadanos/ciudadanos.service';

/** El padron usa los grupos 1 a 8; el backend admite hasta 99. */
const GRUPOS = Array.from({ length: 8 }, (_, i) => ({ label: `Grupo ${i + 1}`, value: i + 1 }));

/** Un grupo ronda los 50 ciudadanos; 200 es el tope del backend y sobra. */
const POR_GRUPO = 200;

/**
 * Selector Grupo → Ciudadano en cascada.
 *
 * Multas y cargos apuntan a un ciudadano, y son 392: un desplegable con todo el
 * padron es inmanejable con el dedo y obliga a bajar la lista entera. Primero se
 * elige el grupo —que el delegado sabe de memoria— y eso deja unos 45 nombres,
 * ya filtrables escribiendo.
 *
 * Es un `ControlValueAccessor`: por fuera se comporta como un control mas del
 * formulario (`formControlName="ciudadanos_id"`) y lo que entrega es el **id**,
 * que es lo que espera la API.
 */
@Component({
  selector: 'app-selector-ciudadano',
  imports: [SelectModule, FormsModule],
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => SelectorCiudadano),
      multi: true,
    },
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './selector-ciudadano.html',
})
export class SelectorCiudadano implements ControlValueAccessor {
  private readonly ciudadanos = inject(CiudadanosService);

  /** Prefijo de los `id` del DOM, para que dos selectores en la misma pantalla no choquen. */
  readonly idBase = input('ciudadano');

  readonly grupos = GRUPOS;
  readonly grupo = signal<number | null>(null);
  readonly cargando = signal(false);
  readonly valor = signal<number | null>(null);
  readonly deshabilitado = signal(false);

  private readonly lista = signal<Ciudadano[]>([]);

  /**
   * Un ciudadano dado de baja sigue teniendo multas y cargos. La lista que se
   * ofrece para elegir son los activos, pero si el que ya estaba guardado es una
   * baja hay que enseñarlo igualmente —y decirlo—, o al abrir la edicion el
   * campo apareceria vacio y el usuario creeria que la multa no tiene dueño.
   */
  readonly opciones = computed(() =>
    this.lista().map((c) => ({
      label: c.activo ? c.nombre_completo : `${c.nombre_completo} (dado de baja)`,
      value: c.id,
    })),
  );

  private alCambiar: (id: number | null) => void = () => {};
  private alTocar: () => void = () => {};

  writeValue(id: number | null): void {
    const nuevo = id ?? null;

    // El formulario devuelve el valor que este mismo control acaba de emitir.
    // Sin esta salida, elegir un nombre dispararia dos peticiones para averiguar
    // lo que ya se sabe.
    if (nuevo === this.valor()) return;

    this.valor.set(nuevo);

    if (nuevo === null) {
      this.grupo.set(null);
      this.lista.set([]);
      return;
    }

    // Ya esta entre los cargados: basta con dejarlo seleccionado.
    if (this.lista().some((c) => c.id === nuevo)) return;

    // Edicion: solo se conoce el id. Se pide el ciudadano para saber de que
    // grupo es y poder pintar la lista donde esta.
    this.cargando.set(true);
    this.ciudadanos.obtener(nuevo).subscribe({
      next: (ciudadano) => {
        this.grupo.set(ciudadano.grupo);
        this.cargarGrupo(ciudadano.grupo, ciudadano);
      },
      error: () => this.cargando.set(false),
    });
  }

  registerOnChange(fn: (id: number | null) => void): void {
    this.alCambiar = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.alTocar = fn;
  }

  setDisabledState(deshabilitado: boolean): void {
    this.deshabilitado.set(deshabilitado);
  }

  /** Cambiar de grupo invalida al ciudadano elegido: ya no esta en la lista. */
  alElegirGrupo(grupo: number | null): void {
    this.grupo.set(grupo);
    this.valor.set(null);
    this.alCambiar(null);
    this.alTocar();

    if (grupo == null) {
      this.lista.set([]);
      return;
    }

    this.cargarGrupo(grupo);
  }

  alElegirCiudadano(id: number | null): void {
    this.valor.set(id);
    this.alCambiar(id);
    this.alTocar();
  }

  /**
   * Trae los activos del grupo, ordenados por apellido paterno —que es como se
   * busca a alguien en un padron—. `yaGuardado` es el ciudadano que traia el
   * formulario: si no viene en la lista (por estar dado de baja) se añade al
   * frente para que el campo no se quede vacio.
   */
  private cargarGrupo(grupo: number, yaGuardado?: Ciudadano): void {
    this.cargando.set(true);

    this.ciudadanos
      .listar({ grupo, per_page: POR_GRUPO, activo: 1, sort: 'apellido_p' })
      .subscribe({
        next: (respuesta) => {
          const filas = respuesta.data;
          const falta = yaGuardado && !filas.some((c) => c.id === yaGuardado.id);
          this.lista.set(falta ? [yaGuardado, ...filas] : filas);
          this.cargando.set(false);
        },
        error: () => {
          this.lista.set(yaGuardado ? [yaGuardado] : []);
          this.cargando.set(false);
        },
      });
  }
}
