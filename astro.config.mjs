// @ts-check
import { defineConfig, fontProviders } from 'astro/config';

import tailwindcss from '@tailwindcss/vite';
import sitemap from '@astrojs/sitemap';

// Dirección pública de la web (p. ej. https://goya.midominio.es). Hace falta para
// que las vistas previas al compartir (Open Graph) lleven URL absolutas.
// Se lee del entorno o, si no está definida, del archivo .env.
try {
  if (!process.env.SITE_URL) process.loadEnvFile('.env');
} catch {
  // Sin .env: se compila igual, pero sin URL absolutas
}
const { SITE_URL } = process.env;

// https://astro.build/config
export default defineConfig({
  site: SITE_URL || undefined,
  // sitemap-index.xml para Google (necesita `site`); robots.txt lo enlaza (src/pages/robots.txt.ts)
  integrations: [sitemap()],
  fonts: [
    {
      provider: fontProviders.fontsource(),
      name: 'Playfair Display',
      cssVariable: '--font-playfair',
      weights: ['400 900'],
      styles: ['normal', 'italic'],
      subsets: ['latin'],
    },
    {
      provider: fontProviders.fontsource(),
      name: 'Inter',
      cssVariable: '--font-inter',
      weights: ['100 900'],
      styles: ['normal'],
      subsets: ['latin'],
    },
  ],
  vite: {
    plugins: [tailwindcss()]
  }
});
