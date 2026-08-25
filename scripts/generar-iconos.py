"""
Genera los PNG del manifest (192, 512 y 512 maskable) a partir de la misma
geometría del `public/icono.svg`.

    python scripts/generar-iconos.py

Sin dependencias: se pinta a mano en un búfer RGBA y se escribe el PNG con `zlib`,
que viene en la biblioteca estándar. Instalar Pillow solo para tres iconos que casi
nunca cambian sería peor.

Para poner el escudo de la delegación NO hace falta este script: basta con guardar
los tres PNG en `public/` con los mismos nombres (ver PWA.md §4). Esto sirve para
regenerar el icono provisional con otro color o otra letra.
"""

import struct
import zlib

# El azul del tema (src/app/core/config/tema.ts) y el mismo del icono.svg.
AZUL = (13, 110, 253, 255)
BLANCO = (255, 255, 255, 255)
TRANSPARENTE = (0, 0, 0, 0)

# Proporciones tomadas del viewBox de 512 del SVG, en 0..1.
RADIO_ESQUINA = 0.1875  # rx=96
PALO_IZQUIERDA = 0.293  # x=150
PALO_GROSOR = 0.117  # trazo de 60 px
LETRA_ARRIBA = 0.215  # y=110
LETRA_ABAJO = 0.785  # y=402


def dentro_del_cuadrado(x, y, lado, radio):
    """Cuadrado de esquinas redondeadas, como el `rx` del SVG."""
    cx = min(max(x, radio), lado - radio)
    cy = min(max(y, radio), lado - radio)
    return (x - cx) ** 2 + (y - cy) ** 2 <= radio**2


def dentro_de_la_letra(x, y, lado):
    """La «D»: un rectángulo vertical (el palo) más media corona (la panza)."""
    u, v = x / lado, y / lado

    if LETRA_ARRIBA <= v <= LETRA_ABAJO and PALO_IZQUIERDA <= u <= PALO_IZQUIERDA + PALO_GROSOR:
        return True

    centro_x = PALO_IZQUIERDA + PALO_GROSOR
    radio_exterior = (LETRA_ABAJO - LETRA_ARRIBA) / 2
    radio_interior = radio_exterior - PALO_GROSOR
    dx, dy = u - centro_x, v - 0.5
    distancia = (dx * dx + dy * dy) ** 0.5

    return u >= centro_x and radio_interior <= distancia <= radio_exterior


def png(lado, margen=0.0, fondo_a_sangre=False):
    """
    `margen` deja la zona segura de un icono *maskable*: Android y Windows recortan
    hasta un 20 % del borde, y sin margen la «D» se queda sin cabeza. En ese caso
    el fondo va a sangre, sin esquinas redondeadas, porque las recorta el sistema.
    """
    filas = bytearray()
    borde = int(lado * margen)
    lado_util = lado - 2 * borde
    radio = int(lado_util * RADIO_ESQUINA)

    for y in range(lado):
        filas.append(0)  # filtro PNG: ninguno
        for x in range(lado):
            lx, ly = x - borde, y - borde
            fuera = not (0 <= lx < lado_util and 0 <= ly < lado_util)

            if fondo_a_sangre:
                pixel = AZUL
            elif fuera or not dentro_del_cuadrado(lx, ly, lado_util, radio):
                pixel = TRANSPARENTE
            else:
                pixel = AZUL

            if not fuera and pixel is not TRANSPARENTE and dentro_de_la_letra(lx, ly, lado_util):
                pixel = BLANCO

            filas.extend(pixel)

    def trozo(tipo, datos):
        return (
            struct.pack(">I", len(datos))
            + tipo
            + datos
            + struct.pack(">I", zlib.crc32(tipo + datos) & 0xFFFFFFFF)
        )

    cabecera = struct.pack(">2I5B", lado, lado, 8, 6, 0, 0, 0)  # RGBA, 8 bits
    return (
        b"\x89PNG\r\n\x1a\n"
        + trozo(b"IHDR", cabecera)
        + trozo(b"IDAT", zlib.compress(bytes(filas), 9))
        + trozo(b"IEND", b"")
    )


ICONOS = [
    ("public/icono-192.png", 192, 0.0, False),
    ("public/icono-512.png", 512, 0.0, False),
    ("public/icono-512-maskable.png", 512, 0.10, True),
]

if __name__ == "__main__":
    for nombre, lado, margen, sangre in ICONOS:
        with open(nombre, "wb") as archivo:
            archivo.write(png(lado, margen, sangre))
        print(nombre, "escrito")
