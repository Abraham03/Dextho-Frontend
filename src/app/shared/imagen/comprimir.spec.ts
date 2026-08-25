import {
  LADO_MAXIMO,
  MINIMO_PARA_COMPRIMIR,
  calcularDestino,
  comprimirImagen,
  esImagenComprimible,
  nombreComoJpg,
} from './comprimir';

/**
 * El redimensionado en si necesita un `<canvas>` de verdad y jsdom no lo tiene,
 * asi que aqui se cubre lo que decide QUE se comprime y COMO, mas la garantia de
 * que un fallo nunca deja la subida sin archivo.
 */

function archivoDe(bytes: number, nombre: string, tipo: string): File {
  return new File([new Uint8Array(bytes)], nombre, { type: tipo });
}

describe('esImagenComprimible', () => {
  it('un escaneo grande de teléfono sí', () => {
    expect(esImagenComprimible(archivoDe(8 * 1024 * 1024, 'escaneo.jpg', 'image/jpeg'))).toBe(true);
  });

  it('una imagen pequeña no: el ahorro no compensa degradarla', () => {
    expect(esImagenComprimible(archivoDe(100 * 1024, 'credencial.jpg', 'image/jpeg'))).toBe(false);
  });

  it('un PDF nunca: de eso se encarga Ghostscript en el servidor', () => {
    expect(esImagenComprimible(archivoDe(20 * 1024 * 1024, 'acta.pdf', 'application/pdf'))).toBe(
      false,
    );
  });

  it('sin tipo declarado se cae en la extensión', () => {
    expect(esImagenComprimible(archivoDe(2 * 1024 * 1024, 'foto.PNG', ''))).toBe(true);
    expect(esImagenComprimible(archivoDe(2 * 1024 * 1024, 'hoja.docx', ''))).toBe(false);
  });

  it('el umbral es exactamente MINIMO_PARA_COMPRIMIR', () => {
    expect(esImagenComprimible(archivoDe(MINIMO_PARA_COMPRIMIR, 'x.jpg', 'image/jpeg'))).toBe(
      false,
    );
    expect(esImagenComprimible(archivoDe(MINIMO_PARA_COMPRIMIR + 1, 'x.jpg', 'image/jpeg'))).toBe(
      true,
    );
  });
});

describe('calcularDestino', () => {
  it('acota el lado mayor y conserva la proporción', () => {
    // 4032x3024 es lo que da la cámara de un teléfono común.
    expect(calcularDestino(4032, 3024)).toEqual({ ancho: LADO_MAXIMO, alto: 1500 });
  });

  it('funciona igual en vertical', () => {
    expect(calcularDestino(3024, 4032)).toEqual({ ancho: 1500, alto: LADO_MAXIMO });
  });

  it('no amplía lo que ya cabe', () => {
    expect(calcularDestino(800, 600)).toEqual({ ancho: 800, alto: 600 });
  });

  it('nunca devuelve un lado en cero', () => {
    expect(calcularDestino(5000, 1, 100).alto).toBe(1);
  });
});

describe('nombreComoJpg', () => {
  it('cambia la extensión porque el contenido ya es JPEG', () => {
    // El servidor valida el MIME real contra la extensión declarada: un .png que
    // por dentro es JPEG sería rechazado.
    expect(nombreComoJpg('credencial.png')).toBe('credencial.jpg');
    expect(nombreComoJpg('acta.de.nacimiento.webp')).toBe('acta.de.nacimiento.jpg');
    expect(nombreComoJpg('sin-extension')).toBe('sin-extension.jpg');
  });
});

describe('comprimirImagen', () => {
  it('devuelve el original cuando no aplica, sin marcarlo como comprimido', async () => {
    const pdf = archivoDe(20 * 1024 * 1024, 'acta.pdf', 'application/pdf');
    const resultado = await comprimirImagen(pdf);

    expect(resultado.archivo).toBe(pdf);
    expect(resultado.comprimida).toBe(false);
    expect(resultado.bytesFinales).toBe(pdf.size);
  });

  it('si el navegador no puede decodificar la imagen, la subida sigue con el original', async () => {
    // jsdom no implementa createImageBitmap: es exactamente el caso de fallo.
    const roto = archivoDe(2 * 1024 * 1024, 'roto.jpg', 'image/jpeg');
    const resultado = await comprimirImagen(roto);

    expect(resultado.archivo).toBe(roto);
    expect(resultado.comprimida).toBe(false);
  });
});
