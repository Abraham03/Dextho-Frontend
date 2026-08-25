/**
 * Entorno de desarrollo.
 *
 * El backend Laravel corre en Docker sobre el puerto 8000 y su CORS ya permite
 * el origen http://localhost:4200 con `supports_credentials: true`, asi que no
 * hace falta proxy. La cookie de refresco es SameSite=Strict y funciona porque
 * ambos puertos son el mismo *site* (localhost).
 */
export const environment = {
  production: false,
  apiUrl: 'http://localhost:8000/api/v1',
};
