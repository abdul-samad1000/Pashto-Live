# Pashto Live

Live Pashto speech → Roman Urdu / English. Chunked audio (4.5 s) → Groq Whisper large-v3 (language=ps) → Groq Llama 3.3 70B with the last few lines as context.

## Run locally
1. Install Node 18+. Get a free key at https://console.groq.com/keys
2. `cp .env.example .env` and paste the key
3. `npm install && npm start` → http://localhost:3000 (desktop mic works on localhost)

## Deploy free (Render.com)
1. Push this folder to a GitHub repo.
2. Render → New → Web Service → connect repo. Build: `npm install`, Start: `npm start`, Free plan.
3. Environment: add GROQ_API_KEY (and ACCESS_CODE so only you can use it).
4. Open the https:// URL on your iPhone. (Free instances sleep after idle; first load takes ~30 s.)

## iPhone
Open the https URL in Safari → Allow microphone → Share → Add to Home Screen.
Keep the screen on and the app in front. Locking the phone or switching apps stops listening (iOS limit; the app re-requests the mic when you return).
