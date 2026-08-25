import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { providePrimeNG } from 'primeng/config';

import { AjustesDelegacion } from '../../core/api/modelos';
import { Ajustes } from './ajustes';

/**
 * Pruebas de la pantalla de ajustes (§2.1).
 *
 * Lo que conviene fijar aqui es el contrato con la API: que los opcionales
 * vacios viajen como `null` —una cadena vacia imprimiria una firma sin nombre— y
 * que un marcador desconocido se pinte bajo el texto donde se escribio.
 */
function ajustesDePrueba(parcial: Partial<AjustesDelegacion> = {}): AjustesDelegacion {
  return {
    nombre_delegacion: 'Delegación de Dextho',
    municipio: 'Zempoala',
    estado: 'Hidalgo',
    lugar_expedicion: 'Dextho, Zempoala, Hidalgo',
    delegado_nombre: 'Marco Godínez',
    delegado_cargo: 'Delegado municipal',
    subdelegado_nombre: null,
    subdelegado_cargo: null,
    leyenda: 'Se extiende la presente a petición de {{nombre}}.',
    pie_pagina: null,
    tiene_escudo: false,
    actualizado: '2026-08-18T18:00:00-06:00',
    ...parcial,
  };
}

describe('Ajustes', () => {
  let fixture: ComponentFixture<Ajustes>;
  let componente: Ajustes;
  let http: HttpTestingController;

  async function montar(datos = ajustesDePrueba()): Promise<void> {
    fixture = TestBed.createComponent(Ajustes);
    componente = fixture.componentInstance;
    await fixture.whenStable();

    http.expectOne('/ajustes').flush({ data: datos });
    await fixture.whenStable();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [Ajustes],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        // El indice enlaza a /estatus con routerLink: sin Router, el template
        // no llega a renderizarse.
        provideRouter([]),
        providePrimeNG({}),
        MessageService,
        ConfirmationService,
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('carga los ajustes vigentes en el formulario', async () => {
    await montar();

    expect(componente.formulario.getRawValue().delegado_nombre).toBe('Marco Godínez');
    expect(componente.tieneEscudo()).toBe(false);
  });

  it('manda como null el subdelegado y el pie vacios', async () => {
    await montar();

    componente.guardar();

    const peticion = http.expectOne('/ajustes');
    expect(peticion.request.method).toBe('PUT');
    expect(peticion.request.body.subdelegado_nombre).toBeNull();
    expect(peticion.request.body.pie_pagina).toBeNull();
    expect(peticion.request.body.leyenda).toBe('Se extiende la presente a petición de {{nombre}}.');

    peticion.flush({ data: ajustesDePrueba() });
  });

  it('pinta el marcador desconocido bajo el texto donde se escribio', async () => {
    await montar();

    componente.formulario.controls.leyenda.setValue('Se extiende a {{telefono}}.');
    componente.guardar();

    http.expectOne('/ajustes').flush(
      {
        message: 'Los datos no son válidos.',
        errors: { leyenda: ['Marcador desconocido: {{telefono}}.'] },
      },
      { status: 422, statusText: 'Unprocessable Content' },
    );

    await fixture.whenStable();

    expect(componente.mensaje('leyenda', 'La leyenda')).toContain('{{telefono}}');
  });

  /*
   * El catalogo de constancias es la segunda pestana: se carga solo al abrirla,
   * porque la sede se toca una vez al ano y esto cada vez que el municipio pide
   * una constancia nueva.
   */
  it('carga el catalogo de constancias al abrir su pestana', async () => {
    await montar();

    expect(componente.plantillas().length).toBe(0);

    componente.abrirCatalogo();

    http.expectOne('/constancias/opciones').flush({
      requisitos: [{ clave: 'ninguno', etiqueta: 'Sin requisito' }],
      marcadores: ['nombre'],
    });

    http.expectOne('/constancias').flush({
      data: [
        {
          id: 1,
          clave: 'radicacion',
          titulo: 'Constancia de radicación',
          cuerpo: 'Que {{nombre}} radica aquí.',
          requisito: 'domicilio',
          campos: [],
          con_fotografia: false,
          orden: 10,
          activo: true,
        },
      ],
    });

    await fixture.whenStable();

    expect(componente.plantillas().length).toBe(1);
    expect(componente.requisitos().length).toBe(1);
  });

  it('pide el escudo solo cuando hay uno cargado', async () => {
    await montar(ajustesDePrueba({ tiene_escudo: true }));

    const peticion = http.expectOne('/ajustes/escudo');
    expect(peticion.request.responseType).toBe('blob');

    peticion.flush(new Blob(['imagen'], { type: 'image/png' }));
    await fixture.whenStable();

    expect(componente.escudo()).not.toBeNull();
  });
});
