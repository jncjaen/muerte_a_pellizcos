// Centralized configuration with sane defaults for dev
export const config = {
  env: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT || 3000),

  db: {
    host: process.env.DB_HOST || 'db',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'carduser',
    password: process.env.DB_PASSWORD || 'cardpass',
    database: process.env.DB_NAME || 'cardgame',
    connectionLimit: Number(process.env.DB_POOL || 10)
  },

  corsOrigin: (process.env.CORS_ORIGIN || 'http://localhost:5173').split(',').map(s => s.trim())
  , autoRoundDelayMs: Number(process.env.AUTO_ROUND_DELAY_MS || 4000),
  submissionTimeoutMs: Number(process.env.SUBMISSION_TIMEOUT_MS || 60000),
  judgingTimeoutMs: Number(process.env.JUDGING_TIMEOUT_MS || 45000)
};
