/**
 * `GET /dashboard`. Los agregados se resuelven en SQL del lado del servidor.
 *
 * Esto es el cambio de PLAN-MIGRACION.md §9: el sistema actual descarga los ~390
 * ciudadanos completos en cada carga del inicio y calcula los indicadores en el
 * navegador.
 *
 * Diferencia esperada al comparar con el sistema Java: `total_deudores` cuenta
 * PERSONAS distintas (COUNT DISTINCT ciudadanos_id), mientras que home.js contaba
 * multas impagadas. Los otros cuatro indicadores si deben coincidir.
 */
export interface DesgloseGrupo {
  grupo: number;
  total: number;
  vive_pueblo: number;
  no_vive_pueblo: number;
  activos: number;
  inactivos: number;
  jubilados: number;
  otros: number;
}

export interface ResumenDashboard {
  total_ciudadanos: number;
  total_deudores: number;
  monto_total: number;
  total_activos: number;
  total_inactivos: number;
  total_jubilados: number;
  por_grupo: DesgloseGrupo[];
}
