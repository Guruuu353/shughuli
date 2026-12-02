# Shughuli — Roadmap & Build Plan

## Phase 0 — Demo (this repo, done)
React/Vite PWA, seed data, simulated M-Pesa and tracking. Purpose: win the client and validate flows.

## Phase 1 — Real MVP PWA (4–6 weeks)
- **Auth**: phone OTP (Africa's Talking or Twilio), JWT.
- **Backend**: Node/Express + Prisma + PostgreSQL on Railway (`server/prisma/schema.prisma` is ready). Replace seed data with DB.
- **Payments**: Daraja STK push + callback (code in `server/index.js`), wallet ledger, refunds of unused item budget. Test in the sandbox, then go-live with the client's Paybill/Till.
- **Realtime**: Socket.IO rooms per order; rider app (same PWA, rider role) pings GPS every 5–10s.
- **Maps**: swap OSM tiles for Mapbox or Google; Places autocomplete for real addresses; Google Directions for true road ETA.
- **Provider onboarding**: signup, ID + business docs upload, admin approval, category/price setup.
- **Admin dashboard**: orders, disputes, providers, payouts, pricing config.
- **Notifications**: SMS (Africa's Talking) + Web Push + WhatsApp templates.

## Phase 2 — Growth features (6–10 weeks after launch)
- Feed with real video upload and live streaming (Cloudflare Stream or Mux).
- Shughuli Points: partner onboarding, parcel scan-in/out, lockers, cash-in.
- Provider tiers: automated upgrade rules, staff accounts, analytics, invoices, boosted listings.
- Subscriptions for businesses (weekly runs, bulk laundry), loyalty points, referral codes.
- Quotes for building/farm (supplier price lists, bulk pricing).
- USSD / WhatsApp ordering for feature phones.

## Phase 3 — Native apps
Wrap the PWA with **Capacitor** for Android and iOS (reuse 90%+ of code), add native push, background GPS for riders. Publish to Play Store first (KES-friendly, faster review), App Store after.

## Phase 4 — Scale
Eldoret, Naivasha, Kisumu, Mombasa. Insurance partner, credit for providers (working-capital advances against order history), B2B API for retailers.

## Business model (tune with the client)
- Customer service fee (6% of delivery, in demo config)
- Provider commission by tier: Starter 15% / Pro 10% / Business 7%
- Subscriptions (providers: Business tier; customers: free delivery bundle)
- Featured listings, live-selling promotion, station partner fees
- Float on wallet balances (check CBK/PSP rules before holding customer money)

## Compliance checklist (Kenya)
- Data Protection Act 2019: register as data controller/processor with the ODPC.
- Consumer protection and clear terms of service/refund policy.
- Rider/driver licensing and insurance, NTSA rules for commercial vehicles.
- Holding customer funds may require a payment service provider licence — use M-Pesa direct settlement or a licensed PSP until the client has one. Confirm with a lawyer.

## Suggested stack
Frontend React + Vite (Vercel) · Backend Node/Express/Prisma/PostgreSQL (Railway) · Realtime Socket.IO · Maps Mapbox/Google · Video Cloudflare Stream · SMS Africa's Talking · Payments Safaricom Daraja · Monitoring Sentry + PostHog.
