# Shughuli API contract (v1)

Base: `/api`. JSON in/out. Auth: `Authorization: Bearer <jwt>`. Errors: `{ "error": { "code", "message", "fields?" } }`.
Money = integer KES. Times = ISO strings. Rows are camelCase. Phones normalised to `254XXXXXXXXX`.
Each file in `server/src/routes/*.js` exports `default` Router and optional `mount`. Realtime modules live in `server/src/realtime/*.js`.

## Auth (routes/auth.js, mount /auth)
- POST /auth/register {name, phone, password, email?, referral?, consents:[slug]} -> {token, user}
- POST /auth/login {phone, password} -> {token, user}
- POST /auth/otp/request {phone} -> {ok, devCode?}   POST /auth/otp/verify {phone, code} -> {token, user}  (login/verify by OTP)
- POST /auth/password/reset {phone, code, password}
- GET /me -> user   PATCH /me {name, email, avatarUrl, lang}   POST /me/password {current, next}
- POST /me/location {lat, lng, accuracy?}  (only stored if locationConsent) ; PATCH /me/consent {location: bool}
- GET/POST/PATCH/DELETE /me/addresses
- GET /me/notifications, POST /me/notifications/read, POST /me/push {subscription}
user = {id,name,phone,email,roles[],avatarUrl,walletBalance,locationConsent,lang}

## Catalogue (routes/catalog.js)
- GET /config -> public settings (pricing, modes, flags, commission display, support contacts)
- GET /areas, GET /categories
- GET /providers?cat&area&q&lat&lng&sort=near|rating|new&limit&offset -> approved providers (+distanceKm, rating)
- GET /providers/:id (+items grouped), GET /providers/:id/reviews
- GET /search?q -> providers+items
- GET /stations
- POST /quote {catId, mode, from:{lat,lng}, to:{lat,lng}, itemsTotal, rush, laundry?, providerId?} -> price breakdown (server-authoritative)

## Orders (routes/orders.js)
- POST /orders {catId, providerId?, customShop?, pickup, dropoff, mode, lines:[{itemId?,name,qty,price}], extras:[], notes, when, rush, payMethod:'mpesa'|'cash'|'wallet', laundry?:{returnMode:'auto'|'later'|'self', returnTo}} -> order (+ STK push if mpesa)
- GET /orders (mine) ; GET /orders/:id (owner, provider, assigned rider, admin) with events
- POST /orders/:id/cancel ; POST /orders/:id/review {rating, comment}
- POST /orders/:id/return {returnTo} (start laundry return leg)
- Provider: GET /provider/orders, POST /orders/:id/accept|reject|ready  ; Rider: see /rider
Status: placed -> accepted -> (preparing) -> ready -> assigned -> picked_up -> on_the_way -> delivered | cancelled
Handover code verified at delivery: POST /orders/:id/deliver {code}.

## Providers (routes/provider.js, mount /provider)
- POST /provider/apply {type:'shop|laundry|service|rider|mover', ...typed details, docs[]} -> pending provider
- GET /provider/me, PATCH /provider/me (edit/add later), items CRUD /provider/items, hours, status open/closed
- GET /provider/earnings, POST /provider/payouts {amount, method}, GET /provider/payouts
- Posts: POST /provider/posts, go live: POST /live/start /live/:id/end

## Riders (routes/rider.js, mount /rider)
- POST /rider/online {online} ; POST /rider/ping {lat,lng,heading,speed}
- GET /rider/jobs (open nearby) ; POST /rider/jobs/:orderId/accept (first wins; 409 if taken)
- POST /rider/orders/:id/status {status} ; GET /rider/active ; GET /rider/earnings
Socket events: `job:new`, `job:taken`, `order:update`, `rider:pos` {orderId,lat,lng,heading}

## Payments (routes/payments.js)
- POST /payments/mpesa/stk {orderId|walletTopUp} ; POST /payments/mpesa/callback/:secret ; GET /payments/:id
- GET /wallet (balance + ledger), POST /wallet/topup {amount}

## Social (routes/feed.js)
- GET /feed?type&cursor ; POST /posts (provider) ; POST /posts/:id/like ; GET/POST /posts/:id/comments ; POST /posts/:id/report
- POST /upload (multipart, field `file`, ?kind=image|video|doc) -> {url}
- Live: GET /live (active), POST /live/start, POST /live/:id/end, POST /live/:id/message ; socket `live:*`
- POST /follow/:providerId

