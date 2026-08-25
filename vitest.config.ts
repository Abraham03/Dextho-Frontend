import { defineConfig } from 'vitest/config';

/**
 * Configuracion del runner de pruebas (Angular 21 usa Vitest).
 *
 * El pool por defecto ('forks') no llega a arrancar en esta maquina: el worker
 * no responde y la ejecucion se queda colgada hasta agotar el tiempo. Ocurre con
 * el proyecto dentro de OneDrive y con un espacio en la ruta. 'threads' arranca
 * sin problema y no cambia nada del comportamiento de las pruebas.
 */
export default defineConfig({
  test: {
    // Vitest 4 elimino `poolOptions`: las opciones del pool son de primer nivel.
    pool: 'threads',
    maxWorkers: 1,
    testTimeout: 20000,
    hookTimeout: 20000,
  },
});
