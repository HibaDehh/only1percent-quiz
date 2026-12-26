# Only 1% Get This — TikTok quiz autopilot (free)

Twice a day, at 12:00 and 18:00 UTC (13:00 and 19:00 Casablanca), GitHub Actions:
1. picks the next quiz from `quizzes.json` (30 quizzes, rotating),
2. renders a 1080x1920 MP4 (Chromium overlays + Piper voice + ffmpeg, AI backgrounds from Pollinations with gradient fallback),
3. uploads it to the `videos` release (keeps the last 14),
4. posts it to TikTok through Zernio.

## Setup
Settings → Secrets and variables → Actions → New repository secret:
- `ZERNIO_API_KEY` — your Zernio API key (just the key, no "Bearer")
- `ZERNIO_ACCOUNT_ID` — your Zernio TikTok account id

## Run it now
Actions → Daily TikTok quiz → Run workflow (tick "dry run" to render without posting).

Add quizzes by appending to `quizzes.json` (same format).

## Optional: real photo backgrounds
Create a free key at https://pixabay.com/api/docs/ and add it as the secret `PIXABAY_API_KEY` (or a Pexels key as `PEXELS_API_KEY`).
Without it, videos use colourful gradient backgrounds.
