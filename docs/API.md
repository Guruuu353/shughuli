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
