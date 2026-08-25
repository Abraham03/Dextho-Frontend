import { Routes } from '@angular/router';

import { adminGuard, invitadoGuard, sesionGuard } from './core/auth/auth.guard';

/**
 * Rutas de la aplicacion, con carga diferida por feature.
 *
 * Las pantallas restantes se enganchan aqui como hijas del shell conforme se
 * construyan. `usuarios` y `estatus` llevan ademas `canMatch: [adminGuard]`.
 */
export const routes: Routes = [
  {
    path: 'login',
    canMatch: [invitadoGuard],
    loadComponent: () => import('./features/login/login').then((m) => m.Login),
    title: 'Iniciar sesion',
  },
  {
    path: '',
    canMatch: [sesionGuard],
    loadComponent: () => import('./layout/shell').then((m) => m.Shell),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      {
        path: 'dashboard',
        loadComponent: () => import('./features/dashboard/dashboard').then((m) => m.Dashboard),
        title: 'Inicio',
      },
      {
        path: 'ciudadanos',
        loadComponent: () => import('./features/ciudadanos/ciudadanos').then((m) => m.Ciudadanos),
        title: 'Ciudadanos',
      },
      {
        path: 'tareas',
        loadComponent: () => import('./features/tareas/tareas').then((m) => m.Tareas),
        title: 'Tareas',
      },
      {
        path: 'multas',
        loadComponent: () => import('./features/multas/multas').then((m) => m.Multas),
        title: 'Multas',
      },
      {
        path: 'cargos',
        loadComponent: () => import('./features/cargos/cargos').then((m) => m.Cargos),
        title: 'Cargos',
      },
      {
        path: 'documentos',
        loadComponent: () => import('./features/documentos/documentos').then((m) => m.Documentos),
        title: 'Documentos',
      },
      {
        path: 'usuarios',
        canMatch: [adminGuard],
        loadComponent: () => import('./features/usuarios/usuarios').then((m) => m.Usuarios),
        title: 'Usuarios',
      },
      {
        path: 'ajustes',
        canMatch: [adminGuard],
        loadComponent: () => import('./features/ajustes/ajustes').then((m) => m.Ajustes),
        title: 'Ajustes',
      },
      {
        path: 'estatus',
        canMatch: [adminGuard],
        loadComponent: () => import('./features/estatus/estatus').then((m) => m.Estatus),
        title: 'Estatus',
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
