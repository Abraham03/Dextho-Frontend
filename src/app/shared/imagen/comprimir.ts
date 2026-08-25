/**
 * Compresión de imágenes en el navegador, antes de subir (Capa 1 del §5 del
 * plan).
 *
 * El disco del servidor no es el problema —hay 198 GB libres—: el problema es el
 * tiempo de subida sobre un internet que puede fallar. **Lo que no se sube, no se
 * cae.** Un escaneo de teléfono de 8 MB se convierte aquí en unos 900 KB antes de
 * salir a la red, con la misma legibilidad para un documento oficial.
 *
 * Los mismos números que usa la Capa 2 en el servidor (`DOCUMENTOS_IMAGEN_MAX_PX`
 * y `DOCUMENTOS_IMAGEN_CALIDAD`), para que comprimir aquí no dé un resultado
 * distinto que comprimir allá.
 *
 * **Los PDF no se tocan.** Recomprimirlos en el navegador exigiría una librería
 * pesada y arriesgar un documento oficial ilegible; de eso se encarga Ghostscript
 * en el servidor. Para ellos la pantalla solo avisa del tamaño.
 */

/** Lado mayor máximo, en píxeles. */
export const LADO_MAXIMO = 2000;

/** Calidad JPEG del resultado. */
export const CALIDAD_JPEG = 0.75;

/**
 * Por debajo de este tamaño no se recomprime: el ahorro no compensa el riesgo de
 * degradar una credencial que ya era pequeña.
 */
export const MINIMO_PARA_COMPRIMIR = 512 * 1024;

const COMPRIMIBLES = ['image/jpeg', 'image/png', 'image/webp'];

/** Extensiones que el navegador sabe decodificar y este módulo recomprime. */
const EXTENSIONES_COMPRIMIBLES = ['jpg', 'jpeg', 'png', 'webp'];

export interface ResultadoCompresion {
  /** El archivo a subir: el comprimido, o el original si no se tocó. */
  archivo: File;
  bytesOriginales: number;
  bytesFinales: number;
  /** `false` cuando se devuelve el original tal cual. */
  comprimida: boolean;
}

/**
 * ¿Merece la pena intentarlo?
 *
 * Se mira el tipo declarado y, si viene vacío —pasa con archivos arrastrados
 * desde algunos gestores—, la extensión.
 */
export function esImagenComprimible(archivo: File): boolean {
  if (archivo.size <= MINIMO_PARA_COMPRIMIR) return false;

  if (archivo.type) return COMPRIMIBLES.includes(archivo.type);

  const extension = archivo.name.split('.').pop()?.toLowerCase() ?? '';
  return EXTENSIONES_COMPRIMIBLES.includes(extension);
}

/**
 * Medidas de destino conservando la proporción. Si ya cabe, se devuelve igual:
 * ampliar una imagen pequeña solo añade peso sin añadir información.
 */
export function calcularDestino(
  ancho: number,
  alto: number,
  ladoMaximo = LADO_MAXIMO,
): { ancho: number; alto: number } {
  const ladoMayor = Math.max(ancho, alto);
  if (ladoMayor <= ladoMaximo) return { ancho, alto };

  const escala = ladoMaximo / ladoMayor;
  return {
    ancho: Math.max(1, Math.round(ancho * escala)),
    alto: Math.max(1, Math.round(alto * escala)),
  };
}

/**
 * Redimensiona y recomprime a JPEG. Devuelve el original si no aplica, si el
 * resultado no ahorra nada o si el navegador no pudo decodificar la imagen: la
 * subida nunca debe quedarse sin archivo por un fallo de la optimización.
 */
export async function comprimirImagen(archivo: File): Promise<ResultadoCompresion> {
  const sinTocar: ResultadoCompresion = {
    archivo,
    bytesOriginales: archivo.size,
    bytesFinales: archivo.size,
    comprimida: false,
  };

  if (!esImagenComprimible(archivo)) return sinTocar;

  try {
    const bitmap = await createImageBitmap(archivo);
    const destino = calcularDestino(bitmap.width, bitmap.height);

    const lienzo = document.createElement('canvas');
    lienzo.width = destino.ancho;
    lienzo.height = destino.alto;

    const contexto = lienzo.getContext('2d');
    if (!contexto) {
      bitmap.close();
      return sinTocar;
    }

    // Fondo blanco antes de dibujar: un PNG con transparencia pasado a JPEG
    // deja los huecos NEGROS, y una credencial escaneada con fondo recortado
    // saldría con manchas.
    contexto.fillStyle = '#ffffff';
    contexto.fillRect(0, 0, destino.ancho, destino.alto);
    contexto.drawImage(bitmap, 0, 0, destino.ancho, destino.alto);
    bitmap.close();

    const blob = await new Promise<Blob | null>((resolver) =>
      lienzo.toBlob(resolver, 'image/jpeg', CALIDAD_JPEG),
    );

    // Recomprimir un JPEG ya optimizado puede salir más grande.
    if (!blob || blob.size >= archivo.size) return sinTocar;

    return {
      archivo: new File([blob], nombreComoJpg(archivo.name), {
        type: 'image/jpeg',
        lastModified: Date.now(),
      }),
      bytesOriginales: archivo.size,
      bytesFinales: blob.size,
      comprimida: true,
    };
  } catch {
    return sinTocar;
  }
}

/**
 * El contenido pasa a ser JPEG, así que la extensión también: subir un
 * `credencial.png` que en realidad es JPEG hace que el servidor lo rechace, que
 * valida el MIME real contra la extensión declarada.
 */
export function nombreComoJpg(nombre: string): string {
  return nombre.replace(/\.[^.]+$/, '') + '.jpg';
}
