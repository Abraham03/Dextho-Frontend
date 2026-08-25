/**
 * Ajustes de la delegacion (§2.1).
 *
 * La sede, quien firma y el texto de cada constancia. Se guardan en la base
 * —tabla `ajustes_delegacion`— y solo ADMIN puede modificarlos: de aqui sale la
 * redaccion de un documento oficial que la delegacion entrega firmado.
 */
export interface AjustesDelegacion {
  nombre_delegacion: string;
  municipio: string;
  estado: string;
  lugar_expedicion: string;

  delegado_nombre: string;
  delegado_cargo: string;
  /** Opcional: no todas las delegaciones tienen subdelegado. */
  subdelegado_nombre: string | null;
  subdelegado_cargo: string | null;

  /** Cierra las tres constancias, antes de la fecha. */
  leyenda: string;
  pie_pagina: string | null;

  /** El binario nunca viaja aqui: se pide a `GET /ajustes/escudo`. */
  tiene_escudo: boolean;
  actualizado: string | null;
}

/** El cuerpo del PUT: todo menos lo que calcula el servidor. */
export type GuardarAjustes = Omit<AjustesDelegacion, 'tiene_escudo' | 'actualizado'>;

/**
 * Marcadores que los textos admiten. El backend los valida contra su propia
 * lista y responde 422 si aparece uno desconocido, para que nadie descubra que
 * su `{{telefono}}` no salia el dia de la entrega.
 */
export const MARCADORES_CONSTANCIA: readonly { token: string; describe: string }[] = [
  { token: '{{nombre}}', describe: 'Nombre completo del ciudadano' },
  { token: '{{curp}}', describe: 'CURP, si está capturada' },
  { token: '{{domicilio}}', describe: 'Domicilio de la ficha' },
  { token: '{{grupo}}', describe: 'Grupo del padrón' },
  { token: '{{fecha_ingreso}}', describe: 'Fecha de alta en el padrón, con letra' },
  { token: '{{fecha}}', describe: 'Fecha de expedición, con letra' },
  { token: '{{folio}}', describe: 'Folio de la constancia' },
  { token: '{{delegacion}}', describe: 'Nombre de la delegación' },
  { token: '{{municipio}}', describe: 'Municipio' },
  { token: '{{estado}}', describe: 'Estado' },
] as const;

/**
 * Una constancia del catalogo (§2.1).
 *
 * Que constancias emite la delegacion es un DATO, no codigo: se agregan desde
 * la pantalla de Ajustes. Lo unico que sigue siendo codigo es el `requisito`,
 * porque cada uno consulta la base de otra forma.
 */
export interface ConstanciaPlantilla {
  id: number;
  /** Va en la URL de emision: minusculas, numeros y guiones. */
  clave: string;
  titulo: string;
  cuerpo: string;
  requisito: string;
  campos: CampoPlantilla[];
  con_fotografia: boolean;
  orden: number;
  activo: boolean;
}

export interface CampoPlantilla {
  clave: string;
  etiqueta: string;
  tipo: 'texto' | 'numero' | 'fecha';
  requerido: boolean;
}

export type GuardarPlantilla = Omit<ConstanciaPlantilla, 'id'>;

export interface OpcionesPlantillas {
  requisitos: { clave: string; etiqueta: string }[];
  marcadores: string[];
}
