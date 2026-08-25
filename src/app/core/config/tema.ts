import { definePreset } from '@primeuix/themes';
import Aura from '@primeuix/themes/aura';

/**
 * Tema de la aplicacion: preset Aura de PrimeNG con la paleta primaria fijada
 * al azul que la delegacion ya reconoce como suyo (#0d6efd, el `bg-primary` de
 * Bootstrap 5 que usa el sistema Java actual). Los tonos 600-950 son los
 * estados de boton del propio Bootstrap, para que hover y active se sientan
 * igual que antes.
 */
export const DelegacionPreset = definePreset(Aura, {
  semantic: {
    primary: {
      50: '#eff6ff',
      100: '#dbeafe',
      200: '#bfdbfe',
      300: '#93c5fd',
      400: '#60a5fa',
      500: '#3b82f6',
      600: '#0d6efd',
      700: '#0b5ed7',
      800: '#0a53be',
      900: '#084298',
      950: '#052c65',
    },
    colorScheme: {
      light: {
        primary: {
          color: '{primary.600}',
          contrastColor: '#ffffff',
          hoverColor: '{primary.700}',
          activeColor: '{primary.800}',
        },
      },
    },
  },
});

/**
 * Un solo esquema de color: es un sistema de escritorio de oficina para dos
 * personas. `darkModeSelector: false` desactiva por completo el modo oscuro en
 * lugar de dejarlo colgando del `prefers-color-scheme` del sistema operativo,
 * que produciria una interfaz oscura sin que nadie la haya pedido.
 *
 * El orden de capas replica el declarado en src/styles.css.
 */
export const OPCIONES_TEMA = {
  preset: DelegacionPreset,
  options: {
    darkModeSelector: false,
    cssLayer: {
      name: 'primeng',
      order: 'theme, base, primeng, components, utilities',
    },
  },
} as const;
