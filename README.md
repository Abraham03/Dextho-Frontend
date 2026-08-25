# Delegación Frontend

SPA del Sistema Delegación (Dextho). Fases 3 y 4 de `PLAN-MIGRACION.md`: las nueve
pantallas, más PWA instalable con consulta offline.

- **[PWA.md](PWA.md)** — cómo funciona el service worker, qué archivo hace qué,
  cómo cambiar el icono y cómo probar el modo offline.
- **`../Delegacion Backend/HALLAZGOS-BACKEND.md`** — lo que se le encontró a la API
  mientras se construía la SPA, con el plan de trabajo de esos arreglos. Vive en el
  repositorio del backend porque allí se aplican.

**Stack:** Angular 21 (zoneless, standalone, signals) · PrimeNG 21 (tema Aura) ·
Tailwind CSS v4 · Chart.js. Consume la API Laravel de `../Delegacion Backend`.

## Requisitos

- **Node ≥ 20.19 · 22.12 · 24** — Angular 21. (Angular 22 exigiría Node ≥ 22.22.3;
  por eso este proyecto se queda en la 21.)
- El backend corriendo. Desde `../Delegacion Backend`: `docker compose up -d`.
  Expone la API en `http://localhost:8000/api/v1` y su CORS ya permite
  `http://localhost:4200` con credenciales.

## Uso

```bash
npm install
npm start          # http://localhost:4200
npm run build      # dist/delegacion-frontend  (configuración production)
npm test           # Vitest
```

Credenciales de desarrollo: **`Delegado` / `pass2026`** (rol ADMIN).

## Estructura

```
src/app/
├── core/
│   ├── api/       ApiService + modelos/ (tipos de TODA la API, no solo de lo construido)
│   ├── auth/      AuthService (token en memoria) y guards
│   ├── config/    tema de PrimeNG y traducción al español
│   ├── http/      apiInterceptor (el único que hay)
│   └── ui/        NotificacionesService · ConexionService (modo consulta)
├── shared/
│   ├── tabla/     <app-tabla> genérica + ColumnaTabla<T>
│   ├── ciudadano/ selector Grupo → Ciudadano (CVA) que usan multas, cargos
│   │              y documentos
│   ├── formulario/errores 422, mensajes de validación y conversión de fechas
│   ├── imagen/    compresión en el navegador antes de subir
│   └── exportacion/Excel y PDF
├── layout/        shell (navbar + aviso de sin conexión + contenido)
└── features/      login · dashboard · estatus · ciudadanos · tareas · multas ·
                   cargos · documentos · usuarios
```

Raíz: `public/manifest.webmanifest` e iconos para la instalación, y
`ngsw-config.json` con la configuración del service worker.

## Decisiones que conviene conocer antes de tocar el código

**El access token vive solo en memoria, en un signal.** Nunca en `localStorage`
ni en `sessionStorage`. El refresh token va en una cookie `httpOnly` que
JavaScript no puede leer (`delegacion_refresh`, path `/api/v1/auth`,
`SameSite=Strict`). Es la decisión de seguridad central del plan (§4.1): guardar
el token en `localStorage` significa que cualquier XSS se lleva la sesión y la
reutiliza durante días.

Como consecuencia, al recargar la página el token se pierde y
`AuthService.restaurarSesion()` intenta un refresh silencioso al arrancar. **Si no
hay cookie, ese primer `POST /auth/refresh` responde 401 y aparece en la consola
del navegador. Es lo esperado**, no un error: la aplicación sigue sin sesión y los
guards mandan a `/login`.

**La renovación es single-flight.** Cuando varias peticiones reciben 401 a la vez,
todas se cuelgan del mismo refresh en curso. El backend rota la cookie y mete la
anterior en la denylist, así que lanzar refrescos en paralelo cerraría la sesión
del usuario sin motivo.

**`withCredentials` solo en `/auth/*`.** La cookie tiene `path=/api/v1/auth` y no
viajaría a ninguna otra ruta de todos modos.

**Asimetría real del backend:** `login` y `refresh` devuelven `usuario` plano;
`GET /auth/me` lo devuelve envuelto en `data`. No se pueden leer con el mismo
código. Está anotado en `core/api/modelos/auth.ts`.

**Cero CDNs.** Todo va empaquetado en el bundle. El sistema Java que se sustituye
carga Bootstrap, jQuery, DataTables, pdfmake y Chart.js desde jsDelivr, y por eso
queda inutilizable sin internet.

> Un `grep` sobre `dist/` **sí encuentra** una URL de `cdnjs.cloudflare.com` dentro
> del chunk de jsPDF. Es una cadena en `output('pdfobjectnewwindow')`, un método
> que esta aplicación nunca llama; jsPDF la usaría para inyectar PDFObject. No se
> emite ninguna petición. Verificado midiendo el tráfico real del navegador
> —incluidas ambas exportaciones— sin una sola petición a un host externo.
> **La comprobación válida es el tráfico, no el grep.**

**Responsivo en móvil, tablet y escritorio** (§3.3 del plan). Ninguna pantalla debe
provocar scroll horizontal en el `body`, y ninguna interacción puede depender de
`hover`.

**El 422 y el 409 NO los notifica el interceptor.** Los dos son específicos de la
pantalla: el 422 va a los controles del formulario y el 409 necesita explicar qué
hacer ("reasígnelos antes de eliminarlo") en lugar del escueto mensaje del
servidor. Una pantalla que provoque un 409 **debe manejarlo**; si no, el usuario no
verá nada.

**Las fechas se manejan solo con `shared/formulario/fechas.ts`.** Hay dos trampas
verificadas, ambas con pruebas:

