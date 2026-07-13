# Filmee Mobile

Expo SDK 54 mobile build for Expo Go 54.x.

## Run locally

```powershell
cd mobile
npm install
npm run start:tunnel
```

Scan the QR code with Expo Go.

The mobile app sends TMDB requests through the deployed Firebase `tmdbProxy`, so the
TMDB API key stays server-side. No `EXPO_PUBLIC_TMDB_API_KEY` is needed. To use a
different compatible proxy, set its full URL in `mobile/.env.local`:

```dotenv
EXPO_PUBLIC_TMDB_PROXY_URL=https://your-project.cloudfunctions.net/tmdbProxy
```

Keep all provider secrets server-side; values with an `EXPO_PUBLIC_` prefix are
included in the mobile bundle and must not contain API keys.
