import app from './app.js';
import { env } from './config/env.js';

const server = app.listen(env.port, '0.0.0.0', () => {
  console.log(`ReliefSwarm AI API listening on port ${env.port} (${env.nodeEnv})`);
});

process.on('SIGTERM', () => {
  server.close(() => {
    process.exit(0);
  });
});
