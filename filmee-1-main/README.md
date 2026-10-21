<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://github.com/user-attachments/assets/0aa67016-6eaf-458a-adb2-6e31a0763ed6" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/drive/1SzJKjz9hFqfE-Q6qsuhuZ4y_qp6yZBar

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set `TMDB_KEY` in `.env.local` to your TMDB API key. If you use Gemini locally, also set `GEMINI_API_KEY`.
3. Run the app:
   `npm run dev`

## Deploy on Vercel

For Google signup/login setup, authorized origins, and release checks, see
[Google sign-in](docs/google-signin.md).

Add `TMDB_KEY` to the project's Vercel environment variables for Production and Preview, then redeploy. The `/api/tmdb` serverless route keeps the key off the client and forwards only validated TMDB API paths.

## Run Mobile In Expo Go

The Expo SDK 54 mobile app lives in [mobile](mobile).

```powershell
cd mobile
npm install
npm run start
```

Open the QR code in Expo Go 54.x. For local LAN testing, the current Metro server URL is usually `exp://<your-computer-ip>:8081`.
