import { aFechaLocal, aIsoLocal, hoySinHora, sinHora } from './fechas';

describe('aFechaLocal', () => {
  it('interpreta la fecha en hora local, no en UTC', () => {
    // `new Date('2026-01-01')` se lee como UTC y en México (UTC-6) cae en el 31
    // de diciembre. Es el fallo que esta función existe para evitar.
    const fecha = aFechaLocal('2026-01-01')!;
    expect(fecha.getFullYear()).toBe(2026);
    expect(fecha.getMonth()).toBe(0);
    expect(fecha.getDate()).toBe(1);
  });

  it('devuelve la fecha a medianoche', () => {
    const fecha = aFechaLocal('2026-08-17')!;
    expect([fecha.getHours(), fecha.getMinutes(), fecha.getSeconds()]).toEqual([0, 0, 0]);
  });

  it('acepta null, undefined y cadenas que no son fecha', () => {
    expect(aFechaLocal(null)).toBeNull();
    expect(aFechaLocal(undefined)).toBeNull();
    expect(aFechaLocal('')).toBeNull();
    expect(aFechaLocal('sin fecha')).toBeNull();
  });
});

describe('aIsoLocal', () => {
  it('serializa usando el día local', () => {
    expect(aIsoLocal(new Date(2026, 7, 17))).toBe('2026-08-17');
  });

  it('no adelanta el día por una hora avanzada', () => {
    // Con toISOString(), las 23:30 en UTC-6 se convertirían en el día siguiente.
    expect(aIsoLocal(new Date(2026, 7, 17, 23, 30))).toBe('2026-08-17');
  });

  it('rellena mes y día con ceros', () => {
    expect(aIsoLocal(new Date(2026, 0, 5))).toBe('2026-01-05');
  });
});

describe('hoySinHora / sinHora', () => {
  it('devuelve hoy sin componente horario', () => {
    const hoy = hoySinHora();
    const ahora = new Date();
    expect(aIsoLocal(hoy)).toBe(aIsoLocal(ahora));
    expect([hoy.getHours(), hoy.getMinutes(), hoy.getSeconds(), hoy.getMilliseconds()]).toEqual([
      0, 0, 0, 0,
    ]);
  });

  it('quita la hora conservando el día', () => {
    // Es lo que exige el p-datepicker de PrimeNG: con hora, deja el campo vacío.
    const limpia = sinHora(new Date(2026, 7, 17, 19, 27, 19));
    expect(aIsoLocal(limpia)).toBe('2026-08-17');
    expect(limpia.getHours()).toBe(0);
  });
});
