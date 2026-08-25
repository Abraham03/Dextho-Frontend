import { HttpErrorResponse } from '@angular/common/http';
import { FormControl, FormGroup, Validators } from '@angular/forms';

import { aplicarErroresApi, limpiarErroresApi, mensajeDeControl } from './errores-api';

const nuevoFormulario = () =>
  new FormGroup({
    nombre: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    descripcion: new FormControl('', { nonNullable: true }),
  });

const error422 = (errors: Record<string, string[]>) =>
  new HttpErrorResponse({ status: 422, error: { message: 'Error', errors } });

describe('aplicarErroresApi', () => {
  it('coloca cada mensaje sobre su control', () => {
    const formulario = nuevoFormulario();
    const huerfanos = aplicarErroresApi(
      formulario,
      error422({ nombre: ['Nombre ya está en uso.'] }),
    );

    expect(formulario.controls.nombre.errors?.['servidor']).toBe('Nombre ya está en uso.');
    expect(formulario.controls.nombre.touched).toBe(true);
    expect(huerfanos).toEqual([]);
  });

  it('devuelve los mensajes de campos que el formulario no tiene', () => {
    const formulario = nuevoFormulario();
    const huerfanos = aplicarErroresApi(formulario, error422({ curp: ['CURP inválida.'] }));

    // Si se descartaran, el usuario vería un guardado que no ocurre y sin explicación.
    expect(huerfanos).toEqual(['CURP inválida.']);
  });

  it('ignora los errores que no son 422', () => {
    const formulario = nuevoFormulario();
    const resultado = aplicarErroresApi(formulario, new HttpErrorResponse({ status: 500 }));

    expect(resultado).toEqual([]);
    expect(formulario.controls.nombre.errors?.['servidor']).toBeUndefined();
  });
});

describe('limpiarErroresApi', () => {
  it('quita el error del servidor y conserva los locales', () => {
    const formulario = nuevoFormulario();
    formulario.controls.nombre.setErrors({ required: true, servidor: 'Ya está en uso.' });

    limpiarErroresApi(formulario);

    expect(formulario.controls.nombre.errors?.['servidor']).toBeUndefined();
    expect(formulario.controls.nombre.errors?.['required']).toBe(true);
  });

  it('deja el control válido si el del servidor era su único error', () => {
    const formulario = nuevoFormulario();
    formulario.controls.descripcion.setErrors({ servidor: 'Algo' });

    limpiarErroresApi(formulario);

    expect(formulario.controls.descripcion.errors).toBeNull();
  });
});

describe('mensajeDeControl', () => {
  it('no dice nada mientras el control no se haya tocado', () => {
    const control = new FormControl('', { validators: [Validators.required] });
    control.markAsTouched();
    control.updateValueAndValidity();
    const intacto = new FormControl('', { validators: [Validators.required] });

    expect(mensajeDeControl(intacto, 'El nombre')).toBeNull();
    expect(mensajeDeControl(control, 'El nombre')).toBe('El nombre es obligatorio.');
  });

  it('concuerda el género femenino', () => {
    const control = new FormControl('', { validators: [Validators.required] });
    control.markAsTouched();

    expect(mensajeDeControl(control, 'La descripción', 'f')).toBe('La descripción es obligatoria.');
  });

  it('da prioridad al mensaje del servidor sobre el local', () => {
    const control = new FormControl('');
    control.setErrors({ required: true, servidor: 'Nombre ya está en uso.' });
    control.markAsTouched();

    expect(mensajeDeControl(control, 'El nombre')).toBe('Nombre ya está en uso.');
  });
});
