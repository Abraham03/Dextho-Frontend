import { Injectable, inject } from '@angular/core';

import { NotificacionesService } from '../../core/ui/notificaciones.service';
import { ColumnaTabla, formatearCelda } from '../tabla/columna';

/**
 * Exportacion a Excel y PDF.
 *
 * Sustituye a la cadena pdfmake + JSZip + DataTables Buttons que el sistema
 * actual carga por CDN (y que por tanto no funciona sin internet).
 *
 * Las dos librerias se cargan con `import()` DINAMICO: solo bajan cuando alguien
 * pulsa exportar, no en el arranque. Van empaquetadas en el bundle, no vienen de
 * ningun CDN; simplemente viven en su propio chunk.
 *
 * Se descarto `xlsx` de SheetJS: la ultima version publicada en npm (0.18.5)
 * arrastra vulnerabilidades sin parchear porque el proyecto abandono el registro.
 * `write-excel-file` solo escribe, que es lo unico que hace falta aqui, y esta
 * pensada para el navegador.
 */
@Injectable({ providedIn: 'root' })
export class ExportacionService {
  private readonly avisos = inject(NotificacionesService);

  async excel<T>(filas: T[], columnas: ColumnaTabla<T>[], nombre: string): Promise<void> {
    if (!this.hayDatos(filas)) return;

    try {
      // Se importa el punto de entrada `/browser`: el paquete no tiene export
      // raiz, y el de Node arrastraria dependencias que no existen aqui.
      const { default: escribirExcel } = await import('write-excel-file/browser');
      const visibles = this.columnasExportables(columnas);

      const encabezado = visibles.map((c) => ({
        value: c.encabezado,
        type: String,
        fontWeight: 'bold' as const,
      }));

      const cuerpo = filas.map((fila) =>
        visibles.map((c) => ({ value: formatearCelda(fila, c), type: String })),
      );

      // En la v4 la funcion devuelve `{ toBlob, toFile }`; es `toFile` quien
      // dispara la descarga.
      await escribirExcel([encabezado, ...cuerpo], {
        columns: visibles.map((c) => ({ width: this.anchoColumna(c) })),
      }).toFile(`${nombre}-${this.marcaDeTiempo()}.xlsx`);
    } catch {
      this.avisos.error('No se pudo generar el archivo de Excel.');
    }
  }

  async pdf<T>(filas: T[], columnas: ColumnaTabla<T>[], nombre: string, titulo: string) {
    if (!this.hayDatos(filas)) return;

    try {
      const { jsPDF } = await import('jspdf');
      const { default: autoTable } = await import('jspdf-autotable');
      const visibles = this.columnasExportables(columnas);

      // Horizontal: estas tablas tienen mas columnas que alto util.
      const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'letter' });

      doc.setFontSize(14);
      doc.text(titulo, 40, 40);
      doc.setFontSize(9);
      doc.text(`Delegación Dextho · ${new Date().toLocaleDateString('es-MX')}`, 40, 56);

      autoTable(doc, {
        startY: 70,
        head: [visibles.map((c) => c.encabezado)],
        body: filas.map((fila) => visibles.map((c) => formatearCelda(fila, c))),
        styles: { fontSize: 8, cellPadding: 4 },
        headStyles: { fillColor: [13, 110, 253], textColor: 255, fontStyle: 'bold' },
        alternateRowStyles: { fillColor: [245, 247, 250] },
        margin: { left: 40, right: 40 },
      });

      doc.save(`${nombre}-${this.marcaDeTiempo()}.pdf`);
    } catch {
      this.avisos.error('No se pudo generar el archivo PDF.');
    }
  }

  private hayDatos(filas: unknown[]): boolean {
    if (filas.length > 0) return true;
    this.avisos.info('No hay datos que exportar.');
    return false;
  }

  private columnasExportables<T>(columnas: ColumnaTabla<T>[]): ColumnaTabla<T>[] {
    return columnas.filter((c) => c.exportable !== false);
  }

  /** Ancho aproximado en caracteres, acotado para que no salgan columnas absurdas. */
  private anchoColumna<T>(columna: ColumnaTabla<T>): number {
    return Math.min(40, Math.max(12, columna.encabezado.length + 4));
  }

  /** `2026-08-17_1930`, para que dos exportaciones del mismo dia no se pisen. */
  private marcaDeTiempo(): string {
    const d = new Date();
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`;
  }
}
