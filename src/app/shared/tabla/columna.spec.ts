import {
  ColumnaTabla,
  formatearCelda,
  formatearFecha,
  formatearMoneda,
  leerCampo,
} from './columna';

interface Fila {
  id: number;
  nombre: string;
  monto: number;
  pagado: boolean;
  fecha: string | null;
  estatus?: { nombre: string };
}

const fila: Fila = {
  id: 1,
  nombre: 'Juan',
  monto: 1234.5,
  pagado: false,
  fecha: '2026-01-31',
  estatus: { nombre: 'Activo' },
};

describe('formatearFecha', () => {
  it('convierte YYYY-MM-DD a DD/MM/YYYY', () => {
    expect(formatearFecha('2026-01-31')).toBe('31/01/2026');
  });

  it('no retrocede un día en zonas horarias negativas', () => {
    // `new Date('2026-01-01')` se interpreta como UTC y en México (UTC-6) cae en
    // el 31 de diciembre. Es el fallo que este formateo evita.
    expect(formatearFecha('2026-01-01')).toBe('01/01/2026');
  });

  it('devuelve la cadena tal cual si no reconoce el formato', () => {
    expect(formatearFecha('sin fecha')).toBe('sin fecha');
  });
});

describe('leerCampo', () => {
  it('lee rutas anidadas con punto', () => {
    expect(leerCampo(fila, 'estatus.nombre')).toBe('Activo');
  });

  it('devuelve undefined si la relación no viene cargada', () => {
    expect(leerCampo({ id: 1 }, 'estatus.nombre')).toBeUndefined();
  });
});

describe('formatearCelda', () => {
  const col = (c: Partial<ColumnaTabla<Fila>>): ColumnaTabla<Fila> =>
    ({ campo: 'nombre', encabezado: '', ...c }) as ColumnaTabla<Fila>;

  it('formatea moneda en pesos mexicanos', () => {
    expect(formatearCelda(fila, col({ campo: 'monto', tipo: 'moneda' }))).toContain('1,234.50');
  });

  it('traduce los booleanos a Sí/No', () => {
    expect(formatearCelda(fila, col({ campo: 'pagado', tipo: 'booleano' }))).toBe('No');
  });

  it('muestra un guion cuando el valor es nulo', () => {
    expect(formatearCelda({ ...fila, fecha: null }, col({ campo: 'fecha', tipo: 'fecha' }))).toBe(
      '—',
    );
  });

  it('usa la función `valor` cuando la columna es derivada', () => {
    const columna = col({ campo: 'derivado', valor: (f) => `${f.nombre} (${f.id})` });
    expect(formatearCelda(fila, columna)).toBe('Juan (1)');
  });
});

describe('formatearMoneda', () => {
  it('da el mismo texto que una celda de tipo moneda', () => {
    // La ficha del ciudadano y la tabla comparten formateador a proposito: dos
    // Intl distintos acaban discrepando en los separadores.
    expect(formatearMoneda(1234.5)).toBe(
      formatearCelda(fila, { campo: 'monto', encabezado: '', tipo: 'moneda' }),
    );
  });
});
