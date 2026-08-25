import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { ApiService } from '../../core/api/api.service';
import {
  ConstanciaPlantilla,
  GuardarPlantilla,
  OpcionesPlantillas,
} from '../../core/api/modelos';

const RUTA = '/constancias';

/**
 * Catalogo de constancias (§2.1).
 *
 * Que constancias emite la delegacion es un DATO: se agregan y se redactan desde
 * Ajustes, sin desplegar. Lo unico que sigue siendo codigo es el `requisito`
 * —que debe cumplir el ciudadano—, porque cada uno consulta la base de otra
 * forma; por eso el servidor los ofrece en `opciones()` en vez de dejar escribir
 * uno cualquiera.
 */
@Injectable({ providedIn: 'root' })
export class PlantillasService {
  private readonly api = inject(ApiService);

  listar(): Observable<ConstanciaPlantilla[]> {
    return this.api.listarTodo<ConstanciaPlantilla>(RUTA);
  }

  opciones(): Observable<OpcionesPlantillas> {
    return this.api.obtenerCrudo<OpcionesPlantillas>(`${RUTA}/opciones`);
  }

  crear(datos: GuardarPlantilla): Observable<ConstanciaPlantilla> {
    return this.api.crear<ConstanciaPlantilla>(RUTA, datos);
  }

  actualizar(clave: string, datos: Partial<GuardarPlantilla>): Observable<ConstanciaPlantilla> {
    return this.api.actualizar<ConstanciaPlantilla>(`${RUTA}/${clave}`, datos);
  }

  eliminar(clave: string): Observable<void> {
    return this.api.eliminar(`${RUTA}/${clave}`);
  }
}
