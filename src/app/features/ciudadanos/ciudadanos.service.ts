import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { ApiService } from '../../core/api/api.service';
import {
  CatalogoConstancias,
  Ciudadano,
  GuardarCiudadano,
  ParametrosCiudadanos,
  RespuestaPaginada,
} from '../../core/api/modelos';

const RUTA = '/ciudadanos';

/**
 * Padron de ciudadanos.
 *
 * La paginacion, la busqueda y los filtros los resuelve el SERVIDOR: `listar`
 * devuelve la respuesta paginada completa, con `meta.total` para el paginador.
 *
 * Es el cambio de fondo respecto al sistema actual, que pide los ~390 ciudadanos
 * enteros —con sus multas, cargos y documentos anidados— en cada carga de
 * pantalla y filtra en el navegador. Funciona con 390; con 3000 no.
 */
@Injectable({ providedIn: 'root' })
export class CiudadanosService {
  private readonly api = inject(ApiService);

  listar(parametros: ParametrosCiudadanos): Observable<RespuestaPaginada<Ciudadano>> {
    return this.api.listar<Ciudadano>(RUTA, { ...parametros });
  }

  /**
   * El padron completo, ya filtrado y sin paginar, para el Excel.
   *
   * Acepta los mismos filtros que `listar` —asi se exporta lo que esta en
   * pantalla— y devuelve todo en UNA peticion: el tope de `per_page` protege el
   * listado interactivo, no la exportacion (§1.7 de HALLAZGOS-BACKEND.md).
   */
  exportar(parametros: ParametrosCiudadanos): Observable<Ciudadano[]> {
    return this.api.listarTodo<Ciudadano>(`${RUTA}/exportar`, { ...parametros });
  }

  /**
   * Constancia en PDF (§2.1). El servidor responde 409 —con el motivo en
   * `message`— cuando el padron no da para emitirla: sin domicilio no hay
   * constancia de residencia, y con multas pendientes no hay constancia de no
   * adeudo.
   */
  /** Que constancias puede recibir hoy este ciudadano, y por que no las demas. */
  constanciasDisponibles(id: number): Observable<CatalogoConstancias> {
    return this.api.obtenerCrudo<CatalogoConstancias>(`${RUTA}/${id}/constancias`);
  }

  /**
   * Emite la constancia. `campos` lleva los datos que no estan en el padron y
   * captura el delegado —oficio, ingreso, predio—; el servidor los valida
   * contra la definicion de la plantilla y responde 422 por campo.
   */
  constancia(
    id: number,
    clave: string,
    campos: Record<string, string | undefined> = {},
  ): Observable<Blob> {
    const parametros = new URLSearchParams({ formato: 'docx' });

    for (const [clave, valor] of Object.entries(campos)) {
      // Un campo que el delegado no tocó no viaja: mandarlo vacío no es lo
      // mismo que no mandarlo para las reglas del FormRequest.
      if (valor === undefined) continue;
      parametros.set(`campos[${clave}]`, valor);
    }

    return this.api.descargar(`${RUTA}/${id}/constancias/${clave}?${parametros.toString()}`);
  }

  /**
   * Un ciudadano suelto. Lo usa el selector en cascada al editar: con el id
   * guardado en la multa o el cargo hay que averiguar su grupo para poder
   * listar a sus vecinos.
   *
   * OJO: `show` NO trae `multas_adeudadas` ni `total_adeudado`; esos dos se
   * calculan solo en el listado.
   */
  obtener(id: number): Observable<Ciudadano> {
    return this.api.obtener<Ciudadano>(`${RUTA}/${id}`);
  }

  crear(datos: GuardarCiudadano): Observable<Ciudadano> {
    return this.api.crear<Ciudadano>(RUTA, datos);
  }

  actualizar(id: number, datos: Partial<GuardarCiudadano>): Observable<Ciudadano> {
    return this.api.actualizar<Ciudadano>(`${RUTA}/${id}`, datos);
  }

  /** Borrado logico: el servidor pone `activo = false`, no borra la fila. */
  darDeBaja(id: number): Observable<void> {
    return this.api.eliminar(`${RUTA}/${id}`);
  }
}
