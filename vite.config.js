import { defineConfig } from 'vite';

// On this machine "localhost" resolves to the IPv6 address ::1, and requests
// to it hang (ERR_CONNECTION_TIMED_OUT). The IPv4 address works, so the dev
// server and preview listen there.
export default defineConfig({
  server: { host: '127.0.0.1', port: 5173 },
  preview: { host: '127.0.0.1', port: 5173 },
});
