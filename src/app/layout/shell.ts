import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { RippleModule } from 'primeng/ripple';

import { AuthService } from '../core/auth/auth.service';
import { ConexionService } from '../core/ui/conexion.service';

interface ItemMenu {
  etiqueta: string;
  ruta: string;
  icono: string;
  /** Visible solo para ADMIN. */
  soloAdmin?: boolean;
  /** Pantalla aun no construida: se muestra en gris y no navega. */
  pendiente?: boolean;
}

/**
 * Shell de la aplicacion: navbar + area de contenido.
 *
 * Existe UNA sola vez, frente al sistema actual, que tiene el navbar copiado
 * literalmente en los ocho templates de Thymeleaf.
 *
 * Se usa un navbar propio en lugar de p-menubar porque necesitamos control fino
 * del colapso responsivo, del estado activo y del bloque de sesion a la derecha.
 *
 * Anadidos respecto al sistema actual:
 * - Boton de CERRAR SESION, que hoy no existe en ninguna pantalla pese a que
 *   login.html ya maneja el parametro ?logout (PLAN-MIGRACION.md §10.1).
 * - Indicador de la ruta activa.
 * - Usuarios y Estatus ocultos para el rol USER.
 */
@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, ButtonModule, RippleModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './shell.html',
})
export class Shell {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  readonly usuario = this.auth.usuario;
  readonly cerrando = signal(false);
  readonly menuAbierto = signal(false);

  /**
   * Aviso de modo consulta (§4.2). Va en el shell y no en cada pantalla: es
   * estado de la aplicacion, no de una tabla, y tiene que verse igual en las
   * nueve.
   */
  private readonly conexion = inject(ConexionService);
  readonly sinConexion = this.conexion.sinConexion;

  /** Da la conexion por recuperada; la siguiente peticion dira la verdad. */
  reintentarConexion(): void {
    this.conexion.reintentar();
  }

  private readonly items: ItemMenu[] = [
    { etiqueta: 'Inicio', ruta: '/dashboard', icono: 'pi-home' },
    { etiqueta: 'Usuarios', ruta: '/usuarios', icono: 'pi-users', soloAdmin: true },
    { etiqueta: 'Ciudadanos', ruta: '/ciudadanos', icono: 'pi-id-card' },
    { etiqueta: 'Tareas', ruta: '/tareas', icono: 'pi-check-square' },
    { etiqueta: 'Documentos', ruta: '/documentos', icono: 'pi-file' },
    { etiqueta: 'Multas', ruta: '/multas', icono: 'pi-dollar' },
    { etiqueta: 'Cargos', ruta: '/cargos', icono: 'pi-briefcase' },
    // Estatus no esta aqui: es un catalogo que se toca de tarde en tarde, y vive
    // en Ajustes junto a los demas (constancias, cargos, sede).
  ];

  /**
   * Ajustes no esta en la lista de destinos: vive junto al nombre del usuario,
   * con el resto del bloque de sesion.
   *
   * No es un sitio del padron —no se navega a el a diario, como a ciudadanos o
   * multas—, sino la configuracion de quien esta dentro. Ahi tambien se queda
   * siempre visible, sin depender de que se abra la hamburguesa.
   */
  readonly esAdmin = this.auth.esAdmin;

  /** Mismo orden que el navbar del sistema actual, para no desorientar al delegado. */
  readonly menu = computed(() => {
    const esAdmin = this.auth.esAdmin();
    return this.items.filter((item) => !item.soloAdmin || esAdmin);
  });

  alternarMenu(): void {
    this.menuAbierto.update((abierto) => !abierto);
  }

  cerrarMenu(): void {
    this.menuAbierto.set(false);
  }

  cerrarSesion(): void {
    this.cerrando.set(true);
    this.auth.logout().subscribe({
      next: () => {
        this.cerrando.set(false);
        this.cerrarMenu();
        void this.router.navigate(['/login']);
      },
    });
  }
}
