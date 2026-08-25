import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { PasswordModule } from 'primeng/password';

import { ErroresValidacion } from '../../core/api/modelos';
import { AuthService } from '../../core/auth/auth.service';

/** Formulario tipado, como exige el plan (§3.2): FormGroup<T>, no FormGroup a secas. */
interface FormularioLogin {
  username: FormControl<string>;
  password: FormControl<string>;
}

@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule, ButtonModule, InputTextModule, PasswordModule, MessageModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './login.html',
})
export class Login {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly ruta = inject(ActivatedRoute);

  readonly enviando = signal(false);
  readonly errorGeneral = signal<string | null>(null);

  readonly formulario = new FormGroup<FormularioLogin>({
    username: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(255)],
    }),
    password: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required],
    }),
  });

  enviar(): void {
    this.errorGeneral.set(null);

    if (this.formulario.invalid) {
      this.formulario.markAllAsTouched();
      return;
    }

    this.enviando.set(true);
    this.auth.login(this.formulario.getRawValue()).subscribe({
      next: () => {
        this.enviando.set(false);
        const destino = this.ruta.snapshot.queryParamMap.get('returnUrl') ?? '/dashboard';
        void this.router.navigateByUrl(destino);
      },
      error: (error: unknown) => {
        this.enviando.set(false);
        this.mostrarError(error);
      },
    });
  }

  /**
   * El error del login se muestra en la propia pantalla, no como toast: el
   * usuario esta mirando el formulario y ahi es donde tiene que leerlo.
   *
   * (El sistema actual lo pintaba con clase `alert-success`, en verde, al fallar
   * el inicio de sesion.)
   */
  private mostrarError(error: unknown): void {
    if (!(error instanceof HttpErrorResponse)) {
      this.errorGeneral.set('Ocurrió un error inesperado.');
      return;
    }

    const cuerpo = error.error as Partial<ErroresValidacion> | null;

    switch (error.status) {
      case 0:
        this.errorGeneral.set('No hay conexión con el servidor.');
        break;
      case 401:
        this.errorGeneral.set(cuerpo?.message ?? 'Credenciales inválidas.');
        break;
      case 403:
        this.errorGeneral.set(cuerpo?.message ?? 'La cuenta está deshabilitada.');
        break;
      case 422:
        this.aplicarErroresDeValidacion(cuerpo?.errors ?? {});
        break;
      case 429: {
        const espera = error.headers.get('Retry-After');
        this.errorGeneral.set(
          espera
            ? `Demasiados intentos. Espere ${espera} segundos antes de volver a probar.`
            : 'Demasiados intentos. Espere un momento antes de volver a probar.',
        );
        break;
      }
      default:
        this.errorGeneral.set('El servidor no pudo procesar el inicio de sesión.');
    }
  }

  /**
   * Las claves de `errors` son exactamente los nombres de los campos del
   * FormRequest, asi que se vuelcan sobre los controles sin traducir nada.
   */
  private aplicarErroresDeValidacion(errores: Record<string, string[]>): void {
    for (const [campo, mensajes] of Object.entries(errores)) {
      const control = this.formulario.get(campo);
      if (control) {
        control.setErrors({ servidor: mensajes[0] });
        control.markAsTouched();
      }
    }
  }

  /** Mensaje a mostrar bajo un control, sea de validacion local o del servidor. */
  mensajeDe(campo: keyof FormularioLogin, etiqueta: string): string | null {
    const control = this.formulario.controls[campo];
    if (!control.touched || !control.errors) return null;

    if (control.errors['servidor']) return control.errors['servidor'] as string;
    if (control.errors['required']) return `${etiqueta} es obligatorio.`;
    if (control.errors['maxlength']) return `${etiqueta} no debe pasar de 255 caracteres.`;
    return null;
  }
}
