let cachedAppPromise = null;

async function getApp() {
  if (!cachedAppPromise) {
    cachedAppPromise = import('../server/src/app.js').then((mod) => mod.default);
  }
  return cachedAppPromise;
}

/**
 * Vercel Serverless Function entrypoint.
 * Uses dynamic ESM import so Vercel's CJS function wrapper loads server/src/app.js cleanly
 * without calling app.listen(), preserving server/src/index.js for Cloud Run.
 */
export default async function handler(req, res) {
  const app = await getApp();
  return app(req, res);
}
