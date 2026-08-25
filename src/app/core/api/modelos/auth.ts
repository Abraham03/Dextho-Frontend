import { Usuario } from './usuario';

export interface Credenciales {
  username: string;
  password: string;
}

/**
 * Respuesta de `POST /auth/login` y `POST /auth/refresh`.
 *
 * Forma verificada contra el backend en marcha:
 *   {"access_token":"...","token_type":"bearer","expires_in":900,
 *    "data":{"id":1,"username":"Delegado","enabled":true,"roles":["ADMIN"]}}
 *
 * El usuario viene bajo `data`, la misma forma que devuelve `GET /auth/me`: los
 * tres endpoints se leen con el mismo codigo. Antes login y refresh lo mandaban
 * plano bajo `usuario` (§1.8 de HALLAZGOS-BACKEND.md, corregido el 18-ago-2026).
 *
 * El refresh token NUNCA aparece en el cuerpo: viaja en una cookie httpOnly
 * llamada `delegacion_refresh`, con path `/api/v1/auth` y SameSite=Strict.
 */
export interface RespuestaAutenticacion {
  access_token: string;
  token_type: 'bearer';
  /** Segundos de vida del access token. Con JWT_TTL=15 son 900. */
  expires_in: number;
  data: Usuario;
}
