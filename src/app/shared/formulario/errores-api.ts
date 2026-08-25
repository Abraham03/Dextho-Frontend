import { HttpErrorResponse } from '@angular/common/http';
import { AbstractControl, FormGroup } from '@angular/forms';

import { ErroresValidacion } from '../../core/api/modelos';

/** Clave con la que se guarda en el control un mensaje venido del servidor. */
export const ERROR_SERVIDOR = 'servidor';

/**
 * Vuelca un 422 sobre los controles del formulario.
 *
 * Las claves de `errors` son exactamente los nombres de campo del FormRequest de
 * Laravel, asi que coinciden con los del `FormGroup` sin traducir nada, y los
 * mensajes ya vienen en espanol desde `lang/es`.
 *
 * Devuelve los mensajes que NO pudieron colocarse en ningun control, para que la
 * pantalla los muestre aparte. Si no, un error sobre un campo que el formulario
 * no tiene desapareceria y el usuario veria un guardado que no ocurre y no
 * explica por que.
 */
export function aplicarErroresApi(formulario: FormGroup, error: unknown): string[] {
  if (!(error instanceof HttpErrorResponse) || error.status !== 422) return [];

  const cuerpo = error.error as Partial<ErroresValidacion> | null;
  const errores = cuerpo?.errors ?? {};
  const huerfanos: string[] = [];

  for (const [campo, mensajes] of Object.entries(errores)) {
    const control = formulario.get(campo);
    if (control) {
      control.setErrors({ ...(control.errors ?? {}), [ERROR_SERVIDOR]: mensajes[0] });
      control.markAsTouched();
    } else {
      huerfanos.push(...mensajes);
    }
  }

  return huerfanos;
}

/**
 * Limpia los errores del servidor antes de reenviar.
 *
 * Sin esto el formulario queda invalido para siempre: el mensaje del intento
 * anterior sigue pegado al control aunque el usuario ya lo haya corregido.
 */
export function limpiarErroresApi(formulario: FormGroup): void {
  for (const control of Object.values(formulario.controls)) {
    if (!control.errors?.[ERROR_SERVIDOR]) continue;

    const { [ERROR_SERVIDOR]: _descartado, ...resto } = control.errors;
    control.setErrors(Object.keys(resto).length > 0 ? resto : null);
  }
}

/**
 * Genero gramatical de la etiqueta, para concordar el mensaje.
 *
 * Sin esto sale «La descripción es obligatorio». Es el tipo de detalle que hace
 * que una interfaz en espanol parezca traducida a maquina.
 */
export type Genero = 'm' | 'f';

/**
 * Mensaje a mostrar bajo un control: primero el del servidor, luego las reglas
 * locales. Centralizado para que las siete pantallas digan lo mismo.
 */
export function mensajeDeControl(
  control: AbstractControl | null,
  etiqueta: string,
  genero: Genero = 'm',
): string | null {
  if (!control || !control.touched || !control.errors) return null;

  const errores = control.errors;

  if (errores[ERROR_SERVIDOR]) return errores[ERROR_SERVIDOR] as string;
  if (errores['required']) {
    return `${etiqueta} es ${genero === 'f' ? 'obligatoria' : 'obligatorio'}.`;
  }
  if (errores['maxlength']) {
    const max = (errores['maxlength'] as { requiredLength: number }).requiredLength;
    return `${etiqueta} no debe pasar de ${max} caracteres.`;
  }
  if (errores['minlength']) {
    const min = (errores['minlength'] as { requiredLength: number }).requiredLength;
    return `${etiqueta} debe tener al menos ${min} caracteres.`;
  }
  if (errores['min']) return `${etiqueta} debe ser mayor o igual a ${errores['min'].min}.`;
  if (errores['max']) return `${etiqueta} debe ser menor o igual a ${errores['max'].max}.`;
  if (errores['email']) return `${etiqueta} no tiene un formato válido.`;
  if (errores['pattern']) return `${etiqueta} no tiene un formato válido.`;

  return null;
}
