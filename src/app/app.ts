import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ConfirmDialog } from 'primeng/confirmdialog';
import { Toast } from 'primeng/toast';

/**
 * Raiz de la aplicacion.
 *
 * El toast y el dialogo de confirmacion se montan aqui UNA SOLA VEZ, por encima
 * del router, para que sobrevivan a los cambios de ruta y esten disponibles
 * tambien en la pantalla de login (que queda fuera del shell).
 *
 * En pantallas estrechas el toast pasa a ocupar el ancho completo con un margen:
 * anclado a la derecha se sale del viewport en un movil.
 */
@Component({
  selector: 'app-root',
  imports: [RouterOutlet, Toast, ConfirmDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p-toast
      position="top-right"
      [breakpoints]="{ '640px': { width: 'calc(100vw - 2rem)', right: '1rem', left: '1rem' } }"
    />
    <p-confirmdialog [breakpoints]="{ '960px': '75vw', '640px': '95vw' }" />
    <router-outlet />
  `,
})
export class App {}
