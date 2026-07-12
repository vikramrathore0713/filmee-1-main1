# Filmee Mobile

Expo SDK 54 mobile build for Expo Go 54.x.

## Run locally

```powershell
cd mobile
npm install
npm run start:tunnel
```

Scan the QR code with Expo Go.

The mobile app uses direct TMDB requests because the Vite/Firebase Hosting `/api/tmdb` proxy is not available inside Expo Go. Keep OpenAI server-side only; do not expose an OpenAI key with an `EXPO_PUBLIC_` prefix.
