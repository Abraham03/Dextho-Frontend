import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { ApiService } from '../../core/api/api.service';
import { ResumenDashboard } from '../../core/api/modelos';

@Injectable({ providedIn: 'root' })
export class DashboardService {
  private readonly api = inject(ApiService);

  /**
   * Los cinco indicadores y el desglose por grupo, ya agregados en SQL.
   *
   * El sistema actual pide en su lugar los ~390 ciudadanos completos con sus
   * multas, cargos y documentos anidados, y calcula todo en el navegador.
   */
  obtener(): Observable<ResumenDashboard> {
    return this.api.obtener<ResumenDashboard>('/dashboard');
  }
}
