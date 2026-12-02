# Shughuli — Competitor & Gap Analysis (Kenya / Nakuru)

_Prepared 23 Nov 2026 from public sources. I could not install or place orders on these apps, so feature lists come from their own launch coverage and app-store text. **Before pitching, spend one afternoon placing a real order on each in Nakuru** and fill in the "verify" column below._

## 1. Who already does part of this

| Player | What they do | Where they are | What they don't do (our opening) |
|---|---|---|---|
| **Errand App** (launched Aug 2025) | General errands: shopping, parcel delivery, bill payments, essentials pickup. Runners on foot, bicycle, motorbike, tuk-tuk, mkokoteni. Live tracking, in-app payments, ratings, vetted runners. | Nairobi first. **Expansion plans name Nakuru**, Kisumu, Mombasa, Eldoret — the closest direct threat. | No sign of specialist verticals (building materials, farm inputs, laundry with vendors), no provider-growth tooling, no social feed/live selling, no physical pickup points (from launch coverage). |
| **Pickup Mtaani** | E-commerce parcel delivery for SMEs via 150+ agent shops, doorstep and "errand" options, M-Pesa pay, wallet. | Nairobi-centred, expanding | Business-to-customer parcels, not everyday household errands; no service marketplace. |
| **Glovo / Uber Eats / Bolt Food** | Food, groceries, pharmacy, convenience. Uber Eats lists Nakuru among its towns; Glovo claims 6,000+ merchants across 12 Kenyan towns (per BusinessRadar, Oct 2026). Jumia Food shut down in Dec 2023. | Nairobi + major towns | Only goods from partnered merchants. Won't queue at KRA, move house, buy cement, or collect laundry. Commissions are high for small merchants. |
| **Laundry apps** (Kisafi 2016, Mr Jeff 2018) | Pickup/drop laundry, app booking, subscriptions | Nairobi | Single-vertical; Kisafi-style startups launched years ago and I could not confirm they still operate. Nothing in Nakuru found. |
| **Home-help apps** (Gwiji / "Mama Fua" apps) | Book cleaners; Gwiji relaunched Sept 2024, prices from ~KES 1,000 | Nairobi / Eldoret | Only cleaning. |
| **Agri platforms** (Apollo Agriculture, Twiga Foods, DigiFarm, Farmers Pride, Sidai) | Inputs + credit + insurance (Apollo began in **Nakuru**; farmers pay a 10% deposit), B2B produce supply, advisory | Rural / B2B | Not consumer errands. No same-day town delivery, no live selling, no link to everyday needs. |
| **Informal market** (Fiverr gigs, WhatsApp groups, boda stages, mama fuas) | Runners will do almost anything | Everywhere | No trust layer, no tracking, no price transparency, no payment protection. **This is the real competitor in Nakuru.** |

## 2. What nobody combines (our wedge)

1. **One app for the whole town**: errands + local services + building + farming. Competitors each own one slice.
2. **Nakuru's economy**: agriculture and construction are core. Farm inputs, produce and building materials by pickup truck/mkokoteni are barely served.
3. **Provider growth ladder**: tiers, commission that drops as you grow, add-staff, verified badge, payouts. Most apps treat providers as disposable labour.
4. **Feed + Live selling**: providers post offers, videos and go live (Wakulima prices, car-wash demo). Customers order from the stream. None of the above do this.
5. **Shughuli Points**: partner shops/yards for drop-off, lockers, M-Pesa top-ups. Pickup Mtaani proves the agent model works; we extend it to laundry, farm inputs, produce.
6. **Trust mechanics**: 4-digit handover code, receipt photo, held item budget with refund of the unused part, verified providers.
7. **Local-first UX**: Kiswahili, cash-on-delivery, M-Pesa STK, works on cheap phones (PWA), WhatsApp contact.

## 3. Risks

- **Errand App entering Nakuru** with funding and a head start. Mitigation: win Nakuru supply early (providers, Points), own verticals they ignore.
- **Chicken-and-egg**: launch one dense zone (CBD, Milimani, Section 58, Naka, Free Area) with ~30 providers before expanding.
- **Thin margins on small errands**: price the minimum fee carefully, push higher-value baskets (building, farm, moving), subscriptions for businesses.
- **Rider safety/fraud**: ID checks, handover PIN, insurance partner, cash limits.
- **Data accuracy**: seed coordinates and prices in the demo are approximate; replace with real onboarding data.

## 4. How the demo answers the gaps

| Gap | Demo feature |
|---|---|
| All errand types | 20 categories on Home (laundry → farming → building → moving) |
| Right vehicle for the job | 7 modes from on-foot to canter lorry, auto-filtered by distance |
| Trust | Handover code, verified ticks, held item budget, ratings |
| Live tracking | `/track/:id` with moving runner on map, ETA, 5-step timeline |
| Stations | `/stations` map of 9 Shughuli Points |
| Explore | search, category chips, sort, list/map |
| Feed + live video | `/feed` with Live, Videos, Offers, Tips + player + Go Live |
| Provider growth | `/hub` earnings, tiers/commission, checklist, go live |
| Local payments | M-Pesa STK flow (simulated), wallet, cash on delivery |
| Language | English / Kiswahili toggle |

## Sources
- [Errand App debuts to revolutionise deliveries in Kenya — The Standard](https://www.standardmedia.co.ke/business/article/2001526428/errand-app-debuts-to-revolutionise-deliveries-in-kenya)
- [Errand App officially launches — Capital Business](https://www.capitalfm.co.ke/business/2025/08/errand-app-officially-launches-to-revolutionize-last-mile-services/)
- [Errand App launches Kenya — Tech-ish](https://tech-ish.com/2025/08/08/errand-app-launches-kenya/)
- [Pickup Mtaani — App Store](https://apps.apple.com/ke/app/pickup-mtaani/id6448919500) · [Pick-Up Mtaani — Vodafone](https://vodafone.com/news/digital-society/pick-up-mtaani)
- [Food delivery companies in Nairobi — BusinessRadar](https://businessradar.co.ke/?p=10478)
- [Bolt enters grocery delivery — TechCabal](https://techcabal.com/?p=150364)
- [Kisafi — TechMoran](https://techmoran.com/?p=48834) · [Mr Jeff — Nairobi News](https://nairobinews.nation.africa/uber-of-laundry-online-laundry-store-mr-jeff-to-open-32-stores-in-kenya/)
- [Mama Fua app (Gwiji) — The Standard](https://standardmedia.co.ke/sports/amp/enterprise/2001503826/www.digger.co.ke)
- [Apollo Agriculture — AgFunder News](https://agfundernews.com/in-kenya-apollo-agriculture-is-building-a-pathway-to-commercial-farming) · [Twiga Foods — GSMA](https://www.gsma.com/subsaharanafrica/meet-our-portfolio-start-ups-twiga-foods-kenya) · [DigiFarm — WEF](https://www.weforum.org/stories/industries-in-depth/kenyan-farmers-tap-apps-to-ride-out-covid-19-and-climate-storm/)
