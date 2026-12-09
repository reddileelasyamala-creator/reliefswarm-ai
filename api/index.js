import app from '../server/src/app.js';

/**
 * Vercel Serverless Function entrypoint.
 * Delegates all /api/* requests to the existing Express application
 * without calling app.listen(), preserving server/src/index.js for Cloud Run.
 */
export default app;
