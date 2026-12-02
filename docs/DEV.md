# Local development

## 1. Database (Postgres on port 54329)
Either run the embedded Postgres (no install needed):

    cd server && npm install && npm run db:dev      # keeps running; data in server/.pgdata, user postgres / pw
    # on a root-only machine: /opt/pgrun/up.sh

Fresh dev database:

    PGPASSWORD=pw psql -h localhost -p 54329 -U postgres -c 'drop database if exists shughuli_dev' -c 'create database shughuli_dev'

## 2. Migrate and seed sample data

    cd server
    export DATABASE_URL=postgresql://postgres:pw@localhost:54329/shughuli_dev
    export ADMIN_PHONE=0700000001 ADMIN_PASSWORD='Admin#12345'
    npm run migrate
    npm run seed:dev        # runs seed/run.js (categories, areas, pages, admin) then the sample data

`seed:dev` is idempotent: re-run it any time (users and providers are upserted, other rows use deterministic ids,
historical orders are written only once). It refuses to run when NODE_ENV=production.
It creates: 2 customers, 2 riders, 11 approved providers (laundry x3, grocery/supermarket x2, hardware, farm inputs,
gas and water, pharmacy, cleaning/fundi, mover) plus 1 pending application, price lists, hours, ratings, reviews,
posts with likes/comments, 2 banners, 2 stations, 6 delivered orders over the last 14 days (events, payments,
ledger), a pending payout request and 1 open support ticket.

## 3. API

    cd server && PORT=4014 npm run dev     # or: npm start
    curl localhost:4014/api/providers
    curl 'localhost:4014/api/banners?placement=home'

## 4. Frontend (repo root)

    npm install && npm run dev             # Vite dev server; point it at the API (see vite.config.js / VITE_API_URL)

## 5. Test accounts
All sample users use password `Pass#1234`; the admin uses `ADMIN_PASSWORD`.

| Phone | Role | Notes |
|---|---|---|
| 0700000001 | admin | password `Admin#12345` (from env) |
| 0711000001 | customer | "Wanjiru", Milimani |
| 0711000002 | customer | Kamau Mwangi, Section 58 |
| 0722000001 | rider | online, last seen in Nakuru CBD, location consent on |
| 0722000002 | rider | offline |
| 0733000001 | provider owner | Maridadi Laundry & Dry Cleaners |
| 0733000002 | provider owner | Fresh Press Laundromat |
| 0733000003 | provider owner | Rift Valley Suds & Press |
| 0733000004 | provider owner | Nakuru Fresh Supermarket |
| 0733000005 | provider owner | Mama Wambui Fresh Grocers |
| 0733000006 | provider owner | Kariuki Hardware & Paints |
| 0733000007 | provider owner | Bahati Agrovet & Seeds |
| 0733000008 | provider owner | Lanet Gas & Water Depot |
| 0733000009 | provider owner | Afya Bora Pharmacy |
| 0733000010 | provider owner | Sparkle & Fix Home Services |
| 0733000011 | provider owner | Nakuru Movers Express |
| 0733000012 | provider owner | Kiamunyi Grill & Takeaway, PENDING (approve it from the admin console) |
