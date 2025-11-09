// Express app (REST only; WS is in index.js)
import express from 'express';
import cors from 'cors';
import { config } from './config.js';
import healthRoutes from './routes/health.js';
import roomsRoutes from './routes/rooms.js';
import cardsRoutes from './routes/cards.js';
import swaggerUi from 'swagger-ui-express';
import YAML from 'yamljs';
import testRoutes from './routes/test.js';

export function createApp() {
  const app = express();

  app.use(cors({ origin: config.corsOrigin }));
  app.use(express.json());

  // Basic routes
  app.use('/api', healthRoutes);
  app.use('/api', roomsRoutes);
  app.use('/api', cardsRoutes);
  app.use('/api/test', testRoutes);

  // Minimal Swagger (optional). Put a tiny spec at /swagger/openapi.yaml if you wish.
  try {
    const swaggerDoc = YAML.load('./src/swagger/openapi.yaml');
    app.use('/swagger', swaggerUi.serve, swaggerUi.setup(swaggerDoc));
  } catch {
    // If file is missing in early dev, just skip
  }

  // Error handler (last)
  app.use((err, _req, res, _next) => {
    const status = err.status || 500;
    res.status(status).json({ error: err.message || 'Internal error' });
  });

  return app;
}
