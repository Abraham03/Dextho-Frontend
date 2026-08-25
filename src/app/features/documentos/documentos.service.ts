import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { ApiService } from '../../core/api/api.service';
import {
  Documento,
  ParametrosDocumentos,
  RespuestaPaginada,
  SubirDocumento,
} from '../../core/api/modelos';

const RUTA = '/documentos';

/**
 * Documentos escaneados del padron.
 *
 * Tres diferencias con el resto de recursos:
 * - **No hay `update`.** La API solo expone index, show, store y destroy: un
 *   archivo no se edita, se sube otro.
 * - **`store` es multipart**, no JSON.
 * - **El borrado es fisico** y respeta la deduplicacion: el servicio del
 *   servidor solo borra el binario si ningun otro documento comparte su hash.
 */
@Injectable({ providedIn: 'root' })
export class DocumentosService {
  private readonly api = inject(ApiService);

  listar(parametros: ParametrosDocumentos): Observable<RespuestaPaginada<Documento>> {
    return this.api.listar<Documento>(RUTA, { ...parametros });
  }

  /**
   * El listado completo, ya filtrado y sin paginar, para el Excel. Acepta los
   * mismos filtros que `listar` y responde en UNA peticion: el tope de
   * `per_page` protege el listado interactivo, no la exportacion (§1.7).
   */
  exportar(parametros: ParametrosDocumentos): Observable<Documento[]> {
    return this.api.listarTodo<Documento>(`${RUTA}/exportar`, { ...parametros });
  }

  /**
   * Sube el archivo con sus metadatos.
   *
   * Se manda un `FormData` tal cual: si se le pusiera `Content-Type` a mano, el
   * navegador no anadiria el `boundary` y el servidor no sabria separar las
   * partes. HttpClient lo deja en paz precisamente por eso.
   */
  subir(datos: SubirDocumento): Observable<Documento> {
    const cuerpo = new FormData();
    cuerpo.append('file', datos.file);
    cuerpo.append('tipo_documento', datos.tipo_documento);
    cuerpo.append('descripcion', datos.descripcion);
    cuerpo.append('fecha_emitida', datos.fecha_emitida);
    cuerpo.append('nombre_delegado', datos.nombre_delegado);
    cuerpo.append('ciudadanos_id', String(datos.ciudadanos_id));

    return this.api.crear<Documento>(RUTA, cuerpo);
  }

  /**
   * Binario del documento.
   *
   * Se arma la ruta a mano en vez de usar `url_archivo` del recurso: esa URL la
   * genera el backend con su `APP_URL`, que en un despliegue mal configurado
   * apunta a otro host. La ruta relativa siempre cae en la API que el frontend
   * tiene configurada.
   */
  descargar(id: number): Observable<Blob> {
    return this.api.descargar(`${RUTA}/${id}/archivo`);
  }

  /** Borrado FISICO de la fila; el binario solo si nadie mas lo comparte. */
  eliminar(id: number): Observable<void> {
    return this.api.eliminar(`${RUTA}/${id}`);
  }
}
