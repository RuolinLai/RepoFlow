import { defineConfig } from 'vite';

// On this machine "localhost" resolves to the IPv6 address ::1, and the IPv6
// loopback itself is broken (even "ping localhost" times out), so requests to it
// hang. The IPv4 address works, so the dev server and preview listen there.
// Sign-in from http://127.0.0.1:5173 needs 127.0.0.1 in Firebase Auth's
// authorized domains (Authentication → Settings).
export default defineConfig({
  server: { host: '127.0.0.1', port: 5173 },
  preview: { host: '127.0.0.1', port: 5173 },
});