## Banners (routes/banners.js)
- GET /banners?placement=home|explore|feed ; POST /banners/:id/impression|click

## Pages & support (routes/pages.js, support.js)
- GET /pages, GET /pages/:slug ; POST /consents {slug}
- POST /tickets, GET /tickets, POST /tickets/:id/messages

## Admin (routes/admin/*.js, mount /admin, requireAdmin)
- GET /admin/stats?from&to ; /admin/live-map (users with consent + riders + active orders)
- users: GET/PATCH /admin/users, /admin/users/:id ; providers: GET /admin/providers, POST /admin/providers/:id/approve|reject|suspend
- orders: GET /admin/orders, PATCH /admin/orders/:id ; payments/ledger/payouts: GET + POST /admin/payouts/:id/pay
- reports: GET /admin/reports/{sales,providers,riders,categories}?from&to&format=json|csv
- banners CRUD, posts moderation, tickets, settings GET/PUT, pages CRUD (versioned), audit GET /admin/audit

## Payments & money flow (workstream P)
- Settings groups: `payments` {collection{mode:'platform'|'shop_choice',allowSelfCollect,directCommission,riderMayConfirmDirect}, release{itemsTo:'pickup_confirmed'|'delivery',pickupCheck:'optional'|'either'|'code',requireReceiptCustom}, payout{shop:'instant'|'daily'|'manual',rider:'instant'|'request',dailyHour,minShop,minRider,autoB2c}, display{showCommission,showBreakdown}}, `mpesa` (encrypted; edit only via /admin/payments/mpesa-settings), `costs` {fuelPricePerLitre,kmPerLitre{mode},laborRatePerHour,maintenancePerKm}.
- Public: GET /payments/config ; GET /payments/provider/:id -> {mode:'platform'|'direct', methods[]}
- Provider payment profile: `payment` {collectMode:'platform'|'self', methods:[{type:'paybill',number,account}|{type:'till',number}|{type:'phone',number,name}]} via POST /provider/apply, PATCH /provider/me.
- Orders: fields paymentMode, itemsPaidTo, directItems, directPay{amount,account,methods}, mpesaCode, shopPaymentConfirmedAt, itemsReleasedAt, releasedItems, grandTotal; `pickupCode` (provider/admin only). In direct mode `total` = delivery+fee only.
  POST /orders/:id/direct-paid {mpesaCode ^[A-Z0-9]{10}$} (customer) ; POST /provider/orders/:id/confirm-payment ; POST /rider/orders/:id/confirm-payment (only if riderMayConfirmDirect).
  POST /rider/orders/:id/status picked_up accepts {goodsReceived, code(shop pickup code), actualItemsTotal, receiptUrl}; shop goods money is released to the shop wallet at pickup (itemsTo=pickup_confirmed).
- Rider vehicles: `vehicles:[{id,mode,plate,makeModel,color,licenceNo,insuranceExpiry,capacityKg,photoUrl}]` on apply / PATCH /provider/me; GET/POST/PATCH/DELETE /rider/vehicles ; POST /rider/vehicle {vehicleId} ; POST /rider/online {vehicleId}. providers.vehicle always mirrors the ACTIVE vehicle. orders.vehicle_snap -> order.rider.vehicle.plate.
- Rider pay: POST /rider/payouts/request {amount?}; GET /rider/earnings adds available/held/payoutMode/minPayout/payouts.
- Admin: GET/PUT /admin/payments/mpesa-settings (masked), POST /admin/payments/mpesa/test-connection, POST /admin/payments/mpesa/test-stk {phone?}, GET /admin/payments/mpesa/test-stk/:id, GET /admin/payments/summary, GET /admin/reports/rider-ops(?format=csv), POST /admin/payouts/run-daily, POST /admin/payouts/:id/pay {mpesaRef | b2c:true} (wallet is debited when a payout completes). Webhooks: POST /payments/mpesa/b2c/result|timeout/:secret.

