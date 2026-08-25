/**
 * Entorno de produccion (Hostinger).
 *
 * Angular y Laravel comparten document root: el .htaccess enruta /api/* a
 * index.php y todo lo demas al index.html de Angular (PLAN-MIGRACION.md §7.3).
 * Por eso la URL es relativa: mismo origen, sin CORS y con la cookie de
 * refresco viajando de forma natural.
 */
export const environment = {
  production: true,
  apiUrl: '/api/v1',
};
