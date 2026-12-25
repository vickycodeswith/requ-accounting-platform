import { createRequire } from 'node:module';
import pino from 'pino';
import { env, isProduction } from '../config/env.js';

const require = createRequire(import.meta.url);

/**
 * Pretty logs are a development nicety, and pino-pretty is a devDependency —
 * a production install without devDeps must still boot, so resolve it
 * defensively rather than assuming it is present.
 */
function prettyTransport() {
  if (isProduction) return undefined;
  try {
    require.resolve('pino-pretty');
    return { target: 'pino-pretty' as const, options: { colorize: true } };
  } catch {
    return undefined;
  }
}

export const logger = pino({
  level: env.LOG_LEVEL,
  transport: prettyTransport(),
  redact: ['req.headers.authorization', 'req.headers.cookie', '*.passwordHash', '*.password'],
});