1. `new Date('YYYY-MM-DD')` se interpreta como UTC y en `America/Mexico_City` la
   fecha **retrocede un día**, lo que falsearía fechas de nacimiento e ingreso.
2. El `p-datepicker` de PrimeNG 21, sin controles de hora, **deja el campo vacío**
   si recibe un `Date` con hora del día. El valor se guarda bien, pero el usuario
   no lo ve. Por eso `hoySinHora()` y nunca `new Date()`.

**Los formularios de los diálogos se rellenan en `(onShow)`**, no al pulsar el
botón que los abre: el contenido de un `p-dialog` no existe hasta que se muestra, y
escribir antes deja al `p-datepicker` sin repintar.

**La paginación de ciudadanos es del lado del servidor.** La tabla emite página,
orden y búsqueda; la pantalla llama a la API. La búsqueda lleva un rebote de 350 ms
y la primera carga la dispara la propia tabla —llamarla también en el constructor
produce dos peticiones idénticas—.

**En modo servidor, exportar NO puede llevarse `[filas]`:** son solo la página
visible, y un «ciudadanos.xlsx» con 25 de 392 registros se archiva sin que nadie
note que faltan 367. La tabla acepta `[proveedorExportacion]`, una función que
recorre todas las páginas con los filtros vigentes (`per_page=200`, el tope del
backend: el padrón entero son 2 peticiones). Toda pantalla en modo servidor debe
pasarla; en modo cliente no hace falta, ahí ya están todas las filas.

**Al cambiar un filtro hay que mover también el paginador** (`irAPrimeraPagina()`
de la tabla). Pedir la página 1 sin tocarlo deja al usuario viendo los primeros
registros bajo el número de la página en la que estaba, y el siguiente clic en una
cabecera vuelve a pedir esa página vieja.

## Notas del entorno

`vitest.config.ts` fija `pool: 'threads'`. El pool `forks` que Vitest usa por
defecto no llega a arrancar con el proyecto dentro de OneDrive y con un espacio en
la ruta: el worker no responde y la ejecución se cuelga.

**El backend en Docker responde en ~2-3 s por petición en esta PC**, y no es culpa
del frontend: el código está montado desde OneDrive y `opcache.validate_timestamps=1`
con `revalidate_freq=0` hace que PHP compruebe la fecha de cada archivo del
`vendor/` en cada petición, cruzando el puente Windows↔contenedor. Medido: nginx
sirve un estático en 19 ms, `/up` tarda 2.1 s y `require vendor/autoload.php` 4.1 s.
En Hostinger (disco local, LiteSpeed, opcache) no ocurre.

**No todos los listados admiten búsqueda por texto.** `?q=` existe solo en
ciudadanos. En tareas la pantalla pasa `[conBusqueda]="false"`: en modo servidor,
una caja de búsqueda que no consulta nada es peor que no tenerla. Y ordenar por
`prioridad` saldría alfabético (Alta, Baja, Media), así que esa columna no es
`ordenable`.

**Sin conexión, la aplicación entra en modo consulta.** El shell pinta una franja
ámbar, la tabla genérica deshabilita alta, edición y borrado, y los botones de
guardar de los siete diálogos quedan inertes. Es mejor que dejar rellenar un
formulario que va a fallar. La excepción es la primera acción de documentos —ver el
archivo—, que solo lee: la tabla lo declara con `[accionPrincipalDeLectura]="true"`.

**`ConexionService` mira dos cosas, y la segunda es la que manda.** Los eventos
`online`/`offline` del navegador son inmediatos pero **mienten**: `navigator.onLine`
vale `true` en cuanto hay una interfaz de red activa, aunque esa red no llegue a
ninguna parte. Apagar el internet del router dejando el wifi conectado **no lo
cambia**, y con eso la aplicación seguía dejando guardar. La prueba de verdad la da
el interceptor: un `status: 0` es una petición que ni salió, y eso marca el modo
consulta; cualquier respuesta posterior —incluido un 422— lo levanta.

**Y si una escritura falla por red, el aviso lo dice sin rodeos:** «Sin conexión: NO
se guardó nada». Aquí no hay cola offline; la duda «¿se guardó o no?» lleva a
capturar el mismo registro dos veces.

**Las imágenes se reducen en el navegador antes de subirse** (`shared/imagen/`):
2000 px de lado mayor y JPEG 75 %, los mismos números que usa el servidor. Solo
por encima de 512 KB, nunca los PDF, con fondo blanco antes de dibujar —o la
transparencia sale negra— y devolviendo el original si algo falla.

## Pendiente

Las 9 pantallas están construidas y la Fase 4 está completa en código: PWA
instalable, service worker, modo consulta y compresión en el navegador. `ng build`
emite `ngsw-worker.js` y `ngsw.json` junto al manifest y los iconos.

**Lo que queda es de despliegue y de navegador, no de código:**

1. **Probar la instalación y el offline sobre el build de producción.** En
   `ng serve` el service worker va desactivado a propósito (`enabled: !isDevMode()`):
   uno sirviendo la versión cacheada durante el desarrollo obliga a vaciar caché a
   cada cambio. Para probarlo: `npx ng build && npx http-server dist/delegacion-frontend/browser`,
   instalar desde el menú del navegador y desconectar la red.
2. **Bloque 6 del `.htaccess`** (§7.3 del plan): `ngsw-worker.js` y `ngsw.json` sin
   caché de navegador, o el service worker no se actualizará nunca.
3. Fase 5, el cutover.

> El icono es `public/icono.svg` más tres PNG generados de esa misma geometría. La
> delegación puede sustituirlos por su escudo: son cuatro archivos en `public/` y el
> manifest ya los declara.
