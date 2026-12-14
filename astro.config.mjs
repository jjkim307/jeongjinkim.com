import { defineConfig } from 'astro/config';

import sitemap from '@astrojs/sitemap';
import preact from '@astrojs/preact';

export default defineConfig({
  site: 'https://jeongjinkim.com',
  output: 'static',

  redirects: {
    '/contact': '/',
    '/prospective-students': '/',
  },

  integrations: [preact(), sitemap({ filter: (page) => !page.includes('/tasks') })],
});
