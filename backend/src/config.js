// Centralized configuration with sane defaults for dev
// Build CORS origins allowing flexible domain specification.
// CORS_ORIGIN: comma-separated full origins (http://host:port)
// CORS_EXTRA: comma-separated domains or origins. If an entry lacks protocol,
//             both http:// and https:// variants are added.
function buildCorsOrigins() {
  const base = (process.env.CORS_ORIGIN || 'http://localhost:5173')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
  const extraRaw = (process.env.CORS_EXTRA || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
  const extraExpanded = [];
  for (const e of extraRaw) {
    if (/^https?:\/\//i.test(e)) {
      extraExpanded.push(e);
    } else {
      // domain without protocol -> add both
      extraExpanded.push(`http://${e}`);
      extraExpanded.push(`https://${e}`);
    }
  }
  const all = [...base, ...extraExpanded];
  // Deduplicate
  return [...new Set(all)];
}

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

  corsOrigin: buildCorsOrigins(),
  autoRoundDelayMs: Number(process.env.AUTO_ROUND_DELAY_MS || 4000),
  submissionTimeoutMs: Number(process.env.SUBMISSION_TIMEOUT_MS || 60000),
  judgingTimeoutMs: Number(process.env.JUDGING_TIMEOUT_MS || 45000)
};
