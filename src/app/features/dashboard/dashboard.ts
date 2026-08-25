import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ButtonModule } from 'primeng/button';
import { ChartModule } from 'primeng/chart';
import { PopoverModule } from 'primeng/popover';
import { SkeletonModule } from 'primeng/skeleton';

import { DesgloseGrupo, ResumenDashboard } from '../../core/api/modelos';
import { DashboardService } from './dashboard.service';

interface Indicador {
  titulo: string;
  valor: string;
  icono: string;
  /** Clases del circulo del icono. Mismos colores que las tarjetas actuales. */
  color: string;
}

const MONEDA = new Intl.NumberFormat('es-MX', {
  style: 'currency',
  currency: 'MXN',
  minimumFractionDigits: 2,
});

const ENTERO = new Intl.NumberFormat('es-MX');

@Component({
  selector: 'app-dashboard',
  imports: [ChartModule, SkeletonModule, PopoverModule, ButtonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './dashboard.html',
})
export class Dashboard {
  private readonly servicio = inject(DashboardService);

  readonly resumen = signal<ResumenDashboard | null>(null);
  readonly cargando = signal(true);
  readonly fallo = signal(false);

  /** Grupo cuyo desglose muestra el popover. */
  readonly grupoSeleccionado = signal<DesgloseGrupo | null>(null);

  /**
   * Los seis indicadores. Los cinco primeros conservan el titulo exacto de las
   * tarjetas actuales; el total de ciudadanos es nuevo (el backend ya lo
   * devuelve y hoy no se muestra en ningun sitio).
   */
  readonly indicadores = computed<Indicador[]>(() => {
    const datos = this.resumen();
    if (!datos) return [];

    return [
      {
        titulo: 'Total de Ciudadanos',
        valor: ENTERO.format(datos.total_ciudadanos),
        icono: 'pi-users',
        color: 'bg-primary-600 text-white',
      },
      {
        titulo: 'Total Ciudadanos Activos',
        valor: ENTERO.format(datos.total_activos),
        icono: 'pi-check-circle',
        color: 'bg-green-600 text-white',
      },
      {
        titulo: 'Total Ciudadanos Inactivos',
        valor: ENTERO.format(datos.total_inactivos),
        icono: 'pi-minus-circle',
        color: 'bg-surface-500 text-white',
      },
      {
        titulo: 'Total Ciudadanos Jubilados',
        valor: ENTERO.format(datos.total_jubilados),
        icono: 'pi-user',
        color: 'bg-amber-500 text-surface-900',
      },
      {
        titulo: 'Total de ciudadanos con multas',
        valor: ENTERO.format(datos.total_deudores),
        icono: 'pi-exclamation-circle',
        color: 'bg-primary-700 text-white',
      },
      {
        titulo: 'Monto total de multas pendientes',
        valor: MONEDA.format(datos.monto_total),
        icono: 'pi-dollar',
        color: 'bg-primary-700 text-white',
      },
    ];
  });

  /** Serie por grupo: quienes viven en el pueblo frente a quienes no. */
  readonly datosGrafica = computed(() => {
    const grupos = this.resumen()?.por_grupo ?? [];

    return {
      labels: grupos.map((g) => `Grupo ${g.grupo}`),
      datasets: [
        {
          label: 'Vive en el Pueblo',
          data: grupos.map((g) => g.vive_pueblo),
          borderColor: '#0d6efd',
          backgroundColor: 'rgba(13, 110, 253, 0.15)',
          borderWidth: 2,
          tension: 0.3,
          fill: true,
          pointRadius: 4,
          pointHoverRadius: 6,
        },
        {
          label: 'No Vive en el Pueblo',
          data: grupos.map((g) => g.no_vive_pueblo),
          borderColor: '#dc3545',
          backgroundColor: 'rgba(220, 53, 69, 0.15)',
          borderWidth: 2,
          tension: 0.3,
          fill: true,
          pointRadius: 4,
          pointHoverRadius: 6,
        },
      ],
    };
  });

  /**
   * `maintainAspectRatio: false` es imprescindible para el diseno responsivo:
   * deja que la grafica adopte la altura del contenedor en lugar de imponer una
   * relacion fija que la desborda en pantallas estrechas.
   */
  readonly opcionesGrafica = {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index' as const, intersect: false },
    plugins: {
      legend: { position: 'bottom' as const, labels: { usePointStyle: true, padding: 16 } },
      title: { display: false },
      tooltip: { padding: 10 },
    },
    scales: {
      x: {
        title: { display: true, text: 'Grupo' },
        grid: { display: false },
      },
      y: {
        title: { display: true, text: 'Cantidad de Ciudadanos' },
        beginAtZero: true,
        ticks: { precision: 0 },
      },
    },
  };

  constructor() {
    this.cargar();
  }

  cargar(): void {
    this.cargando.set(true);
    this.fallo.set(false);

    this.servicio.obtener().subscribe({
      next: (datos) => {
        this.resumen.set(datos);
        this.cargando.set(false);
      },
      error: () => {
        // El interceptor ya mostro el aviso; aqui solo se ofrece reintentar.
        this.cargando.set(false);
        this.fallo.set(true);
      },
    });
  }

  seleccionarGrupo(grupo: DesgloseGrupo): void {
    this.grupoSeleccionado.set(grupo);
  }
}
