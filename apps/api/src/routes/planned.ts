import { Router } from 'express';

/**
 * Routes that are designed and reserved but not implemented yet. They answer
 * 501 with the roadmap phase instead of 404, so the shape of the API is visible
 * to anyone integrating against it while the modules are being built.
 */
export function plannedRouter(module: string, phase: string, routes: string[]) {
  const router = Router();
  router.use((req, res) => {
    res.status(501).json({
      error: {
        code: 'NOT_IMPLEMENTED',
        message: `The ${module} module ships in ${phase}.`,
        details: { plannedRoutes: routes },
      },
    });
  });
  return router;
}
