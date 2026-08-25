import { ParametrosListado } from './comunes';

export type Rol = 'ADMIN' | 'USER';

export const ROLES: readonly Rol[] = ['ADMIN', 'USER'] as const;

/**
 * `UsuarioResource`. `roles` es un arreglo plano de cadenas (`['ADMIN']`), no de
 * objetos: el backend hace `pluck('role_user')`. El hash de la contrasena esta
 * en `$hidden` y nunca sale de la API — a diferencia del sistema actual, que lo
 * enviaba al navegador en una columna oculta de la tabla.
 */
export interface Usuario {
  id: number;
  username: string;
  enabled: boolean;
  roles?: Rol[];
}

/** Cuerpo de `POST /usuarios`. */
export interface CrearUsuario {
  username: string;
  password: string;
  enabled?: boolean;
  roles: Rol[];
}

/** Cuerpo de `PUT /usuarios/{id}`. `password` vacio o ausente = no cambiarla. */
export type ActualizarUsuario = Partial<CrearUsuario>;

export type ParametrosUsuarios = ParametrosListado;
