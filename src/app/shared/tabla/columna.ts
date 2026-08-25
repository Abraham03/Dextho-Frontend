/**
 * Definicion de una columna de la tabla generica.
 *
 * Un objeto plano en vez de componentes `<app-columna>`: las pantallas declaran
 * sus columnas en el TypeScript, donde ya viven los tipos, y la plantilla queda
 * en una sola linea.
 */
export interface ColumnaTabla<T> {
  /** Clave del objeto. Admite rutas con punto: 'estatus.nombre'. */
  campo: string;

  encabezado: string;

  /** Como se formatea el valor. Por defecto, texto tal cual. */
  tipo?: 'texto' | 'numero' | 'moneda' | 'fecha' | 'booleano';

  /**
   * Si la columna se puede ordenar. Solo debe activarse en las columnas de la
   * LISTA BLANCA del backend: una columna fuera de ella no da error, el servidor
   * la ignora en silencio y ordena por su criterio por defecto, lo que se ve
   * como un fallo sin serlo.
   */
  ordenable?: boolean;

  /**
   * Columna por la que ordenar, cuando no coincide con la que se muestra.
   *
   * Caso real: la tabla de ciudadanos muestra `nombre_completo`, que es un
   * accessor calculado en PHP y no existe como columna de la base. Ordenar por
   * el apellido paterno es lo que espera quien consulta un padron.
   */
  campoOrden?: string;

  /**
   * Cuando la columna deja de mostrarse al estrechar la pantalla.
   * 'siempre' = nunca se oculta (identificacion y acciones).
   * 'md' = se oculta por debajo de 768 px.
   * 'lg' = se oculta por debajo de 1024 px (dato secundario).
   */
  prioridad?: 'siempre' | 'md' | 'lg';

  /** Ancho fijo, p. ej. '8rem'. Sin esto la columna se reparte el sobrante. */
  ancho?: string;

  /** Valor derivado, cuando no basta con leer un campo. */
  valor?: (fila: T) => string | number | boolean | null;

  /** Excluye la columna de las exportaciones. Por defecto todas se exportan. */
  exportable?: boolean;

  /**
   * La columna alimenta el Excel y el PDF pero NO se pinta en pantalla.
   *
   * El inverso de `exportable: false`, y esta aqui por el padron: sus datos
   * secundarios —representante, si vive en el pueblo— amontonaban la tabla
   * hasta hacerla ilegible, pero borrarlos de `columnas` los habria borrado
   * tambien del Excel, que es el que la delegacion archiva. En pantalla se
   * consultan en la ficha del ciudadano.
   */
  soloExportacion?: boolean;

  /** Alineacion del contenido. Los numeros van a la derecha. */
  alinear?: 'izquierda' | 'centro' | 'derecha';
}

const MONEDA = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });
const ENTERO = new Intl.NumberFormat('es-MX');

/** Pesos mexicanos. Exportada para que la ficha del ciudadano diga lo mismo que la celda. */
export function formatearMoneda(valor: number): string {
  return MONEDA.format(valor);
}

/** Lee 'estatus.nombre' sobre un objeto anidado. */
export function leerCampo(fila: unknown, campo: string): unknown {
  return campo
    .split('.')
    .reduce<unknown>(
      (valor, clave) =>
        valor && typeof valor === 'object' ? (valor as Record<string, unknown>)[clave] : undefined,
      fila,
    );
}

/**
 * Valor ya formateado para mostrar y para exportar. La misma funcion en ambos
 * sitios, para que el Excel diga exactamente lo que dice la pantalla.
 */
export function formatearCelda<T>(fila: T, columna: ColumnaTabla<T>): string {
  const bruto = columna.valor ? columna.valor(fila) : leerCampo(fila, columna.campo);

  if (bruto === null || bruto === undefined || bruto === '') return '—';

  switch (columna.tipo) {
    case 'moneda':
      return formatearMoneda(Number(bruto));
    case 'numero':
      return ENTERO.format(Number(bruto));
    case 'booleano':
      return bruto ? 'Sí' : 'No';
    case 'fecha':
      return formatearFecha(String(bruto));
    default:
      return String(bruto);
  }
}

/**
 * 'YYYY-MM-DD' a 'DD/MM/YYYY'.
 *
 * Se parte la cadena a mano en vez de usar `new Date(...)`: el constructor
 * interpreta 'YYYY-MM-DD' como UTC y, al mostrarlo en la zona de Mexico
 * (UTC-6), TODAS las fechas retroceden un dia. Es un error clasico y aqui
 * afectaria a fechas de nacimiento y de ingreso del padron.
 */
export function formatearFecha(iso: string): string {
  const partes = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!partes) return iso;
  const [, anio, mes, dia] = partes;
  return `${dia}/${mes}/${anio}`;
}
