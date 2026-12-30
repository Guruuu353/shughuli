# Upgrade notes

## To run it
1. `npm install` in the project root and in `server/`.
2. `cd server && npm run migrate` (applies `070_upgrade.sql` and `080_push.sql`), then `npm run seed` for the new errand types and map places.
3. Build the app with `npm run build`.

## Before going live
- Fingerprint sign-in needs HTTPS, and `APP_URL` / `CORS_ORIGINS` set to your site address.
- Phone notifications need HTTPS. Keys are created automatically and kept in the database (or set `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`). The server must be able to reach the browser push services.
- M-Pesa, SMS and TURN (for live video on mobile data) still need your own credentials.
- Petrol station and fast-food pins are approximate. Verify them on the ground.

## Behaviour to know
- Riders can accept a job only within 1 km of pickup (3 km for heavy vehicles). After 5 minutes unclaimed it widens to 5 km. Change it in Admin > Settings > Orders.
- Rider location updates only while the rider app is open.
- The new delivery prices (short-hop discount, extra-stop fee, rush-hour surcharge) are starting values. Check them in Admin > Settings > Pricing.
- Rotating from the map button works on Android browsers; on iPhone turn the phone.

## Update: 30 December 2026
- Deploy both halves: the API (it runs `090_social_points.sql` by itself on start) and the web app.
- Uploaded pictures and documents are now also kept in the database, so a redeploy no longer loses them. Videos are not: keep a volume at `UPLOAD_DIR` for those.
- Pictures that were already lost have to be uploaded again (Partner > Items > Edit > Photo).
- Shughuli Points are added in Admin > Shughuli Points.
- Android's bottom bar colour comes from the installed app's manifest: remove the app from the home screen and add it again to see the change.
