import { Injectable, inject } from '@angular/core';
import { MessageService } from 'primeng/api';

/**
 * Avisos al usuario.
 *
 * Reemplaza al `#modalServidor` del sistema actual, que mostraba exitos y
 * errores en la misma alerta roja ("Ciudadano guardado correctamente" en rojo).
 * Aqui cada severidad tiene su color.
 */
@Injectable({ providedIn: 'root' })
export class NotificacionesService {
  private readonly mensajes = inject(MessageService);

  exito(detalle: string, resumen = 'Listo'): void {
    this.mensajes.add({ severity: 'success', summary: resumen, detail: detalle, life: 3000 });
  }

  info(detalle: string, resumen = 'Información'): void {
    this.mensajes.add({ severity: 'info', summary: resumen, detail: detalle, life: 4000 });
  }

  advertencia(detalle: string, resumen = 'Atención'): void {
    this.mensajes.add({ severity: 'warn', summary: resumen, detail: detalle, life: 5000 });
  }

  error(detalle: string, resumen = 'Error'): void {
    this.mensajes.add({ severity: 'error', summary: resumen, detail: detalle, life: 6000 });
  }

  limpiar(): void {
    this.mensajes.clear();
  }
}