## Marketing, promotions, live, media (agent M)
- **Live ICE**: `GET /live/ice` -> `{iceServers:[{urls:[stun..]},{urls:[turn..],username,credential}]}` from settings group `live` (`stunUrls`, `turnUrls`, `turnUsername`, `turnCredential`; default Google STUN). Real mobile networks need TURN. Viewer component (src/pages/Live.jsx, customer-owned) still hard-codes Google STUN: it should fetch `/live/ice`.
- **WebRTC signalling** (realtime/live.js): viewer `live:join` then `live:offer {id, sdp}` (recvonly); host answers `live:answer {id, to: viewerSocketId, sdp}`; both trickle `live:ice` (viewer -> host; host must pass `to`). New server event `live:host-joined {id}` when the host (re)joins. Host page: src/partner/GoLive.jsx.
- **Item media**: `provider_items.media` jsonb, max 6: `[{type:'image'|'gif'|'video', url, poster|null}]`. `PUT /marketing/items/:id/media {media:[...]}` (owner only). `GET /providers/:id` items now include `media` (array, may be empty); `imageUrl` is unchanged. `GET /provider/items` returns it too.
- **Shop kit**: `GET /marketing/shop-kit` -> `{provider:{id,name,logoUrl,phone,status}, topItems:[{name,price,unit}], link:'/p/<id>?ref=shop'}`.
- **Promotions (shops)**: `GET /promos/prices` -> `{prices:{home_hero,home_mid,explore,feed,featured}, minDays, maxDays, enabled, walletBalance}` (settings `marketing.adPrices`, KES/day). `GET /promos` (mine, with impressions/clicks), `POST /promos {kind:'banner'|'featured', placement:'home_hero|home_mid|explore|feed', title, subtitle?, imageUrl?, ctaLabel?, itemId? (featured), days}` debits the wallet (ledger kind `promotion`); not enough money -> **402** `{error:{code:'insufficient_funds', fields:{total,balance,shortfall,topupUrl:'/wallet'}}}`. `POST /promos/:id/cancel` (pending only, refunds).
- **Promotions (admin)**: `GET /admin/promos?status=`, `POST /admin/promos/:id/approve {startsAt?, days?}` (creates an `active` row in `banners` with starts_at/ends_at and provider_id; featured also sets `provider_items.featured`, cleared lazily after the end date), `POST /admin/promos/:id/reject {reason}` (refunds, notifies), `POST /admin/promos` (free promo, no payment). Banner stats come from `banner_stats` (`POST /banners/:id/impression|click`). Banner `link_url` defaults to `/p/<providerId>[?item=<itemId>]`.
- **Marketing opt-in**: `POST /auth/register` accepts `marketing:{optIn:boolean, channels?:{push,sms,whatsapp,email}}` (legacy `marketingOptIn:boolean` still accepted). Opted in with no `channels` = all channels. `PATCH /me/consent` accepts `{location?:boolean, marketing?:{optIn, channels?}}` (at least one key). The user object now has `marketingOptIn`, `marketingChannels:{push,sms,whatsapp,email}`, `marketingConsentAt`. Each choice also inserts a `consents` row (`doc_slug` `marketing-optin|marketing-optout`, `source`, `meta.channels`, ip).
- **Broadcasts (admin)**: `GET /admin/broadcasts/audience?channel=inapp|push|sms&areaId&role=customer|provider|rider&activeDays` -> `{total, optedIn, excluded}`; `POST /admin/broadcasts {title, body, channel, segment:{areaId,role,activeDays}}` sends only to opted-in users for that channel (inapp and push use the `push` flag); SMS gets the footer ` Reply STOP to opt out.`; `GET /admin/broadcasts` history. Transactional notifications never go through this path. Audit action `broadcast.send`.
- **Settings**: new groups `live`, `marketing`; `app` gained `company.legalName, supportHours, smsSenderId, defaultLanguage, currency, termsVersion, privacyVersion, social{website,facebook,instagram,tiktok,x,youtube}, maintenance{enabled,message}, referralReward`. `GET /config` exposes `app` (so the customer app can show `app.maintenance` when enabled). Server validation: phones digits with optional `+` (9-15), email, https URLs, KRA PIN `A000000000A`, SMS sender id (<=11 alphanumerics), numbers must be JSON numbers. Delivery modes are added/removed through `PUT /admin/settings {modes:{key:{...}|null}}`.
- Help page `marketing-messages` and a privacy-policy note are seeded (server/seed/pages/marketing-messages.md, migration 060).
