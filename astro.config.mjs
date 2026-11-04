// @ts-check
import { defineConfig } from 'astro/config';
import node from '@astrojs/node';
import react from '@astrojs/react';

// Server-rendered by default (low bandwidth). React only for interactive islands.
// The Node adapter in standalone mode runs on any host that can run Node,
// so the app is not tied to one hosting platform.
export default defineConfig({
  output: 'server',
  adapter: node({ mode: 'standalone' }),
  integrations: [react()],
  security: {
    checkOrigin: true,
    // Strict Content Security Policy (spec 01 section 11, decision 62): Astro hashes its own
    // scripts and styles, so nothing inline runs unless Astro put it there. Images only from this
    // site (plus data: for the authenticator QR code and blob: for photo previews before upload).
    csp: {
      algorithm: 'SHA-256',
      directives: [
        "default-src 'self'",
        "img-src 'self' data: blob:",
        "connect-src 'self'",
        "font-src 'self'",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        "frame-ancestors 'none'",
      ],
    },
  },
});
