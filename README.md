# Shughuli — Every errand in Nakuru, sorted

Errands/delivery PWA for Nakuru. Monorepo: `/` React + Vite PWA (Vercel), `/server` Node + Express + Postgres + Socket.IO (Railway).

## STATUS
| Part | State |
|---|---|
| Backend API: auth + OTP, catalogue, orders + state machine, provider/rider apply & approval, rider jobs + GPS pings, M-Pesa Daraja (mock tested; sandbox/production NOT yet tested), wallet/ledger/payouts, feed, comments, likes, banners, live + WebRTC signalling, tickets, pages CMS, admin APIs, audit log | Built, automated tests pass on real Postgres |
| Customer app (`/`): browse, search, provider pages, order wizard (named shop, priced items + extras, laundry return trip), server-side pricing, M-Pesa/wallet/cash, live tracking with moving rider, rating, wallet, feed, live viewer, notifications, profile, help/legal pages | Built, order → delivery → rating tested in a browser |
| Partner app (`/partner`): apply as shop/laundry/service/mover/rider, status + edit later, provider console (orders, items, posts, earnings/payouts, go live, reviews, stats), rider console (online + GPS, jobs board, navigation with route/maneuver banner, earnings) | Built, main flows tested |
| Admin console (`/admin`): dashboard, live map of consented users/riders, provider approvals, users, orders, payments/payouts, reports + CSV, banners, moderation, tickets, settings, pages CMS with versions, audit logs | Built, main flows tested |
| Brand (logo, icons, ads, flyer, launch plan) and 13 help/legal drafts | Done; legal text needs advocate review |

### v0.5 changes
- Fixed the broken desktop layout (skip-link was occupying the grid column), ~30 missing CSS rules (images, banners, feed, toasts, live, notifications), 2px horizontal overflow on phones.
- Vehicle selection: every vehicle is shown; those that cannot cover the distance are greyed out ("Only up to X km"); the best valid one is auto-selected; trips beyond the maximum range (150 km) show a clear message. GPS jitter no longer floods the quote endpoint; the location endpoint accepts coarse desktop/IP accuracy.
- New: top products + new arrivals rails on Home, provider review replies, provider own-posts endpoint, one-call bulk item import, admin "Featured products" page.

- Admins now land in `/admin` after sign-in; admin/partner links appear in the customer app (sidebar + Me); notifications open the right page (e.g. new application → admin provider review). Rider/provider approval verified end to end (apply → admin approve → rider goes online). Foreign-key errors now return 422 instead of 500.

### Known gaps (honest list)
- Real M-Pesa, SMS and web-push are written but **untested** (need your credentials).
- Turn-by-turn routing uses the public OSRM server (not for heavy production); maneuver banner was only tested with a mocked route; auto-reroute, WebRTC viewer <-> host and voice guidance were not exercised end to end.
- Laundry weighing / bill adjustment at intake is not implemented.
- Delivery modes can be edited but not added/removed in the admin UI.
- Map tiles and sample photos could not load in the build sandbox; check them on a normal connection.

## Run locally
See `docs/DEV.md`. Short version:
```bash
cd server && npm i && npm run db:dev          # local Postgres on :54329 (or use your own DATABASE_URL)
cp .env.example .env && npm run migrate && npm run seed:dev && npm run dev   # API :4000
cd .. && npm i && npm run dev                 # PWA :5173, proxies /api to the API
```
Dev logins are in `docs/DEV.md` (admin from `ADMIN_PHONE` / `ADMIN_PASSWORD`).

## Deploy
Server on Railway (Postgres plugin, volume at `UPLOAD_DIR`), env vars from `server/.env.example`. Frontend on Vercel with `VITE_API_URL` = the Railway URL. Set `MPESA_MODE=sandbox` then `production` once Daraja credentials are ready.

## Honest limits
- M-Pesa real calls, SMS (Africa's Talking) and push are written but untested here.
- Live streaming is WebRTC peer-to-peer (small audiences) or an external embed URL.
- OSRM public servers are for development; use a paid routing provider in production.
- Prisma was replaced by plain `pg` + SQL migrations (Prisma binaries were blocked in the build sandbox).

## v0.7 — "small upgrade" batch
- **Money flow**: shops save paybill/till/phone; admin chooses escrow (platform collects, shop paid at rider pickup, custom-shop budget + receipt + reimbursement) or shop-choice direct mode (customer pays shop; platform charges delivery + service fee only). Riders can request pay; payouts debit wallets; B2C (mock) supported. Admin → Settings → Payments holds encrypted M-Pesa credentials with Test connection / KES 1 test STK. See `docs/API.md` "Payments & money flow".
- **Riders**: multiple vehicles + plates, pick active vehicle when going online; plate shown to customer. Admin "Rider ops & costs" report (fuel, labour, maintenance, margin, CSV).
- **Customer**: real road routes (`/route`, OSRM with fallback), fee by road distance + items + vehicle with per-vehicle table and recommendation, speed-based two-phase ETA, ~109 Nakuru places picker, richer saved addresses, new categories (Fashion, Tech & electronics, Business errands), sticky condensing top bar, back navigation in Help/legal, animations, full-screen map, swipeable `/how-it-works`.
- **Marketing/live**: fixed live camera (host answers viewer offers; STUN/TURN via settings), Marketing Studio (poster, flyer, card, sticker, status, social, tent card with QR; admin + shops), paid shop promotions with admin approval, item media (images/GIF/video), marketing opt-in at sign-up + Me → Offers, broadcasts respect opt-in, stricter admin forms, more settings.
- **Not verified**: real M-Pesa (STK/B2C), SMS (incl. STOP replies), push, real OSRM/Nominatim, TURN on mobile networks, print dialog, B2B company accounts (roadmap), laundry weighing.
