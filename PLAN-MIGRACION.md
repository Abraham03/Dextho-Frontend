# Plan de migración — Sistema Delegación (Dextho)

**De:** Spring Boot 3.0.0 + Thymeleaf + jQuery, en una PC local con MySQL
**A:** Laravel 12 (API REST + JWT) + Angular 19 (SPA/PWA), en Hostinger

| | |
|---|---|
| **Fecha** | 14 de agosto de 2026 · *revisado 17 de agosto de 2026* |
| **Autor** | Abraham Chávez Pérez |
| **Alcance** | Guía para construir el sistema nuevo **en un repositorio aparte**. Este repositorio no se modifica. |
| **Estado del entorno** | Verificado contra el servidor. Sin incógnitas de infraestructura. |

---

## Estado de avance

> **Marcadores en este documento:** ✅ hecho · 🟨 parcial · ⬜ pendiente.
> El backend (Fases 1 y 2) ya está construido en `Delegacion Backend`. Este
> documento sirve ahora de guía para la **Fase 3 (Angular)** en su propio
> repositorio. El seguimiento operativo día a día vive en `ESTADO-PROYECTO.md`.

| Fase | Estado |
|---|---|
| 0 · Puente (icono sobre Java) | ⬜ Opcional, no iniciada |
| 1 · Preparación (BD, dump, spike BCrypt) | ✅ Completa |
| 2 · API Laravel | ✅ Completa |
| 3 · SPA Angular | ✅ **Las 9 pantallas construidas** y verificadas contra la API real |
| 4 · PWA | 🟨 **Construida** — falta probarla en el navegador y el `.htaccess` |
| 5 · Cutover | ⬜ Pendiente |

**Lo ya construido (backend):** API REST `/api/v1` con JWT, 9 modelos sobre el
esquema legado, migraciones idempotentes (`bit(1)`→`tinyint(1)`, `remember_token`,
`ciudadanos.activo`, índices), Policies ADMIN/USER, `DashboardService` en SQL,
`DocumentoService` con compresión en cola, Pint + Larastan 5 + 51 pruebas Pest en
verde. Contraseñas reseteadas a `$2y$` (spike §4.3 resuelto). El contrato de la
API para Angular está en el `README.md` del backend.

**Lo ya construido (frontend, 17-ago-2026):** proyecto Angular 21 con PrimeNG 21 y
Tailwind v4, cero dependencias por CDN. `core/` con los **tipos de toda la API**
(no solo de lo construido), `ApiService`, `AuthService` con el token en memoria,
**un único interceptor** (URL base, Bearer, renovación single-flight ante el 401 y
mapeo de errores) y los guards de sesión/ADMIN. Layout único con navbar, ruta
activa y **botón de cerrar sesión** —que el sistema Java no tiene—. `shared/` con
la **tabla genérica** (§10.3) y el volcado de errores 422 a los formularios.
Pantallas de **login**, **dashboard**, **estatus**, **ciudadanos**, **tareas**,
**multas** y **cargos** terminadas; las cuatro últimas con paginación, orden y
filtros resueltos por el servidor (§10.4) y exportación del listado completo, no
de la página visible. En `shared/ciudadano/` vive el **selector Grupo → Ciudadano en cascada**
que multas estrena y cargos reutilizará. Verificado conduciendo Chrome en 375, 768 y 1920 px: sin token en
`localStorage`/`sessionStorage`, cookie `httpOnly` invisible desde JavaScript, sin
scroll horizontal en ningún ancho, exportaciones a Excel y PDF descargando de
verdad, y `dist/` sin una sola referencia a un CDN.

> ⚠️ **El backend en Docker va muy lento en esta PC.** Medido: nginx sirve un
> estático en 19 ms, pero `/up` de Laravel tarda **2.1 s** y un
> `require vendor/autoload.php` **4.1 s**. La causa es el código montado desde
> **OneDrive** con `opcache.validate_timestamps=1` y `revalidate_freq=0`: PHP
> comprueba la fecha de cada archivo del `vendor/` en cada petición, cruzando el
> puente de sistema de archivos Windows↔contenedor. **No afecta a producción**
> (Hostinger usa disco local con LiteSpeed y opcache), pero hace que cada guardado
> tarde ~3 s durante el desarrollo. Se mitiga subiendo `opcache.revalidate_freq`,
> sacando el proyecto de OneDrive o poniendo `vendor/` en un volumen con nombre.

---

## Índice

