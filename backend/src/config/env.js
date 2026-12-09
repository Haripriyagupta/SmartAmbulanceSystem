import dotenv from 'dotenv';

dotenv.config();

export const env = {
  port: Number(process.env.PORT || 5000),
  nodeEnv: process.env.NODE_ENV || 'development',
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  dbMode: (process.env.DB_MODE || 'mysql').toLowerCase(),
  db: {
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'smart_ambulance_db',
  },
  jwtSecret: process.env.JWT_SECRET || 'dev-smart-ambulance-secret-change-me',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '12h',
  osrmBaseUrl: process.env.OSRM_BASE_URL || 'https://router.project-osrm.org',
  offerTimeoutSeconds: Number(process.env.OFFER_TIMEOUT_SECONDS || 45),
};
