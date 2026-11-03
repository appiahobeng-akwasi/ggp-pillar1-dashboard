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
  security: { checkOrigin: true },
});
