import path from 'path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { nodePolyfills } from 'vite-plugin-node-polyfills';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');
  const tmdbKey = env.TMDB_KEY?.trim();

  const tmdbProxy = tmdbKey
    ? {
        target: 'https://api.themoviedb.org',
        changeOrigin: true,
        // Local Windows dev environments may use a system TLS interceptor that
        // Node does not trust. The target remains hardcoded to TMDB over HTTPS.
        secure: false,
        rewrite: (requestPath: string) => {
          const requestUrl = new URL(requestPath, 'http://localhost');
          const endpoint = requestUrl.searchParams.get('endpoint') || '';
          const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;

          // Only permit TMDB-style API paths through the local proxy.
          if (!/^\/[a-zA-Z0-9/_-]+$/.test(cleanEndpoint)) {
            return '/3/invalid-endpoint';
          }

          requestUrl.searchParams.delete('endpoint');
          requestUrl.searchParams.set('api_key', tmdbKey);
          const query = requestUrl.searchParams.toString();

          return `/3${cleanEndpoint}${query ? `?${query}` : ''}`;
        },
      }
    : {
        target: 'https://us-central1-filmee-1-61498837-5c8e4.cloudfunctions.net/tmdbProxy',
        changeOrigin: true,
        rewrite: (requestPath: string) => requestPath.replace(/^\/api\/tmdb/, ''),
      };

  return {
    server: {
      port: 3000,
      host: '0.0.0.0',
      proxy: {
        '/api/tmdb': tmdbProxy,
        '/api/gemini': {
          target: 'https://us-central1-filmee-1-61498837-5c8e4.cloudfunctions.net/generateAntigravityContent',
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/api\/gemini/, '')
        }
      }
    },
    plugins: [
      react(),
      nodePolyfills(),
    ],
    define: {
      // Keys removed for security
    },
    resolve: {
      alias: {
        '@': new URL('.', import.meta.url).pathname
      }
    }
  };
});
