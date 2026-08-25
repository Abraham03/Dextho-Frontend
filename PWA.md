# La PWA y el service worker

Cómo funciona la parte que hace que esta aplicación **se instale como programa** y
**siga consultándose sin internet**. Es la Fase 4 de `PLAN-MIGRACION.md` (§8).

Si solo vienes a cambiar el icono, salta a [Cambiar el icono](#cambiar-el-icono).

---

## 1. Qué es y qué resuelve aquí

Una PWA es la página web de siempre, más dos archivos que le dicen al navegador
dos cosas:

- **El manifest** («esto es una aplicación»): nombre, icono, color y que abra en
  ventana propia. Es lo que hace aparecer _«Instalar Delegación»_ en el menú de
  Edge o Chrome, y lo que deja un icono en el escritorio.
- **El service worker** («esto funciona sin red»): un pequeño programa que el
  navegador guarda aparte y que **se pone en medio de cada petición**. Puede
  responder desde el disco cuando la red no está.

El plan pedía «un icono en el escritorio» sin `.exe`. Frente a empaquetar un
ejecutable: se actualiza solo, no pide permisos de administrador y no hay antivirus
que bloquee un binario sin firmar.

> **Un service worker no es un servidor.** Vive dentro del navegador del delegado,
> se instala la primera vez que abre el sitio y sobrevive a cerrar la pestaña. Solo
> funciona sobre **HTTPS** (o `localhost`).

### Qué se puede hacer sin internet, y qué no

| Sin conexión                                                          |                                        |
| --------------------------------------------------------------------- | -------------------------------------- |
| Abrir la aplicación y navegar                                         | ✅ el código está cacheado             |
| Consultar padrón, multas, cargos, tareas, documentos, estatus, inicio | ✅ si se visitaron antes               |
| Ver el archivo de un documento                                        | ❌ los binarios no se cachean (ver §5) |
| Guardar, editar o borrar cualquier cosa                               | ❌ y la interfaz lo dice y lo impide   |
| Iniciar sesión                                                        | ❌ requiere red                        |

Esto último es deliberado: **modo consulta**. Sin red no hay renovación de token
posible y ninguna escritura va a llegar, así que en lugar de dejar rellenar un
formulario que va a fallar, la franja ámbar avisa y los botones que escriben se
deshabilitan —los de la tabla y los de guardar de cada diálogo—.

> **Cómo sabe la aplicación que no hay red.** No basta con `navigator.onLine`: vale
> `true` en cuanto hay una interfaz activa, así que apagar el internet del router
> con el wifi conectado **no lo cambia**. Quien lo detecta de verdad es el
> interceptor, con el `status: 0` de una petición que ni salió. Cualquier respuesta
> posterior devuelve la aplicación a modo normal, y la franja lleva un botón
> **Reintentar** por si la red volvió sin que el navegador lo anunciara.
>
> **No hay cola offline**: lo que no sale, no se guarda en ninguna parte. Por eso el
> aviso de una escritura fallida dice literalmente «NO se guardó nada».

---

## 2. Los archivos

Lo de arriba se edita a mano; los dos últimos los genera `ng build` en cada
compilación y no se tocan.

```
public/manifest.webmanifest    identidad de la app instalada (nombre, iconos, color)
scripts/generar-iconos.py      regenera los tres PNG del icono provisional
public/icono.svg               el icono, vectorial
public/icono-192.png           \
public/icono-512.png            > los mismos, en PNG, para el manifest
public/icono-512-maskable.png  /
ngsw-config.json               QUÉ se cachea y con qué estrategia
src/app/app.config.ts          registra el service worker en la aplicación
angular.json                   "serviceWorker": "ngsw-config.json" en producción
src/index.html                 <link rel="manifest">
                               ↓ generados por `ng build`, no se editan
dist/.../ngsw-worker.js        el service worker en sí (lo trae Angular)
dist/.../ngsw.json             la lista concreta de archivos y hashes de ESTE build
```

Y dos piezas de aplicación relacionadas:

```
src/app/core/ui/conexion.service.ts   estado online/offline → franja ámbar
src/app/core/auth/auth.service.ts     borra la caché de datos al cerrar sesión
src/app/shared/imagen/comprimir.ts    reduce imágenes antes de subirlas
```

### `ngsw-config.json` — el único que hay que entender

Tiene dos bloques:

**`assetGroups`** — los archivos de la aplicación (JS, CSS, iconos).

- `app` va en **`prefetch`**: se descarga entero en la primera visita. Por eso la
  aplicación abre sin red después.
- `assets` va en **`lazy`**: imágenes y fuentes se guardan cuando se usan.

**`dataGroups`** — las respuestas de la API.

```json
"strategy": "freshness",   ← intenta la red primero
"timeout": "5s",           ← si tarda más, sirve lo cacheado
"maxAge": "7d",            ← caduca en una semana
"maxSize": 200             ← guarda 200 respuestas como máximo
```

> **Por qué `freshness` y no `performance`.** El plan original decía `performance`,
> que sirve de la caché mientras el dato no caduque. Eso significaría que, tras
> guardar un ciudadano, el listado siguiente podría venir de la caché **sin** el
> registro nuevo: el clásico «parece que no se guardó». Con `freshness` hay datos
> frescos cuando hay red, y padrón consultable cuando no la hay.

---

## 3. Cómo funciona, paso a paso

**Primera visita (con red).** El navegador carga la página normal, y al final
registra el service worker. Este lee `ngsw.json`, descarga todo lo del grupo
`prefetch` y lo guarda en la Cache API del navegador. A partir de aquí ya está.

**Visitas siguientes.** El service worker responde el HTML, el JS y el CSS **desde
el disco**, sin tocar la red — de ahí que abra al instante. Mientras, comprueba en
segundo plano si hay una versión nueva.

**Una petición a la API.** Si la URL casa con un `dataGroup`, intenta la red; si
responde, guarda la copia y la entrega. Si falla o tarda más de 5 s, entrega la
última copia guardada. Si no casa con ningún patrón —`/auth/*`, `/usuarios`, el
binario de un documento— pasa de largo: red o nada.

**Una versión nueva.** Al desplegar cambian los hashes de `ngsw.json`. El service
worker descarga la versión nueva en segundo plano y la activa **en la siguiente
apertura de la aplicación**; no cambia el código bajo los pies de una pestaña
abierta. Es decir: el delegado ve la versión nueva al reabrir, no hay que ir a
instalar nada.

---

## 4. Cambiar el icono

El icono actual es un cuadrado azul `#0d6efd` —el color del tema— con una «D»
blanca. La delegación puede poner su escudo.

**Si tienes una imagen (PNG/JPG cuadrada, mínimo 512×512):**

1. Genera los tres tamaños con cualquier editor y guárdalos en `public/` con estos
   nombres exactos:
   - `icono-192.png` — 192×192
   - `icono-512.png` — 512×512
   - `icono-512-maskable.png` — 512×512, **con el dibujo dentro del 80 % central**
     y el fondo a sangre (Android y Windows recortan el borde; sin ese margen el
     escudo sale mordido).
2. Sustituye `public/icono.svg` si tienes el escudo en vectorial. Si no lo tienes,
   bórralo de la lista de `icons` en `public/manifest.webmanifest`: es la primera
   entrada.
3. `npx ng build` y listo. Nada más que tocar.

**Si prefieres regenerar el icono provisional** con otro color o otra letra, está
dibujado por código:

```bash
python scripts/generar-iconos.py    # reescribe los tres PNG en public/
```

Las constantes del principio de ese archivo son el color y las proporciones de la
letra; no necesita ninguna librería instalada.

**Un detalle:** el icono de la **pestaña** del navegador es `public/favicon.ico`,
que es otro archivo y no lo toca el manifest. Y el color de la barra de título de
la ventana instalada es `theme_color` en el manifest y `<meta name="theme-color">`
en `src/index.html`: cámbialos juntos.

> Después de cambiar el icono, el navegador puede seguir mostrando el viejo hasta
> que se desinstala y se reinstala la aplicación. No es un fallo del build.

---

## 5. Lo que NO se cachea, y por qué

| No se cachea                      | Motivo                                                                                 |
| --------------------------------- | -------------------------------------------------------------------------------------- |
| `/api/v1/auth/*`                  | Nunca se guarda una sesión en disco.                                                   |
| `/api/v1/usuarios`                | Pantalla de administración: no tiene sentido consultarla sin red.                      |
| `/api/v1/documentos/{id}/archivo` | **Son los binarios.** Un escaneo puede pesar hasta 256 MB y son documentos personales. |

> **No confundir con la deduplicación del servidor.** Subir dos veces el mismo
> archivo crea dos registros que **comparten un solo binario** en disco: el servidor
> lo reconoce por su SHA-256 y no lo vuelve a escribir. Ver una fila nueva sin
> carpeta nueva en `storage/app/documentos` es esa función trabajando, no un archivo
> perdido. Al borrar, el binario solo desaparece cuando ya no queda ningún registro
> apuntándolo.

Ese último se escapó en el primer intento y merece la explicación: el patrón
`"/api/v1/documentos"` compila a una expresión **sin anclar**, así que también
casaba con `/api/v1/documentos/39/archivo` — cada PDF abierto habría acabado en la
caché. La solución fue dejar solo los patrones con `?*`, que casan con el listado
(la aplicación siempre lo pide con `page` y `per_page`) y no con el archivo.

**Si añades un `dataGroup`, compruébalo así:**

```bash
npx ng build
python -c "
import json, re
d = json.load(open('dist/delegacion-frontend/browser/ngsw.json'))
p = [re.compile(x) for x in d['dataGroups'][0]['patterns']]
for u in ['/api/v1/ciudadanos?page=1', '/api/v1/documentos/39/archivo', '/api/v1/auth/login']:
    print('CACHEA' if any(r.search(u) for r in p) else 'pasa  ', u)
"
```

### Al cerrar sesión se borra la caché de datos

Para consultar sin red, el service worker escribe en disco 392 nombres con
domicilios y teléfonos. `AuthService.limpiarSesion()` borra las cachés
`ngsw:*:data:*` —no las del código, que se volverían a descargar sin motivo—. Es la
tercera pata de la decisión de seguridad del plan: token en memoria, refresh en
cookie `httpOnly`, y **datos personales fuera del disco al salir**.

---

## 6. Cómo probarlo

> ⚠️ **Apagar el wifi NO prueba el modo sin conexión en desarrollo.** El backend
> corre en Docker sobre `localhost:8000`, en la misma máquina: el tráfico va por
> loopback y no pasa por el wifi. Con el wifi apagado, la aplicación **sigue
> guardando de verdad** en la base de datos, y encima Docker y WSL dejan adaptadores
> de red virtuales activos, así que ni siquiera `navigator.onLine` se entera.
>
> Las dos formas que sí funcionan:
>
> - **DevTools → Network → Offline**, que intercepta todas las peticiones, incluidas
>   las de `localhost`.
> - **`docker compose stop`** en el backend: las peticiones mueren con `status: 0`,
>   que es exactamente lo que la aplicación usa para detectarlo.

**En `ng serve` el service worker está DESACTIVADO a propósito**
(`enabled: !isDevMode()` en `app.config.ts`). Uno sirviendo la versión cacheada
durante el desarrollo obliga a vaciar caché a cada cambio y hace perseguir bugs que
no existen. Para probarlo hay que servir el build de producción:

```bash
npx ng build
npx http-server dist/delegacion-frontend/browser -p 4321
# y abrir http://localhost:4321
```

Después, en el navegador:

1. **F12 → Application → Service Workers.** Debe aparecer `ngsw-worker.js` como
   _activated and running_.
2. **Application → Manifest.** Sin errores, con el icono a la vista.
3. **Instalar:** menú del navegador → _Instalar Delegación_. Debe abrir en ventana
   propia, sin barra de direcciones.
4. **Probar el offline de verdad:** entra, navega por ciudadanos y multas para que
   se cacheen, y luego **Network → Offline** (o desconecta el wifi). Recarga:
   la aplicación abre, los listados se ven, aparece la franja ámbar y los botones
   de alta y borrado están deshabilitados.
5. **Volver a online:** la franja desaparece sola y los botones vuelven.

Para empezar de cero: **Application → Storage → Clear site data**.

---

## 7. Al desplegar (pendiente, Fase 5)

Una cosa obligatoria en el `.htaccess` de Hostinger (§7.3 del plan, bloque 6):

```apache
# ngsw-worker.js y ngsw.json NUNCA en caché del navegador
<FilesMatch "^(ngsw-worker\.js|ngsw\.json)$">
  Header set Cache-Control "no-cache, no-store, must-revalidate"
</FilesMatch>
```

**Sin esto la aplicación se queda congelada en la versión que el navegador cacheó
el primer día**, porque el archivo que decide si hay versión nueva sería el propio
archivo viejo. Es el error clásico de despliegue de una PWA.

Y recordar que **la instalación exige HTTPS**. En `localhost` funciona sin
certificado; en el subdominio, no.

---

## 8. Problemas frecuentes

| Síntoma                               | Causa probable                                                                   |
| ------------------------------------- | -------------------------------------------------------------------------------- |
| No aparece «Instalar» en el menú      | No es HTTPS, o el manifest no carga (F12 → Application → Manifest)               |
| Los cambios no se ven al desplegar    | Falta el bloque 6 del `.htaccess`, o no se ha reabierto la aplicación            |
| Sin red no abre nada                  | Se probó con `ng serve`, donde el SW está desactivado, o nunca se visitó con red |
| El icono viejo sigue ahí              | Caché de iconos del sistema: desinstalar y reinstalar la app                     |
| Los listados se ven viejos con red    | Sería `performance` en `ngsw-config.json`; debe ser `freshness`                  |
| En desarrollo se sirve código antiguo | Un SW registrado por una prueba anterior: Application → Unregister               |
