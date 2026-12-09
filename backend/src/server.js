import http from 'node:http';
import { env } from './config/env.js';
import { createDataStore } from './db/index.js';
import { createApp } from './app.js';
import { attachSocketServer } from './realtime/socketServer.js';

async function start() {
  const store = await createDataStore();
  const ioRef = { current: null };
  const { app } = createApp(store, { ioRef });
  const server = http.createServer(app);
  const io = attachSocketServer(server, store, { corsOrigin: env.corsOrigin });
  ioRef.current = io;

  server.listen(env.port, () => {
    console.log(
      `Smart Ambulance backend listening on http://localhost:${env.port} (DB_MODE=${store.mode})`
    );
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
