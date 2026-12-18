import predictHandler from './api/predict.js';
import path from 'path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import leaderboardHandler from './api/leaderboard';
import boxOfficeHandler from './api/box-office.js';
import mediaHandler from './api/media.js';
import { serveTmdbArtwork } from './server/tmdb-artwork.js';
import bookMyShowHandler from './api/bookmyshow-interests.js';
import bookMyShowRefreshHandler from './api/bookmyshow-refresh.js';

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
    build: {
      rollupOptions: {
        output: {
          manualChunks(moduleId) {
            const id = moduleId.replace(/\\/g, '/');

            if (/\/node_modules\/(?:react|react-dom|react-router|react-router-dom|scheduler)\//.test(id)) {
              return 'vendor-react';
            }

            if (
              id.includes('/node_modules/@firebase/auth/') ||
              id.includes('/node_modules/firebase/auth/')
            ) {
              return 'vendor-firebase-auth';
            }

            if (
              id.includes('/node_modules/@firebase/firestore/') ||
              id.includes('/node_modules/firebase/firestore/')
            ) {
              return 'vendor-firebase-firestore';
            }

            if (
              id.includes('/node_modules/@firebase/storage/') ||
              id.includes('/node_modules/firebase/storage/')
            ) {
              return 'vendor-firebase-storage';
            }

            if (
              id.includes('/node_modules/@firebase/') ||
              id.includes('/node_modules/firebase/')
            ) {
              return 'vendor-firebase-core';
            }

            if (
              id.includes('/node_modules/framer-motion/') ||
              id.includes('/node_modules/motion-dom/') ||
              id.includes('/node_modules/motion-utils/')
            ) {
              return 'vendor-motion';
            }
          },
        },
      },
    },
    server: {
      warmup: { clientFiles: ['./components/predict/PredictionShareSheet.tsx'] },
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
      { name: 'local-tmdb-artwork', configureServer(server) {
          server.middlewares.use('/api/tmdb', (req, res, next) => {
              const params = new URL(req.url || '/', 'http://localhost').searchParams;
              if (!params.has('image')) return next();
              const query = Object.fromEntries([...new Set(params.keys())].map(key => {
                  const values = params.getAll(key); return [key, values.length === 1 ? values[0] : values];
              }));
              const response = res as typeof res & {status:(code:number)=>typeof response;json:(body:unknown)=>void;send:(body:Buffer)=>void};
              response.status = code => { res.statusCode = code; return response; };
              response.json = body => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(body)); };
              response.send = body => { res.end(body); };
              if (req.method !== 'GET') { res.statusCode = 405; res.setHeader('Allow', 'GET'); res.end(); return; }
              void serveTmdbArtwork({ method:req.method, query }, response);
          });
      } },
      { name: 'local-bookmyshow-api', configureServer(server) {
          server.middlewares.use('/api/bookmyshow-refresh', (req, res) => {
              const response = res as typeof res & { status: (code: number) => typeof response; json: (body: unknown) => void };
              response.status = code => { res.statusCode = code; return response; };
              response.json = body => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(body)); };
              void bookMyShowRefreshHandler(req, response);
          });
          server.middlewares.use('/api/bookmyshow-interests', (req, res) => {
            const response = res as typeof res & { status: (code: number) => typeof response; json: (body: unknown) => void };
            response.status = code => { res.statusCode = code; return response; };
            response.json = body => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(body)); };
            void bookMyShowHandler(req, response);
          });
      } },
      { name: 'local-box-office-api', configureServer(server) {
          Object.assign(process.env, Object.fromEntries(Object.entries(env).filter(([k])=>!k.startsWith('VITE_'))));
          server.middlewares.use('/api/predict', async (req,res)=>{
            const response = res as typeof res & {status:(code:number)=>typeof response;json:(body:unknown)=>void};
            response.status=code=>{res.statusCode=code;return response;};
            response.json=body=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(body));};
            if(req.method==='POST'){
              let body='';for await(const chunk of req){body+=chunk;if(body.length>12000){response.status(413).json({error:'Request too large.'});return;}}
              (req as typeof req & {body:string}).body=body;
            }
            await predictHandler(req,response);
          });
          server.middlewares.use('/api/box-office', async (req,res)=>{
            if(req.method==='POST'&&new URL(req.url||'/', 'http://localhost').searchParams.get('personal')==='1'){
              let body='';
              for await(const chunk of req){
                body+=chunk;
                if(body.length>8192){res.statusCode=413;res.end();return;}
              }
              try{Object.assign(req,{body:JSON.parse(body)});}
              catch{res.statusCode=400;res.end();return;}
            }
            const response = res as typeof res & {status:(code:number)=>typeof response;json:(body:unknown)=>void};
            response.status=code=>{res.statusCode=code;return response;};
            response.json=body=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(body));};
            void boxOfficeHandler(req,response);
          });
      } },
      {
        name: 'local-spark-media-api',
        configureServer(server) {
          server.middlewares.use('/api/media', (req, res) => {
            const url = new URL(req.url || '/', 'http://localhost');
            const ids = url.searchParams.getAll('id');
            const response = res as typeof res & { status: (code: number) => typeof response; send: (body: Buffer) => void };
            response.status = code => { res.statusCode = code; return response; };
            response.send = body => { res.end(body); };
            void mediaHandler({ method: req.method, query: { id: ids.length === 1 ? ids[0] : ids } }, response);
          });
        },
      },
      {
        name: 'local-leaderboard-api',
        configureServer(server) {
          server.middlewares.use('/api/leaderboard', (req, res) => {
            const response = res as typeof res & { status: (code: number) => typeof response; json: (body: unknown) => void };
            response.status = (code) => { res.statusCode = code; return response; };
            response.json = (body) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(body)); };
            void leaderboardHandler(req, response);
          });
        },
      },
      react(),
      VitePWA({
        strategies: 'injectManifest',
        srcDir: 'src',
        filename: 'sw.ts',
        registerType: 'prompt',
        injectRegister: 'auto',
        manifestFilename: 'manifest.webmanifest',
        includeAssets: [
          'filmee-mark.svg',
          'icons/*.png',
          'news_snapshot.json',
          'news_snapshot_bollywood.json',
        ],
        manifest: {
          id: '/',
          name: 'Filmee – Social Cinema',
          short_name: 'Filmee',
          description: 'Discover films, share reviews, and connect through cinema.',
          lang: 'en',
          start_url: '/',
          scope: '/',
          display: 'standalone',
          background_color: '#080d18',
          theme_color: '#080d18',
          categories: ['entertainment', 'social'],
          icons: [
            {
              src: '/icons/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/icons/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/icons/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
          shortcuts: [
            {
              name: 'Home',
              short_name: 'Home',
              url: '/home?source=pwa-shortcut',
              icons: [{ src: '/icons/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
            },
            {
              name: 'Search',
              short_name: 'Search',
              url: '/search',
              icons: [{ src: '/icons/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
            },
            {
              name: 'Compose',
              short_name: 'Compose',
              url: '/compose',
              icons: [{ src: '/icons/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
            },
          ],
        },
        injectManifest: {
          globPatterns: ['**/*.{js,css,html,woff2}'],
          maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        },
        devOptions: {
          enabled: false,
        },
      }),
    ],
    resolve: {
      alias: {
        '@': new URL('.', import.meta.url).pathname
      }
    }
  };
});