1. [Objetivos y restricciones](#1-objetivos-y-restricciones)
2. [Stack](#2-stack)
3. [Arquitectura y patrones](#3-arquitectura-y-patrones)
4. [Autenticación con JWT](#4-autenticación-con-jwt)
5. [Documentos: compresión y almacenamiento](#5-documentos-compresión-y-almacenamiento)
6. [Base de datos](#6-base-de-datos)
7. [Despliegue en Hostinger](#7-despliegue-en-hostinger)
8. [El icono en el escritorio](#8-el-icono-en-el-escritorio)
9. [Fases y estimación](#9-fases-y-estimación)
10. [Requisitos heredados del sistema actual](#10-requisitos-heredados-del-sistema-actual)

> Las mejoras propuestas, los riesgos abiertos, los bugs del sistema Java y todo
> lo que se le ha encontrado a la API viven en
> **`../Delegacion Backend/HALLAZGOS-BACKEND.md`**, que además lleva el plan de
> trabajo de esos arreglos. Se movió allí porque allí es donde se hacen.
>
> Y el funcionamiento de la PWA —qué archivo hace qué, cómo cambiar el icono, cómo
> probar el modo offline— está en **[PWA.md](PWA.md)**.

---

## 1. Objetivos y restricciones

**Objetivos:** que el cliente abra el sistema desde un icono en su escritorio, llevarlo a Hostinger, y salir de Java.

| Restricción | Consecuencia |
|---|---|
| Plan **Hosting Web Empresarial compartido** (200 GB, 2 GB usados) | No ejecuta Java. Mantenerlo exigiría un VPS aparte (~7–10 USD/mes) para atender a 1–2 usuarios. |
| **Sin Node.js en el servidor** | Angular compila en la PC de desarrollo; se sube HTML/JS/CSS estático. |
| **Se conserva la BD existente** | `Dextho.sql` es la fuente de verdad. ~390 ciudadanos reales. |
| **Autenticación con JWT** | §4. |
| **Los documentos deben pesar menos** | §5. |
| Hay internet, pero puede fallar | PWA con **consulta offline**. Guardar exige conexión. |

**Resultado:** el sistema vive en un subdominio del plan que ya se paga (**0 USD adicionales**), se instala como app con icono propio, y sin internet permite seguir consultando el padrón.

---

## 2. Stack

| Capa | Tecnología |
|---|---|
| Backend | **Laravel 12+ / PHP 8.3**, API REST |
| Frontend | **Angular 21**, standalone components + signals, **zoneless** |
| UI | **PrimeNG 21** (tema Aura vía `@primeuix/themes` v2) + **Tailwind CSS v4** — reemplaza a DataTables + Buttons (tabla, filtros, export Excel/PDF), todo empaquetado local |
| Auth | **JWT** con `php-open-source-saver/jwt-auth` |
| BD | **MySQL 8 en Hostinger**, mismo esquema |
| Archivos | Disco de Hostinger + compresión en dos capas |
| Escritorio | **PWA instalable** |
| Dispositivos | **Responsivo**: móvil, tablet y escritorio (§3.3) |

**Versiones fijadas (17-ago-2026).** Se eligió Angular 21 + PrimeNG 21 por encima
de Angular 22, que es la última: Angular 22 exige Node `^22.22.3 || ^24.15.0` y la
PC de desarrollo tiene **Node 22.13.0**. Angular 21 pide `^20.19 || ^22.12 || >=24`
y corre sin tocar el entorno, está en soporte activo y cumple el «19+» original.

Dos restricciones de compatibilidad que no se pueden ignorar:

- **`@primeuix/themes` debe quedarse en v2** (2.0.3). La v3 —que es lo que instala
  `latest`— depende de `@primeuix/styled@^1`, mientras que PrimeNG 21 usa `^0.7.4`:
  instalar la última rompe el tema. La v3 es para PrimeNG 22.
- **PrimeNG 21 ya no depende de `@angular/animations`** (usa `@primeuix/motion`), así
  que **no** se llama `provideAnimationsAsync()`. Sí requiere `@angular/cdk@^21`.

**Descartado:** VPS con la app Java (costo recurrente sin beneficio); Laravel monolítico con Blade/Livewire (imposibilita el offline y cierra la puerta a Flutter); cola de sincronización para escrituras offline (~3 semanas extra para un escenario que en una oficina de un usuario a la vez casi no ocurre — la arquitectura elegida permite añadirlo después si hace falta).

---

## 3. Arquitectura y patrones

### 3.1 Laravel ✅ Construido

> Implementado tal cual se describe abajo. Notas de lo que cambió al ejecutar:
> se usa **Laravel 13** (lo que instala el scaffold hoy; cumple "12+"), y la
> autorización va con Policies reales por recurso. El borrado lógico de
> ciudadanos usa una columna nueva `ciudadanos.activo` para no sobrescribir
> `id_status`, que es información del padrón.

```
app/
├── Http/
│   ├── Controllers/Api/V1/    # Delgados: reciben, delegan, responden
│   ├── Requests/              # Validación
│   ├── Resources/             # Forma de salida JSON
│   └── Middleware/
├── Models/                    # Eloquent mapeado al esquema legado
├── Policies/                  # Autorización por rol
└── Services/                  # Solo donde hay lógica real:
                               #   DocumentoService, DashboardService, ConstanciaService
```

- **Sin patrón Repository.** Eloquent ya es la capa de acceso a datos.
- **Borrado lógico con scopes**, no `SoftDeletes`: el esquema usa banderas `activo`, no `deleted_at`.
  ```php
  public function scopeActivos(Builder $q): Builder { return $q->where('activo', true); }
  ```
- **Roles reales con Policies.** ADMIN administra usuarios y catálogos; USER opera ciudadanos, multas y documentos. (El sistema actual exige ADMIN para todo, dejando al rol USER sin poder hacer nada.)
- **CORS restringido** al propio dominio.
- **Rutas versionadas** bajo `/api/v1/`.
- **Calidad:** Pint, Larastan nivel 5, Pest para los flujos críticos.

### 3.2 Angular 🟨 En curso (Fase 3)

> **Construido (17-ago-2026):** proyecto Angular 21 creado, `core/` completo
> (tipos de toda la API, `ApiService`, `AuthService`, interceptor único, guards),
> layout con navbar y logout, y **login**, **dashboard**, **estatus**,
> **ciudadanos** y **tareas** funcionando contra el backend real. Faltan las 4
> pantallas restantes.

```
src/app/
├── core/          # AuthService, interceptor HTTP, guards, cliente y tipos de la API
├── shared/        # Tabla genérica, modales, pipes de moneda y fecha
├── layout/        # Shell con el navbar (una sola vez)
└── features/
    ├── dashboard/  ciudadanos/  multas/  cargos/
    └── documentos/ tareas/  usuarios/  estatus/
```

- Standalone components y signals; rutas lazy por feature.
- **Un solo `HttpInterceptor`** para token, errores y avisos.
- **Un solo layout con navbar** — el sistema actual lo tiene copiado literalmente
  en los 8 templates de Thymeleaf.
- Formularios tipados (`FormGroup<T>`).
- **Todos los assets empaquetados localmente** — el sistema actual depende de CDNs y por eso no funciona sin internet.

**Lo que aporta Angular 21 y cómo se aprovecha:**

| Novedad | Uso en este proyecto |
|---|---|
| **Zoneless por defecto** | `ng new` ya no instala Zone.js. La detección de cambios la guían los signals; todos los componentes van con `ChangeDetectionStrategy.OnPush`. Son ~25 KB menos de bundle y ningún barrido global de change detection por cada `setTimeout`. |
| **Vitest** como runner | Sustituye a Karma/Jasmine. En esta máquina el pool `forks` no arranca (proyecto dentro de OneDrive, con espacio en la ruta): se fija `pool: 'threads'` en `vitest.config.ts`. |
| **`provideAppInitializer`** | Ejecuta el refresh silencioso de arranque antes de que el router evalúe los guards. |
| **Bloques `@if` / `@for` / `@empty`** | Toda plantilla nueva los usa; nada de `*ngIf`/`*ngFor`. |
| **Signal Forms** (`@angular/forms/signals`) | **No se usa.** Sigue siendo experimental en la 21. Los formularios van con Reactive Forms tipados, que es lo que exige este mismo documento. Se reevalúa cuando se estabilice. |

### 3.3 Diseño responsivo — móvil, tablet y escritorio

Requisito transversal: toda pantalla debe funcionar en las tres familias de
tamaño. El sistema actual solo contempla escritorio. Se resuelve con los
*breakpoints* de Tailwind (`sm` 640 · `md` 768 · `lg` 1024 · `xl` 1280), con
enfoque **mobile-first**.

- **Nunca scroll horizontal en el body.** El contenido ancho —tablas, gráficas—
  desborda dentro de su propio contenedor con `overflow-x: auto`.
- **Objetivos táctiles de 44 px** en botones e iconos de acción. Los de la columna
  CRUD actual son inservibles con el dedo.
- Contenedor central `max-w-screen-2xl` para que en monitores grandes el contenido
  no se estire de borde a borde.
- **El navbar** colapsa a hamburguesa por debajo de `lg`; el botón de cerrar sesión
  se queda siempre visible en la barra, nunca escondido dentro del menú.
- **Las gráficas** llevan `maintainAspectRatio: false` y altura por breakpoint.
- **Nada de interacciones que dependan de `hover`**: el desglose por grupo del
  inicio, que hoy se abre al pasar el ratón, se abre al tocar.
- **Los diálogos** usan `[breakpoints]` de PrimeNG (`75vw` en tablet, `95vw` en móvil).

---

## 4. Autenticación con JWT

> **Backend ✅ / Angular ✅.** El servidor emite los dos tokens, rota el refresco y
> activa la denylist. El cliente (§4.1) está construido y verificado en navegador:
> token solo en memoria, cookie `httpOnly` inaccesible desde JavaScript, renovación
> silenciosa single-flight y logout que borra la cookie. Queda el **modo offline**
> (§4.2), que es Fase 4. El spike de §4.3 está resuelto.

### 4.1 Diseño

```
┌─────────────────────────────────────────────────────────────┐
│  Access token   · vida 15 min  · SOLO en memoria (signal)   │
│                 · NUNCA en localStorage ni sessionStorage   │
├─────────────────────────────────────────────────────────────┤
│  Refresh token  · vida 7 días                               │
│                 · cookie httpOnly; Secure; SameSite=Strict  │
│                 · JavaScript no puede leerla                │
└─────────────────────────────────────────────────────────────┘
```

Guardar el access token en `localStorage` es el error clásico: cualquier XSS se lleva la sesión y la reutiliza durante días. Con el token en memoria, un XSS solo alcanza la pestaña activa; con el refresh en cookie `httpOnly`, ni siquiera puede renovarla.

| Método | Ruta | Función |
|---|---|---|
| `POST` | `/api/v1/auth/login` | Devuelve access token + fija la cookie de refresh |
| `POST` | `/api/v1/auth/refresh` | Renueva el access token usando la cookie |
| `POST` | `/api/v1/auth/logout` | Invalida el token y borra la cookie |
| `GET` | `/api/v1/auth/me` | Usuario autenticado y sus roles |

- **Silent refresh** al arrancar y ante el primer `401`, encolando las peticiones en vuelo. ✅ *(`AuthService.refrescar()` es single-flight: varias peticiones que fallan a la vez se cuelgan del mismo refresco. Lanzar refrescos en paralelo cerraría la sesión, porque el servidor rota la cookie y mete la anterior en la denylist.)*
- **Aviso:** sin cookie, el refresco de arranque responde `401` y **aparece en la consola del navegador**. Es el comportamiento esperado, no un fallo. ✅
- **Denylist activada** (`JWT_BLACKLIST_ENABLED=true`) para que el logout invalide de verdad. ✅
- `JWT_SECRET` en `.env`, fuera de git. ✅
- **Claims mínimos:** `sub` y `roles`. Ningún dato personal — un JWT va firmado, no cifrado. ✅ *(además, un claim `tipo` impide usar el refresco como token de acceso)*
- **Rate limiting** en el login. ✅ *(`throttle:5,1`)*

> **Para Angular:** el endpoint `POST /auth/refresh` lee la cookie httpOnly, así
> que la llamada debe ir con **`withCredentials: true`** o el navegador no la
> envía. El access token llega en el cuerpo (`access_token`) y se guarda en un
> signal, nunca en `localStorage`/`sessionStorage`.

> ⚠️ El servidor corre PHP como **CGI/FastCGI**, que **descarta el header `Authorization`** antes de llegar a PHP. Sin la regla del `.htaccess` de §7.3, todo endpoint autenticado devuelve `401` en producción aunque funcione en local.

### 4.2 Modo offline

Sin red no hay refresh posible. La aplicación entra en **modo consulta**: si el service worker tiene datos cacheados, se muestran con un aviso visible de *"Sin conexión — solo lectura"* y los botones de guardar quedan deshabilitados.

No se simula una sesión válida ni se deja llenar un formulario que va a fallar.

### 4.3 Spike del día 1 — compatibilidad de contraseñas ✅ Resuelto

Las contraseñas de los 2 usuarios son BCrypt de Spring Security (prefijo `$2a$`).

**Resultado:** `password_verify` acepta el prefijo `$2a$`, pero **`Hash::check` no
sirve**: con la verificación de algoritmo activa comprueba el tipo con
`password_get_info()`, que no reconoce `$2a$` y **lanza una excepción** en vez de
devolver `false`. Por eso el login usa `password_verify` directamente
(`User::passwordCoincide`) y reescribe el hash a `$2y$` en el primer acceso.

Además se descubrió que **nadie conservaba la contraseña en texto plano**, así que
se aplicó el Plan B: reseteo de los 2 usuarios (ahora `pass2026`, hash `$2y$`).
Verificación:

```
docker compose exec app php artisan delegacion:verificar-password Delegado 'pass2026'  # → contraseña válida: SÍ
```

En la Fase 5, al migrar los datos reales a Hostinger, se repetirá este paso con
las credenciales que el delegado use en producción.

---

## 5. Documentos: compresión y almacenamiento

> **Capa 2 y 3 ✅ (backend) · Capa 1 ⬜ (Angular, Fase 4).** El servidor ya
> valida el MIME real, genera UUID, deduplica por SHA-256 y comprime en cola
> (Ghostscript `-dSAFER` para PDF, Intervention Image para imágenes). Falta la
> compresión en el navegador con `<canvas>` antes de subir, que es lado cliente.

Con 198 GB libres, el disco no es el problema: lo es el **tiempo de subida y descarga sobre un internet que puede fallar**. Por eso el mayor valor está del lado del cliente — lo que no se sube, no se cae.

### Capa 1 — Compresión en el navegador, antes de subir

Los documentos son escaneos. Antes de que salgan a la red, se redimensionan y recomprimen en un `<canvas>`:

- Máximo **2000 px** en el lado mayor.
- JPEG **calidad 0.75**.

Reducción típica **5–10×**: un escaneo de 8 MB sube como ~900 KB.

Para PDFs se lee el tamaño y, si supera el umbral, se avisa antes de intentar la subida con una sugerencia concreta (reescanear a menor resolución o en escala de grises).

### Capa 2 — Compresión en el servidor

Ambas vías están **confirmadas disponibles**: Ghostscript **9.27** en `/usr/bin/gs`, Imagick **3.8.1 / ImageMagick 7.1.2** con PDF habilitado en `policy.xml`, y `disable_functions` vacío (`exec()` operativo).

- **Imágenes:** Intervention Image.
- **PDFs:** Ghostscript, con reducciones de 3–5× en escaneos.

```bash
gs -dSAFER -sDEVICE=pdfwrite -dCompatibilityLevel=1.4 \
   -dPDFSETTINGS=/ebook -dNOPAUSE -dQUIET -dBATCH \
   -sOutputFile=salida.pdf entrada.pdf
```

> ⚠️ **`-dSAFER` siempre.** Ghostscript 9.27 es de 2019 y arrastra CVEs de escape de sandbox al procesar PDFs no confiables. Aquí el riesgo es bajo —los archivos los suben 2 empleados identificados, no el público— pero nunca procesar un PDF que no venga de un usuario autenticado.

**Ejecución en cola, no en la petición HTTP.** Sin demonios en shared hosting, la cola corre por cron (§7.5).

**Conservar el original** hasta verificar que el comprimido es legible. Un documento oficial ilegible es peor que uno grande.

### Capa 3 — Higiene de almacenamiento

| Medida | Qué resuelve |
|---|---|
| **Nombre generado (UUID)**, nunca el del cliente | Path traversal y colisiones silenciosas |
| **Whitelist de extensiones + validación de MIME real** | El sistema actual no valida el tipo |
| **Deduplicación por hash SHA-256** | El mismo documento subido dos veces ocupa una |
| **Rutas relativas** al disco de Laravel | Ver §6.4 |
| **Descarga con caché y soporte de `Range`** | Reanudar descargas interrumpidas |
| **Liberar los object URLs** tras usarlos | Fuga de memoria del visor actual |

---

## 6. Base de datos ✅ Construido

> Las 3 modificaciones de §6.2, el mapeo Eloquent de §6.3 y las trampas de
> importación de §6.4 están aplicados y verificados: 392 ciudadanos, 3 multas, 3
> cargos, 5 estatus, 2 documentos y 2 usuarios tras `migrate`. En la Fase 5 se
> repite la importación sobre la base `u525153682_Delegacion` de Hostinger.

### 6.1 Se conserva todo

Las 10 tablas, sus nombres, columnas, llaves foráneas y todos los datos.

```
ciudadanos ──┬── multas               (ciudadanos_id)
             ├── cargos               (ciudadanos_id)
             ├── usuarios_documentos  (ciudadanos_id)
             └──> estatus_ciudadanos  (id_status)

users ──── user_roles ──── roles

tareas        (sin relaciones)
asistencias   (sin relaciones; id_ciudadano es varchar sin FK)
```

### 6.2 Tres ajustes, todos preservan la información

**1. `bit(1)` → `tinyint(1)`**

```sql
ALTER TABLE multas MODIFY pagado  TINYINT(1) NOT NULL;
ALTER TABLE multas MODIFY activo  TINYINT(1) NULL;
ALTER TABLE tareas MODIFY activo  TINYINT(1) NOT NULL;
ALTER TABLE users  MODIFY enabled TINYINT(1) NOT NULL;
```

PDO devuelve `bit(1)` como byte binario, y en PHP `(bool)"\x00"` evalúa a **`true`**. Un cast `boolean` de Eloquent marcaría como **pagadas multas que no lo están**.

**2. Columna para Laravel Auth**

```sql
ALTER TABLE users ADD COLUMN remember_token VARCHAR(100) NULL;
```

**3. Normalizar `usuarios_documentos.ruta`** a rutas relativas al disco de Laravel. Hoy guarda rutas absolutas de dos máquinas distintas: `/home/abe-dev/Documents/DocDextho/...` en los registros históricos y `C:/Users/DELEGACION DEXTHO/...` en los nuevos.

### 6.3 Mapeo Eloquent — trampas del esquema legado

**Ninguna tabla tiene `created_at` ni `updated_at`.** La FK de estatus es `id_status`, la columna de roles es `roles.role_user` (no `name`), y `user_roles` es pivote con `id` propio.

```php
class Ciudadano extends Model
{
    protected $table = 'ciudadanos';
    public $timestamps = false;

    protected $casts = [
        'fecha_nacimiento' => 'date',
        'fecha_ingreso'    => 'date',
        'grupo'            => 'integer',
    ];

    public function estatus()    { return $this->belongsTo(EstatusCiudadano::class, 'id_status'); }
    public function multas()     { return $this->hasMany(Multa::class, 'ciudadanos_id'); }
    public function cargos()     { return $this->hasMany(Cargo::class, 'ciudadanos_id'); }
    public function documentos() { return $this->hasMany(Documento::class, 'ciudadanos_id'); }
}

class Multa extends Model
{
    protected $table = 'multas';
    public $timestamps = false;

    protected $casts = [
        'monto'         => 'decimal:2',   // decimal(38,2)
        'pagado'        => 'boolean',     // funciona SOLO tras el ALTER a tinyint(1)
        'activo'        => 'boolean',
        'fecha_emitida' => 'date',
        'fecha_limite'  => 'date',
        'fecha_pagada'  => 'date',
    ];

    public function scopeActivos(Builder $q): Builder { return $q->where('activo', true); }
}

class User extends Authenticatable implements JWTSubject
{
    protected $table = 'users';
    public $timestamps = false;
    protected $hidden = ['password', 'remember_token'];
    protected $casts  = ['enabled' => 'boolean'];

    public function roles()
    {
        return $this->belongsToMany(Role::class, 'user_roles', 'user_id', 'roles_id');
    }

    public function getJWTIdentifier()   { return $this->getKey(); }
    public function getJWTCustomClaims() { return ['roles' => $this->roles->pluck('role_user')]; }
}
```

### 6.4 Dos trampas al importar

**1. El dump apunta a otra base.** `Dextho.sql` línea 22 contiene `USE dextho_db;` mientras la aplicación usa `Dextho`. Hay que eliminar o corregir esa línea.

**2. Hostinger antepone el ID de cuenta.** Las bases existentes son `u525153682_TechSolutions`, `u525153682_Paqueteria`… La nueva será **`u525153682_Delegacion`**, no `Dextho`. Ese es el valor de `DB_DATABASE` en el `.env`.

---

## 7. Despliegue en Hostinger ⬜ Pendiente (Fase 5)

> El entorno está verificado (§7.1) y el `.htaccess`, la estructura de directorios
> y las tareas de cron están escritos. El despliegue en sí ocurre en el cutover.
> En desarrollo el backend corre en Docker, que **no** se sube al servidor
> (marcado `export-ignore` en `.gitattributes`).

### 7.1 Entorno verificado

| Componente | Valor |
|---|---|
| PHP | **8.3.31** — CGI/FastCGI sobre LiteSpeed, CloudLinux + CageFS |
| `memory_limit` | 512M |
| `upload_max_filesize` / `post_max_size` | 256M / 256M |
| `max_execution_time` / `max_input_time` | 300 / 240 s |
| `disable_functions` | vacío → `exec()` y `shell_exec()` operativos |
| Extensiones de Laravel | Todas presentes |
| Extra | `imagick` `gd` `zip` `intl` `bcmath` `exif` `redis` `opcache` `pcntl` |
| Ghostscript | **9.27** en `/usr/bin/gs` |
| Composer | **2.8.9** en `/opt/alt/php83/usr/bin/composer` |
| Crontab | Vacío — sin conflictos |
| Zona horaria de PHP | UTC → definir `APP_TIMEZONE=America/Mexico_City` en el `.env` |

### 7.2 Estructura

Laravel vive en un directorio `apps/` **hermano de `public_html`**, fuera del alcance web. Solo `public/` es accesible.

```
/home/u525153682/domains/techsolutions.management/
├── apps/                               # ← hermano de public_html
│   └── delegacion/
│       ├── app/  config/  routes/  vendor/
│       ├── storage/app/documentos/     # Archivos de los ciudadanos
│       ├── .env                        # Inalcanzable desde la web
│       └── public/                     # ← document root del subdominio
│           ├── index.php               # Laravel
│           └── index.html, *.js, *.css, ngsw-worker.js   (build de Angular)
└── public_html/                        # Sin cambios
```

En hPanel, el directorio del subdominio `delegacion.techsolutions.management` se define como:

```
/home/u525153682/domains/techsolutions.management/apps/delegacion/public
```

**Viabilidad confirmada:** los subdominios existentes usan rutas absolutas desde `/home/u525153682/`, así que el campo no está restringido a `public_html`.

> **Sobre el dominio elegido:** `techsolutions.management` aloja las demos y plantillas de la startup. Alojar ahí los datos personales de ~390 ciudadanos funciona, pero conviene evaluar si el sistema merece otro dominio (`djarcangel.pro`, `gbsrenovationsllc.services`, `vanball.com.mx`) o uno propio. No afecta a ninguna otra decisión.

### 7.3 `.htaccess` de `public/`

```apache
<IfModule mod_rewrite.c>
  RewriteEngine On

  # 1. Forzar HTTPS
  RewriteCond %{HTTPS} off
  RewriteRule ^ https://%{HTTP_HOST}%{REQUEST_URI} [L,R=301]

  # 2. Propagar el header Authorization  ← IMPRESCINDIBLE PARA JWT
  RewriteCond %{HTTP:Authorization} .
  RewriteRule .* - [E=HTTP_AUTHORIZATION:%{HTTP:Authorization}]

  # 3. Archivos y directorios reales: servir tal cual
  RewriteCond %{REQUEST_FILENAME} -f [OR]
  RewriteCond %{REQUEST_FILENAME} -d
  RewriteRule ^ - [L]

  # 4. /api/* → Laravel
  RewriteRule ^api/ index.php [L]

  # 5. Todo lo demás → router de Angular
  RewriteRule ^ index.html [L]
</IfModule>

<IfModule mod_deflate.c>
  AddOutputFilterByType DEFLATE text/html text/css text/javascript application/javascript application/json image/svg+xml
</IfModule>

<IfModule mod_headers.c>
  # Assets con hash en el nombre: un año
  <FilesMatch "\.(js|css|webp|png|jpg|jpeg|svg|woff2)$">
    Header set Cache-Control "public, max-age=31536000, immutable"
  </FilesMatch>

  # HTML: nunca
  <FilesMatch "\.html$">
    Header set Cache-Control "no-cache, must-revalidate"
  </FilesMatch>

  # 6. Service worker y manifiesto: NUNCA  ← IMPRESCINDIBLE PARA EL PWA
  <FilesMatch "^(ngsw-worker\.js|ngsw\.json|safety-worker\.js|manifest\.webmanifest)$">
    Header set Cache-Control "no-cache, no-store, must-revalidate"
  </FilesMatch>
</IfModule>
```

**Regla 2 — `Authorization`.** Sin ella, el `Bearer` token nunca llega a Laravel y todo endpoint autenticado devuelve `401` en producción. Es la causa número uno de "el login funciona en local pero no en el servidor".

**Bloque 6 — el service worker.** El `FilesMatch` de assets incluye `\.js$`, que también captura `ngsw-worker.js`. Un service worker marcado `immutable` por un año **no puede actualizarse jamás**: el navegador servirá para siempre la primera versión instalada, y la única salida sería borrar la caché a mano en la PC del delegado. La excepción va **después** del bloque general para que gane.

### 7.4 Puesta en producción

```bash
composer install --no-dev --optimize-autoloader
php artisan config:cache
php artisan route:cache
php artisan view:cache
php artisan storage:link
```

Con `APP_DEBUG=false` y `APP_ENV=production` en el `.env`.

Angular se compila con `ng build --configuration production` en la PC de desarrollo y el contenido de `dist/` se copia a `public/`. **Node.js nunca se instala en el servidor.**

**Verificación post-despliegue.** Con un fallback de SPA activo, el código de estado no prueba nada: una ruta inexistente devuelve `200` con el `index.html` de Angular. Hay que mirar el contenido:

```bash
curl -s  https://delegacion.techsolutions.management/../.env | head -c 100
curl -sI https://delegacion.techsolutions.management/../.env | grep -i content-type
```

Si es `text/html` con el `index.html` de Angular, no hay exposición. Si es `text/plain` con contenido del `.env`, sí. Repetir después de cada despliegue.

### 7.5 Tareas programadas

```cron
APP=/home/u525153682/domains/techsolutions.management/apps/delegacion

# Scheduler de Laravel
* * * * * cd $APP && php artisan schedule:run >> /dev/null 2>&1

# Cola (sin demonios en shared hosting; procesa la compresión de PDF)
* * * * * cd $APP && php artisan queue:work --stop-when-empty --max-time=50

# Respaldo nocturno de la BD, retención 7 días
0 3 * * * cd $APP && php artisan backup:run
```

> **Hoy no existe ningún respaldo.** Toda la información vive en una sola PC. Es probablemente el mayor riesgo operativo del sistema actual, más que cualquier bug de código.

### 7.6 Acceso a MySQL desde fuera

Hostinger ofrece MySQL remoto (`srv750.hstgr.io`, IP `31.97.208.112`) con lista blanca de IPs. **No activarlo — usar túnel SSH:**

```bash
ssh -p 65002 -L 3307:127.0.0.1:3306 u525153682@82.180.174.190
```

Con el túnel abierto, cualquier cliente local se conecta a `127.0.0.1:3307`:

```bash
mysql -h 127.0.0.1 -P 3307 -u u525153682_Delegacion -p u525153682_Delegacion < dextho.sql
```

No expone el 3306 a internet, no depende de IP fija (la conexión doméstica es dinámica y habría que reeditar la lista blanca cada vez), y no deja configuración permanente. Sirve igual para DBeaver o Workbench durante el desarrollo.

---

## 8. El icono en el escritorio ✅ Construido (Fase 4)

### 8.1 PWA instalable

**No hace falta ningún `.exe`.**

1. El delegado abre `delegacion.techsolutions.management` en Edge o Chrome.
2. Menú → **"Instalar Delegación"**.
3. Queda icono en escritorio y menú inicio.
4. Abre en ventana propia, sin barra de direcciones.

> **El icono se dibujó de nuevo.** El `Delegacion.ico` del sistema Java vive en el
> otro repositorio y no sirve para una PWA, que exige al menos 192 px. En su lugar
> hay un `public/icono.svg` vectorial —cuadrado azul `#0d6efd`, el mismo del tema,
> con una «D» hecha con paths y no con una fuente—. La delegación puede sustituirlo
> por su escudo cuando quiera: es un solo archivo.

Frente a empaquetar un ejecutable: se actualiza solo (no hay que visitar la delegación a instalar versiones), no requiere permisos de administrador, y no hay antivirus que bloquee un `.exe` sin firmar.

### 8.2 Service worker

- **`assetGroups: prefetch`** — la aplicación completa queda cacheada tras la
  primera visita. ✅ Escrito en `ngsw-config.json`.
- **`dataGroups` sobre los GET** de ciudadanos, multas, cargos, tareas,
  documentos, estatus y dashboard → consulta offline. ✅
- **Indicador visible de "sin conexión"** y acciones de escritura deshabilitadas
  (§4.2). ✅ Construido: `ConexionService` + franja ámbar en el shell, y la tabla
  genérica deshabilita alta, edición y borrado sin red.
- **`ngsw-worker.js` y `ngsw.json` sin caché de navegador** — bloque 6 del
  `.htaccess` (§7.3). ⬜ Al desplegar.

**Verificado sobre el build de producción:** `ng build` emite `ngsw-worker.js`
(84 KB) y un `ngsw.json` con 43 URLs en *prefetch*, 8 en *lazy* y 7 patrones de
datos; el manifest se sirve como `application/manifest+json` y el registro del
service worker aparece en el bundle principal.

> ⚠️ **Un patrón de más cacheaba los documentos enteros.** `"/api/v1/documentos"`
> como patrón de datos compila a una expresión **sin anclar**, así que también casaba
> con `/api/v1/documentos/39/archivo`: cada PDF o escaneo abierto —hasta 256 MB—
> habría acabado en la caché de datos del navegador, y con él documentos personales
> en disco. La corrección es quedarse solo con los patrones `?*` para las cinco
> colecciones paginadas, que la aplicación siempre pide con `page` y `per_page`. Hay
> una comprobación de los patrones contra doce URLs reales —incluidas
> `/documentos/{id}/archivo`, `/usuarios` y `/auth/*`, que **no** deben cachearse—.
> `/api/v1/usuarios` se queda fuera a propósito: es la pantalla de administración y
> no tiene sentido consultarla sin red.

> ⚠️ **`freshness`, no `performance`.** El plan original decía `performance`, que
> sirve de la caché mientras el dato no caduque. Aquí eso significaría que, tras
> guardar un ciudadano, el siguiente listado podría venir de la caché **sin** el
> registro nuevo: exactamente el fallo que este documento persigue en media docena
> de sitios («parece que no se guardó»). Con `freshness` se intenta la red primero
> y se cae a la caché al fallar o pasados 5 s, que es lo que hace falta: datos
> frescos con red, y el padrón consultable sin ella.

> 🔒 **La caché de consulta se borra al cerrar sesión.** Para poder consultar sin
> red, el service worker escribe en disco 392 nombres con domicilios y teléfonos.
> `AuthService.limpiarSesion()` elimina las cachés `ngsw:*:data:*` —no las del
> código, que se volverían a descargar sin motivo—. Es la tercera pata de la
> decisión de §4.1: token en memoria, refresh en cookie httpOnly, y **datos
> personales fuera del disco al salir**.

**Compresión de imágenes en el navegador (Capa 1 del §5). ✅** En
`shared/imagen/comprimir.ts`, con los mismos números que la Capa 2 del servidor:
2000 px de lado mayor y JPEG al 75 %. Detalles que importan:

- **Solo imágenes de más de 512 KB.** Recomprimir una credencial que ya era
  pequeña la degrada sin ahorrar nada.
- **Los PDF no se tocan**: eso es Ghostscript en el servidor. Para ellos la
  pantalla avisa del tamaño y sugiere reescanear en escala de grises.
- **Fondo blanco antes de dibujar.** Un PNG con transparencia pasado a JPEG deja
  los huecos **negros**, y una credencial recortada saldría manchada.
- **La extensión pasa a `.jpg`**, porque el contenido ya es JPEG y el servidor
  valida el MIME real contra la extensión declarada.
- **Si algo falla, se sube el original.** Una optimización nunca puede dejar al
  usuario sin poder subir su archivo.

### 8.3 Puente temporal (Fase 0)

La migración toma 6–8 semanas. Mientras tanto, el cliente tiene su icono en un día sobre el sistema Java actual:

- Un `iniciar-delegacion.bat` que verifique Java 17, lance el JAR y abra `http://localhost:8080/login`.
- Acceso directo en el escritorio con `Delegacion.ico`.

**Antes hay que revisar dos cosas:**

1. `servicesImpl/DocumentosService.java:16` tiene la ruta `C:/Users/DELEGACION DEXTHO/Documents/Aplicacion Dextho/app/Documentos/` hardcodeada. Si el usuario de Windows de esa PC no se llama exactamente así, subir y ver documentos falla — y falla en silencio.
2. El JAR de `target/` y el código fuente tienen **contraseñas de BD distintas**. Recompilar cambia las credenciales y la aplicación deja de arrancar. Verificar cuál acepta el MySQL local antes de tocar nada.

Es trabajo desechable: se retira en la Fase 5.

---

## 9. Fases y estimación

| Fase | Contenido | Tiempo | Estado |
|---|---|---|---|
| **0** | **Puente.** Icono en el escritorio sobre el sistema Java actual. | 1 día | ⬜ Opcional |
| **1** | **Preparación.** Subdominio, SSL, BD, importación del dump con los 3 ajustes. Único spike: **BCrypt** (§4.3). | 1–2 días | ✅ (BD + spike; subdominio/SSL en Fase 5) |
| **2** | **API Laravel.** 10 recursos, ~40 endpoints, JWT, Policies, validación, tests Pest. | 2 semanas | ✅ Completa |
| **3** | **SPA Angular.** Las 9 pantallas. | 2–3 semanas | ✅ Completa (9 de 9) |
| **4** | **PWA.** Service worker, consulta offline, compresión en cliente, instalación. | 1 semana | 🟨 Código completo; queda verificar en navegador |
| **5** | **Cutover.** Migración de datos y archivos, capacitación, respaldos, retiro de Java. | 3–4 días | ⬜ Pendiente |
| | **Total** | **~6–8 semanas** a tiempo parcial | |

**Costo de infraestructura: 0 USD adicionales.**

**Fase 2 — el dashboard cambia de lugar.** Hoy el navegador descarga *todos* los ciudadanos y calcula ahí los 5 indicadores y la gráfica. Pasa a un `GET /api/v1/dashboard` con los agregados resueltos por SQL.

**Fase 5 — migración de datos.**
1. Congelar capturas en el sistema Java.
2. `mysqldump` local → importar en Hostinger **por túnel SSH** (§7.6), corrigiendo el `USE dextho_db;`.
3. Subir por SFTP los archivos de `C:/Users/DELEGACION DEXTHO/Documents/Aplicacion Dextho/app/Documentos/` a `storage/app/documentos/` y actualizar `usuarios_documentos.ruta`.
4. **Verificar conteo de filas tabla por tabla**, viejo contra nuevo.
5. Abrir 3 documentos históricos desde el visor nuevo.
6. Confirmar que el cron de respaldo dejó su primer `.sql`.

### Criterio de aceptación

> El delegado hace doble clic en el icono del escritorio, entra con su usuario de siempre, registra un ciudadano nuevo y le adjunta un PDF escaneado. Luego desconecta el cable de red y puede seguir consultando la lista de ciudadanos.

Verificación adicional durante la Fase 3: mantener el sistema Java corriendo en paralelo y comprobar que **los 5 indicadores del dashboard coinciden numéricamente**. Es la mejor prueba de que la migración no perdió información.

> ⚠️ **Uno no va a coincidir, y es correcto que no coincida.** *Total de ciudadanos
> con multas* cuenta en el sistema Java **multas** impagadas —recorre `ciudadano.multas`
> y suma 1 por cada una ([`home.js:23-28`](../Delegacion/Delegacion/src/main/resources/static/js/home.js#L23-L28))—,
> mientras que el backend nuevo hace `COUNT(DISTINCT ciudadanos_id)`, que es lo que
> el título de la tarjeta dice. Un ciudadano con tres multas cuenta como 3 en el
> sistema viejo y como 1 en el nuevo. Los otros cuatro indicadores sí deben cuadrar.

---

## 10. Requisitos heredados del sistema actual

> **Referencia para Angular.** El mapeo de §10.1 **ya está implementado** en la
> API nueva: Angular consume estas rutas. §10.2 lista las nueve pantallas a
> construir. Los bugs del sistema Java que no deben repetirse —el `findAll()`
> cartesiano, el `NonUniqueResultException`, el NPE de `activo` nulo y el path
> traversal— están en `../Delegacion Backend/HALLAZGOS-BACKEND.md` §5, ya
> corregidos.

### 10.1 Mapeo de endpoints

| Actual (Spring) | Nuevo (Laravel) | Método |
|---|---|---|
| `/Dextho/ciudadano/todos` | `/api/v1/ciudadanos` | GET |
| `/Dextho/ciudadano/filtro/{estatus}` | `/api/v1/ciudadanos?estatus=` | GET |
| `/Dextho/ciudadano/activos` | `/api/v1/ciudadanos?activo=1` | GET |
| `/Dextho/ciudadano/ByGrupo/{grupo}` | `/api/v1/ciudadanos?grupo=` | GET |
| `/Dextho/ciudadano/guardar` · `/actualizar/{id}` | `/api/v1/ciudadanos` (store · update) | POST/PUT |
| `/Dextho/multas/…` | `/api/v1/multas` | GET/POST/PUT |
| `/Dextho/cargos/…` | `/api/v1/cargos` | GET/POST/PUT |
| `/Dextho/estatus/…` | `/api/v1/estatus` | GET/POST/PUT |
| `/Dextho/tareas/lista` · `/guardar` · `/actualizar/{id}` · `/eliminar/{id}` | `/api/v1/tareas` | GET/POST/PUT/DELETE |
| `/Dextho/usuarios/…` | `/api/v1/usuarios` | GET/POST/PUT/DELETE |
| `/Dextho/documentos/todos` · `/guardar` | `/api/v1/documentos` | GET/POST |
| `/Dextho/documentos/pdf?documentoId=` | `/api/v1/documentos/{id}/archivo` | GET |
| *(no existe)* | `/api/v1/dashboard` | GET |
| *(no existe)* | `/api/v1/auth/{login,refresh,logout,me}` | POST/GET |

**Cambios de criterio:**
- Los "eliminar" que hoy son **PUT** (borrado lógico disfrazado) pasan a **DELETE**; el borrado lógico se maneja del lado del servidor con los scopes de §3.1.
- `/Dextho/ciudadano/example`, endpoint de prueba olvidado en el código, **no se porta**.
- Los `@CrossOrigin(origins = "*")` se reemplazan por CORS restringido al propio dominio.

### 10.1.1 Contrato completo de la API ✅ Implementado — referencia para Angular

Todo bajo `/api/v1`. Salvo `auth/login` y `auth/refresh`, cada ruta exige
`Authorization: Bearer <access_token>`. Respuestas en formato Laravel estándar:
un recurso en `data`, y los listados con `data` + `meta` (`current_page`,
`last_page`, `per_page`, `total`).

**Autenticación**

| Método | Ruta | Cuerpo / notas |
|---|---|---|
| POST | `/auth/login` | `{username, password}` → `{access_token, token_type, expires_in, usuario}` + cookie de refresco. `throttle:5,1`. |
| POST | `/auth/refresh` | Sin cuerpo. Lee la cookie httpOnly → **requiere `withCredentials: true`**. Devuelve nuevo `access_token` y rota la cookie. |
| POST | `/auth/logout` | Invalida el token y borra la cookie. |
| GET | `/auth/me` | Usuario autenticado + roles. |

**Recursos** (todos `apiResource`: index/show/store/update/destroy)

| Recurso | Rutas | `destroy` | Notas |
|---|---|---|---|
| `ciudadanos` | `GET/POST /ciudadanos`, `GET/PUT/DELETE /ciudadanos/{id}` | lógico (`activo=false`) | filtros abajo |
| `multas` | `GET/POST /multas`, `GET/PUT/DELETE /multas/{id}` | lógico | `?ciudadano_id=&pagado=&activo=` |
| `cargos` | `GET/POST /cargos`, `GET/PUT/DELETE /cargos/{id}` | físico | `?ciudadano_id=` |
| `tareas` | `GET/POST /tareas`, `GET/PUT/DELETE /tareas/{id}` | lógico | `?estatus=&prioridad=` |
| `estatus` | `GET/POST /estatus`, `GET/PUT/DELETE /estatus/{id}` | físico (bloqueado si tiene ciudadanos → 409) | escritura solo ADMIN; catálogo sin paginar |
| `usuarios` | `GET/POST /usuarios`, `GET/PUT/DELETE /usuarios/{id}` | lógico (`enabled=false`) | **solo ADMIN**; `roles: []` en el cuerpo |
| `documentos` | `GET/POST /documentos`, `GET/DELETE /documentos/{id}` | físico (respeta dedup) | `store` es multipart; **sin `update`** |
| — | `GET /documentos/{id}/archivo` | — | sirve el binario (autorizado) |
| — | `GET /dashboard` | — | los 5 indicadores + desglose por grupo |

**Parámetros comunes de los listados**

- Paginación: `?page=`, `?per_page=` (tope **200**, por defecto 25).
- Orden: `?sort=columna` o `?sort=-columna` (descendente). Solo columnas de una lista blanca por recurso.
- `GET /ciudadanos` además: `?q=` (nombre + apellidos), `?grupo=`, `?estatus=` (nombre del estatus), `?id_status=`, `?activo=0|1`. Sin `activo`, devuelve solo los activos.

**Campos del ciudadano** (cuerpo de `store`/`update`): `nombre`, `apellido_p`
(requeridos); `apellido_m`, `fecha_nacimiento`, `fecha_ingreso`, `grupo`,
`vive_pueblo` (booleano ↔ 'Si'/'No'), `representante`, `id_status`, y los
opcionales **`curp`** (formato oficial de 18, se guarda en mayúsculas),
**`telefono`**, **`domicilio`**.

> Referencia detallada y ejemplos `curl` en el `README.md` del backend.

### 10.1.2 Validaciones ✅ Implementadas — espejo para los formularios de Angular

El backend valida con FormRequests. **Angular debe replicar estas reglas en los
`FormGroup<T>`** para dar retroalimentación inmediata, pero el servidor es la
autoridad: rechaza igual lo que el cliente deje pasar.

**Forma del error (422).** Toda validación fallida responde con este cuerpo, ya
en español. El interceptor de Angular lo mapea a los controles:

```json
{
  "message": "Nombre es obligatorio. (and 2 more errors)",
  "errors": {
    "nombre": ["Nombre es obligatorio."],
    "curp": ["La CURP no tiene un formato válido (18 caracteres)."],
    "monto": ["El monto de la multa debe ser mayor que cero."]
  }
}
```

Los mensajes viven en `lang/es/validation.php` (backend). En `update` (PUT) los
campos requeridos pasan a **opcionales**: se valida solo lo que se envía.

**Ciudadano** (`POST/PUT /ciudadanos`)

| Campo | Reglas |
|---|---|
| `nombre` | requerido, texto, ≤255 |
| `apellido_p` | requerido, texto, ≤255 |
| `apellido_m` | opcional, texto, ≤255 |
| `fecha_nacimiento` | opcional, fecha, anterior a hoy |
| `fecha_ingreso` | opcional, fecha, ≤hoy, no anterior al nacimiento |
| `grupo` | requerido, entero, entre 1 y 99 |
| `vive_pueblo` | requerido, booleano (se guarda como 'Si'/'No') |
| `representante` | requerido, texto, ≤255 |
| `id_status` | requerido, debe existir en `estatus` |
| `curp` | opcional; exactamente 18, formato oficial, **única** |
| `telefono` | opcional, ≤20, solo dígitos y `+ - ( )` espacios |
| `domicilio` | opcional, texto, ≤255 |

**Multa** (`POST/PUT /multas`)

| Campo | Reglas |
|---|---|
| `descripcion` | requerido, texto, ≤255 |
| `monto` | requerido, número, **>0**, ≤9 999 999.99, máx 2 decimales |
| `fecha_emitida` | requerido, fecha |
| `fecha_limite` | requerido, fecha, ≥ `fecha_emitida` |
| `fecha_pagada` | opcional, fecha, ≥ `fecha_emitida` (el servidor la fija sola al marcar pagada) |
| `pagado` / `activo` | opcionales, booleanos |
| `ciudadanos_id` | requerido, debe existir |

**Cargo** (`POST/PUT /cargos`): `nombre`, `descripcion` (req, ≤255), `fecha`
(req, fecha), `ciudadanos_id` (req, existe).

**Tarea** (`POST/PUT /tareas`): `nombre`, `descripcion` (req, ≤255); `estatus` ∈
`{Pendiente, En proceso, Completada}`; `prioridad` ∈ `{Baja, Media, Alta}`;
`fecha_creado` y `activo` los pone el servidor si faltan.

**Estatus** (`POST/PUT /estatus`, solo ADMIN): `nombre` (req, ≤255, **único**),
`descripcion` (req, ≤255), `fecha_emitida` (req, fecha).

**Usuario** (`POST/PUT /usuarios`, solo ADMIN): `username` (req, ≤255, **único**);
`password` (req al crear, 8–72; en update vacío = no cambiar); `enabled`
(booleano); `roles` (arreglo con ≥1, cada uno ∈ `{ADMIN, USER}`).

**Documento** (`POST /documentos`, multipart): `file` (req, ≤256 MB, extensión en
lista blanca **y MIME real verificado con finfo**); `tipo_documento` ∈
`{Acta, Contrato, Constancia, Identificacion, Otro}`; `descripcion`,
`nombre_delegado` (req, ≤255); `fecha_emitida` (req, fecha); `ciudadanos_id`
(req, existe).

**Login** (`POST /auth/login`): `username` (req, ≤255), `password` (req).

> Reglas que Angular puede reflejar sin llamar al servidor: requerido, longitud,
> rango, enums, formato de CURP/teléfono. Las de **unicidad** (`curp`, `username`,
> `nombre` de estatus) y **existencia** (`id_status`, `ciudadanos_id`) solo las
> confirma el backend: el formulario las trata como error devuelto en el 422.

### 10.2 Las 9 pantallas ✅ Construidas (Fase 3)

| # | Pantalla | Estado | Notas |
|---|---|---|---|
| 1 | **Login** | ✅ | `FormGroup<T>` tipado. Errores en la propia pantalla, en rojo (el sistema actual los pintaba con `alert-success`, en verde). Maneja 401, 403, 422 y 429. |
| 2 | **Dashboard** | ✅ | 6 tarjetas (los 5 títulos actuales + total de ciudadanos), gráfica de líneas con Chart.js local y desglose por grupo que se abre al **tocar**, no al pasar el ratón. |
| 3 | **Estatus** | ✅ | Catálogo de 3 campos, sin paginar, solo ADMIN. Aquí se forjó la **tabla genérica de `shared/`** que usan las seis restantes. Maneja el 409 al borrar un estatus con ciudadanos asignados. |
| 4 | **Ciudadanos** | ✅ | El núcleo. Paginación, orden, búsqueda y filtros **resueltos por el servidor** (§10.4); formulario de 13 campos; baja lógica **reversible**; exportación del padrón completo, no de la página visible. Con pruebas (`ciudadanos.spec.ts`). |
| 5 | **Tareas** | ✅ | Sin relaciones. Listado por servidor con filtros de estatus, prioridad y situación; archivado **reversible**; exportación completa. **Sin buscador: la API no acepta `?q=` en tareas** (ver abajo). Con pruebas. |
| 6 | **Multas** | ✅ | Selector **Grupo → Ciudadano en cascada**, ya en `shared/ciudadano/` para que cargos lo reutilice. Columna de estado calculada (Pagada · Vencida · Pendiente), cancelación **reversible** y exportación completa. Con pruebas. |
| 7 | **Cargos** | ✅ | Reutiliza el selector en cascada de multas. **El borrado es FÍSICO** —`cargos` no tiene bandera en el esquema— y la confirmación lo dice: «se elimina definitivamente». Con pruebas. |
| 8 | **Documentos** | ✅ | Subida multipart con validación previa de extensión y peso; visor por blob con el object URL **liberado** al cerrar; **sin botón de editar** (la API no tiene `update`); borrado físico. Con pruebas. |
| 9 | **Usuarios** | ✅ | Solo ADMIN (`adminGuard` en la ruta). Contraseña obligatoria al crear y **vacía al editar = no cambiarla** (verificado: tras un PUT sin `password`, la anterior sigue sirviendo). **Sin columna de contraseña**: la API ni siquiera expone el hash. Dos candados contra el autobloqueo. Con pruebas. |

**Exportación.** La cadena pdfmake + JSZip + DataTables Buttons por CDN desaparece.
En su lugar, dentro de la tabla genérica:

- **Excel:** `write-excel-file`. Se descartó `xlsx` de SheetJS porque su última
  versión en npm (0.18.5) arrastra vulnerabilidades sin parchear: el proyecto
  abandonó el registro. `write-excel-file` solo escribe, que es lo único que hace
  falta, y está pensada para el navegador.
- **PDF:** `jspdf` + `jspdf-autotable`.
- Ambas se cargan con `import()` **dinámico**: van en el bundle (nada de CDN),
  pero solo se descargan cuando alguien pulsa exportar, así que no pesan en el
  arranque.
- **En modo servidor la tabla NO puede exportar `[filas]`:** son la página visible.
  Se le pasa `[proveedorExportacion]`, una función de la pantalla que recorre todas
  las páginas con los filtros vigentes. Medido contra la API: `per_page=200` (el
  tope del backend) baja los 392 activos en **2 peticiones**, y con el filtro de
  grupo 3 en una sola. Sin esto el Excel del padrón trae 25 de 392 filas, con el
  título del listado completo y sin ningún aviso: se archiva como si fuera el
  padrón.

> **Al verificar «sin CDNs», medir el tráfico, no hacer grep.** Un `grep` sobre
> `dist/` encuentra una URL de `cdnjs.cloudflare.com` dentro de jsPDF: es una
> cadena en `output('pdfobjectnewwindow')`, un método que esta aplicación no
> llama nunca. No se emite ninguna petición. Comprobado midiendo el tráfico real
> del navegador, exportaciones incluidas: **cero peticiones a hosts externos**.

PDF.js, que hoy se carga en `documentos.html` pero **no se usa** (el visor real usa `<embed>` nativo), desaparece.

**El visor de documentos, en concreto.** `url_archivo` es una URL absoluta pero
exige el header `Authorization`: **sin token responde 401**, comprobado, así que no
sirve como `src` de un `<embed>` ni de un `<img>`. Hay que traer el binario con
`responseType: 'blob'`, envolverlo en un object URL y **revocarlo al cerrar** —esa
es la fuga de memoria del visor actual—. Tres detalles más que costaron:

- Se arma la ruta a mano (`/documentos/{id}/archivo`) en vez de usar `url_archivo`:
  esa URL la genera el backend con su `APP_URL`, que en un despliegue mal
  configurado apunta a otro host.
- **Los documentos importados llegan con `mime_type` en `null`**, así que el tipo
  de vista se deduce primero de la extensión del nombre. Si no, todo lo heredado
  caería en «no previsualizable».
- En una petición `blob`, **el cuerpo del error también llega como Blob**: el
  `message` del 404 no se puede leer como JSON y el aviso del interceptor sale
  genérico. Por eso el diálogo explica por su cuenta que el archivo no está en el
  servidor, que es lo que ocurre con los documentos anteriores a la migración.

### 10.3 La tabla genérica de `shared/` ✅

Un solo componente `<app-tabla>` cubre el patrón que repiten las siete pantallas
CRUD: barra con botón de alta, buscador, exportación, tabla y acciones por fila.

- **Dos modos.** *Cliente* (catálogos pequeños: pagina y filtra en el navegador) y
  *servidor* (emite página, orden y búsqueda para que la pantalla llame a la API).
  Ciudadanos usa el segundo.
- **Columnas declaradas en TypeScript** (`ColumnaTabla<T>`), con tipo de formato,
  columna ordenable, alineación y **prioridad responsiva** (`siempre` / `md` / `lg`),
  que decide qué columnas se ocultan al estrechar la pantalla.
- **`ordenable` solo en las columnas de la lista blanca del backend.** Una columna
  fuera de ella no da error: el servidor la ignora en silencio y ordena por su
  criterio, lo que se ve como un fallo sin serlo.
- **El mismo formateo en pantalla y en las exportaciones**, para que el Excel diga
  exactamente lo que dice la tabla.
- **Fechas sin `new Date(cadena)`.** El constructor interpreta `'YYYY-MM-DD'` como
  UTC y, al mostrarlo en `America/Mexico_City`, **todas las fechas retroceden un
  día**. Afectaría a fechas de nacimiento e ingreso del padrón. Hay pruebas que lo
  cubren.
- **Botones de acción de 44 px** en pantallas táctiles o estrechas.

Y dos piezas de apoyo en `shared/formulario/`: `aplicarErroresApi` vuelca un 422
sobre los controles (y **devuelve los mensajes de campos que el formulario no
tiene**, en vez de tragárselos) y `mensajeDeControl` unifica los textos de error
**concordando el género** — si no, sale «La descripción es obligatorio».

### 10.4 Paginación del lado del servidor ✅

Ya está en producción en las pantallas de ciudadanos y tareas. Consultas reales capturadas del navegador:

```
?page=1&per_page=25&activo=1                            carga inicial
?page=2&per_page=25&activo=1                            cambio de página
?page=1&per_page=25&sort=apellido_p&activo=1            orden por columna
?page=1&per_page=25&sort=apellido_p&grupo=3&activo=1    filtro (el total pasa de 392 a 45)
?page=1&...&q=Hernandez&grupo=3&activo=1                búsqueda
```

Detalles que hicieron falta para que funcione bien:

- **Rebote de 350 ms en la búsqueda.** Sin él, teclear «Hernandez» lanza nueve
  consultas y las respuestas pueden llegar desordenadas, dejando en pantalla el
  resultado de «Hernande». Verificado: **una sola consulta** tras teclear 9 letras.
- **La primera carga la dispara la tabla**, no el componente. Llamarla en el
  constructor además del evento de carga diferida produce dos peticiones idénticas.
- **Ordenar por una columna que no existe en la base.** La tabla muestra
  `nombre_completo`, que es un accessor de PHP; se ordena por `apellido_p` con
  `campoOrden`. Una columna fuera de la lista blanca no da error: el servidor la
  ignora en silencio, que es peor.
- **Al filtrar se vuelve a la página 1**, y hay que mover *también* el paginador
  (`irAPrimeraPagina()`), no solo el parámetro `page`. Si el paginador se queda en
  la 3, el usuario ve los primeros registros bajo el número de la tercera página y
  el siguiente clic en una cabecera vuelve a pedir la 3. Quedarse en la 7 tras
  filtrar, además, deja la tabla vacía sin motivo aparente.
- **Tras un alta se limpian filtros y búsqueda.** Si no, un ciudadano nuevo del
  grupo 1 creado mientras el filtro muestra el grupo 3 desaparece justo después de
  guardarlo, y el delegado concluye que no se guardó.

**No todos los listados traen lo mismo.** En tareas no hay `?q=` y ordenar por
`prioridad` sale alfabético, así que esa pantalla va sin buscador y sin esa
columna ordenable. Los dos huecos, con su propuesta de arreglo, están en
`../Delegacion Backend/HALLAZGOS-BACKEND.md` §1.2 y §1.3.

**Sobre el filtro de situación:** solo hay «Activos» y «Dados de baja». La API no
sabe devolver ambos: `?activo=` acepta 0 o 1, y **omitirlo no significa "todos"
sino "solo los activos"**. Una opción «Todos» mostraría únicamente los activos bajo
una etiqueta que promete lo contrario.

**Elegir un ciudadano entre 392 se hace en dos pasos.** Multas y cargos apuntan a
una persona, y un desplegable con el padrón entero es inmanejable con el dedo. El
`<app-selector-ciudadano>` de `shared/` pide primero el grupo —que el delegado sabe
de memoria— y con eso baja los ~45 nombres de ese grupo, ya filtrables escribiendo.
Es un `ControlValueAccessor`: por fuera es un control más del formulario y entrega
el **id**. Dos detalles que costaron:

- **Al editar solo se conoce el id**, así que el selector pide `GET /ciudadanos/{id}`
  para saber en qué grupo pintarlo. En cambio, cuando es el usuario quien elige el
  nombre, el formulario le devuelve el mismo valor que acaba de emitir: si no se
  corta ahí, cada selección dispara dos peticiones para averiguar lo que ya sabía.
- **Un ciudadano dado de baja sigue teniendo multas.** La lista ofrece activos,
  pero si el que ya estaba guardado es una baja se añade igualmente, marcado
  «(dado de baja)». Si no, al abrir la edición el campo aparece vacío y parece que
  la multa no tiene dueño.

**El administrador no puede cerrarse la puerta a sí mismo.** El servidor impide
borrarse a uno mismo (`UserPolicy::delete`, verificado: responde 403), pero **no**
impide quitarse el rol ADMIN ni deshabilitarse por la vía de `update`. Cualquiera
de las dos deja la delegación sin quien administre y solo se arregla entrando a la
base de datos a mano. Con dos usuarios en total, es un escenario real: la pantalla
bloquea las tres cosas y explica por qué.

**Dos borrados de este sistema son irreversibles**, y los dos deben decirlo antes
de ejecutarse: el de **estatus** (que además el servidor bloquea con un 409 si
tiene ciudadanos asignados) y el de **cargos** (`cargos` no tiene bandera `activo`
en el esquema heredado; un cargo es un hecho puntual, no un estado). Los demás
—ciudadanos, tareas, multas— son lógicos: la confirmación explica que se conserva
el historial y la propia pantalla ofrece deshacerlo.

**La baja es reversible desde la interfaz.** Viendo la lista de bajas, la acción de
la fila se convierte en **Reactivar** (icono y color propios, sin confirmación:
no destruye nada y se deshace dando de baja otra vez). Sin esto, una baja por error
no tendría vuelta atrás sin tocar la base de datos.

### 10.5 Fechas: dos trampas verificadas ⚠️

Ambas están resueltas en `shared/formulario/fechas.ts`, con pruebas. **Toda pantalla
nueva debe usar esas funciones en lugar de manipular fechas a mano.**

**1. `new Date('YYYY-MM-DD')` retrocede un día.** El constructor interpreta la
cadena como UTC; al mostrarla en `America/Mexico_City` (UTC-6) cae en el día
anterior. Afectaría a las fechas de nacimiento e ingreso del padrón.

**2. El `p-datepicker` deja el campo VACÍO si la fecha lleva hora.** Configurado
sin controles de hora, PrimeNG 21 no pinta un `Date` con hora del día. Medido en el
navegador:

```
setValue(new Date())             → el input queda ""
setValue(new Date(2026, 7, 17))  → el input muestra "17/08/2026"
```

El control guardaba la fecha correcta, así que **no se perdían datos**, pero el
usuario veía un campo vacío y guardaba una fecha que nunca leyó. Por eso
`hoySinHora()` en lugar de `new Date()`.

**Además, los formularios se rellenan en `(onShow)` del diálogo**, no al pulsar el
botón: el contenido de un `p-dialog` no existe hasta que se abre, y escribir antes
deja al `p-datepicker` sin repintar.

**3. Las reglas de fecha que cruzan dos campos van en el `FormGroup`.** El backend
exige `fecha_nacimiento` **anterior a hoy** (no «hasta hoy») y `fecha_ingreso` no
anterior al nacimiento. En ciudadanos se reflejan con `[maxDate]`, con un
`[minDate]` que sale de la fecha de nacimiento elegida y con un validador de grupo,
para que el usuario lo vea antes de guardar en lugar de recibir un 422.

---

## Y lo que no está aquí

- **`../Delegacion Backend/HALLAZGOS-BACKEND.md`** — los huecos de la API que
  aparecieron al construir la SPA, las mejoras pendientes de decidir, los riesgos
  abiertos, la higiene del repositorio Java y **el plan de trabajo** de esos
  arreglos, en dos tandas. Vive en el repositorio del backend porque allí se
  aplican.
- **[PWA.md](PWA.md)** — cómo funciona el service worker de esta aplicación, qué
  archivo hace qué, cómo cambiar el icono y cómo probar la instalación y el modo
  offline.

Este documento se queda con el plan.
