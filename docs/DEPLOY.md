# Deploying Shughuli

## 1. Database + API on Railway
1. New project → add **PostgreSQL**. Add a service from this repo with **root directory `server`** (start command `npm start`, build `npm install`).
2. Add a **Volume** mounted at `/data` for uploads (`UPLOAD_DIR=/data/uploads`).
3. Variables (see `server/.env.example`): `NODE_ENV=production`, `DATABASE_URL` (reference the Postgres plugin), `DATABASE_SSL=true`, `JWT_SECRET` (48+ random chars), `APP_URL` (your Vercel URL), `PUBLIC_URL` (the Railway URL), `CORS_ORIGINS` (your Vercel URL), `UPLOAD_DIR`, `AUTO_MIGRATE=true`, `ADMIN_NAME/PHONE/PASSWORD`.
4. One-off in the Railway shell: `npm run seed` (creates areas, categories, legal/help pages and your admin). **Do not run `seed:dev` in production.**
5. Check `https://<railway-url>/api/health`.

## 2. Frontend on Vercel
Root directory = repo root, framework Vite. Env var `VITE_API_URL=https://<railway-url>`. `vercel.json` already handles SPA routing.

## 3. Go-live checklist
- Sign in as admin → **Settings**: company name, KRA PIN, address, support phone/WhatsApp/email, prices, commissions.
- **Pages**: replace the [bracketed placeholders] in every legal page; get a Kenyan advocate to review privacy, terms and the agreements; register with the ODPC (Data Protection Act 2019).
- **M-Pesa**: create a Daraja app; set `MPESA_MODE=sandbox`, test with the sandbox shortcode; then `production` with your paybill/till, passkey and `MPESA_CALLBACK_SECRET`. The callback URL is `PUBLIC_URL/api/payments/mpesa/callback/<secret>`.
- **SMS**: set `AT_USERNAME`/`AT_API_KEY` (Africa's Talking) so OTP codes are real; set `DEV_OTP_ECHO=false`.
- Replace the OpenStreetMap tile URL and public OSRM routing with a paid provider (Mapbox/Google/Stadia) before heavy traffic.
- Domain, HTTPS, backups of Postgres, and the volume.
- Marketing: `brand/marketing/README.md` has the 2-week launch plan; creatives are in `brand/marketing/`.
