// UI copy per errand category (titles, hints). Which categories exist, and their flow type, come from GET /categories.
const D = { placeTitle: 'Choose a place', placeHint: 'Pick one below or type your own.', itemsTitle: 'What do you need?', itemsHint: 'Add items with your best price guess. The runner confirms at the shop.', itemsLabel: 'Items (estimate)', placeNoun: 'place', meLabel: 'Deliver to', ph: 'Describe what you need', subs: true, hint: '' }
const C = {
  laundry: { placeTitle: 'Choose your laundry', placeHint: 'Pick the laundry you trust, or type your own.', itemsTitle: 'What are we washing?', itemsHint: 'Pick services and quantities. Weights are estimated; the laundry confirms on receipt.', itemsLabel: 'Laundry bill', placeNoun: 'laundry', meLabel: 'Collect clothes from', ph: 'e.g. 2 bags (~8kg), 1 duvet, 3 shirts to iron', hint: 'Wash & fold, ironing, duvets, suits.', subs: false, laundry: true },
  groceries: { placeTitle: 'Choose a store', placeHint: 'Your supermarket, your mama mboga, anywhere.', itemsTitle: 'Build your basket', placeNoun: 'store', ph: 'Brand preferences, ripeness, anything not on the list', hint: 'Supermarkets and fresh grocers.' },
  shopping: { placeTitle: 'Which shop?', placeNoun: 'shop', itemsTitle: 'What should we buy?', ph: 'Describe what to buy, size, colour, brand', hint: 'Anything from any shop or stall in town.' },
  building: { placeTitle: 'Choose a supplier or yard', placeNoun: 'supplier', itemsTitle: 'Materials list', meLabel: 'Deliver to site', ph: 'Site details, offloading help, preferred brand', hint: 'Cement, ballast, sand, blocks, mabati, timber.' },
  hardware: { placeTitle: 'Choose a hardware shop', placeNoun: 'shop', ph: 'Sizes, brands, quantities', hint: 'Pipes, wiring, paint, tools, locks, bulbs.' },
  farminputs: { placeTitle: 'Choose an agrovet', placeNoun: 'agrovet', itemsTitle: 'Farm inputs list', meLabel: 'Deliver to farm', ph: 'Variety, brand, crop or animal type', hint: 'Seed, fertiliser, feeds, vet supplies.' },
  produce: { placeTitle: 'Choose a market or farm', placeNoun: 'market', ph: 'Ripeness, size, sorting instructions', hint: 'Fresh from the source.' },
  gaswater: { placeTitle: 'Choose a refill station', placeNoun: 'station', itemsTitle: 'Gas & water', ph: 'Cylinder brand (Total, K-Gas, Afrigas…)', subs: false, hint: 'Gas swaps, bottled and bulk water.' },
  pharmacy: { placeTitle: 'Choose a pharmacy', placeHint: 'Licensed pharmacies only. Prescription medicines need a valid prescription.', placeNoun: 'pharmacy', ph: 'Medicine names, strength, prescription details', hint: 'Prescriptions and over-the-counter.' },
  food: { placeTitle: 'Choose a restaurant', placeNoun: 'restaurant', itemsTitle: 'Pick your meal', ph: 'Spice level, no onions, extra kachumbari…', subs: false, hint: 'Hotels, nyama choma, takeaways.' },
  gifts: { placeTitle: 'Choose a bakery or florist', placeNoun: 'bakery or florist', itemsTitle: 'Choose cakes & gifts', ph: 'Message on card, name on cake, colours', hint: 'Cakes, flowers, hampers.' },
  bills: { placeTitle: 'Who are you paying?', placeHint: 'Type the payee. Your runner pays and sends the receipt photo.', itemsTitle: 'What are we paying?', itemsHint: 'Add each payment with the amount. Unused money is refunded.', itemsLabel: 'Payments', placeNoun: 'payee', meLabel: 'Collect cash / details from', ph: 'Account / meter / admission numbers', suggest: ['KPLC tokens', 'Water bill', 'School fees', 'Rent', 'DStv / Zuku', 'Airtime / data'], subs: false, hint: 'KPLC, water, school fees, rent.' },
  govt: { placeTitle: 'Which office?', placeHint: 'We queue so you do not have to.', itemsTitle: 'What do you need done?', itemsHint: 'Add the service and any fees paid on your behalf.', itemsLabel: 'Service & fees', placeNoun: 'office', meLabel: 'Meet runner at', ph: 'Documents needed, reference numbers', suggest: ['Queue for you (per hour)', 'Submit / collect documents', 'KRA / eCitizen payment', 'NTSA fees'], subs: false, hint: 'KRA, NTSA, eCitizen, Huduma.' },
  parcels: { placeTitle: 'Where is it going?', placeHint: 'Pick-up and drop-off can be any area or a Shughuli Point.', itemsTitle: 'Describe the parcel', itemsHint: 'Add the size and any extras in the notes.', itemsLabel: 'Parcel options', fromLabel: 'Pick up from', toLabel: 'Deliver to', ph: 'What are we sending? Fragile? Recipient name & phone', subs: false, hint: 'Same-day parcels and documents.' },
  moving: { placeTitle: 'Where are you moving?', placeHint: 'We pick the right vehicle for the distance.', itemsTitle: 'What are we moving?', itemsLabel: 'Moving extras', fromLabel: 'Move from', toLabel: 'Move to', ph: 'Bedrooms, big items, floors / stairs, access', suggest: ['Loaders', 'Packing boxes (set of 10)', 'Dismantle & assemble furniture'], subs: false, hint: 'House moves, lorries and loaders.' },
  school: { placeTitle: 'Where is it going?', placeHint: 'Handover goes only to the person you name.', itemsTitle: 'What is this run for?', itemsLabel: 'School run', fromLabel: 'Pick up from', toLabel: 'Drop at (school)', ph: 'Child’s name & class, who collects, items', suggest: ['Uniform item', 'School fees / levy', 'Lunch / snack'], subs: false, hint: 'Forgotten lunch/books, uniforms.' },
  anything: { placeTitle: 'Where should we go?', placeHint: 'Tell us the route and we will quote you.', itemsTitle: 'Describe the errand', itemsLabel: 'Errand items', fromLabel: 'Start at', toLabel: 'Finish at', ph: 'Describe the errand in detail', subs: false, hint: 'Tell us and a runner will do it.' },
  fashion: { placeTitle: 'Choose a boutique, tailor or shoe shop', placeHint: 'Boutiques, tailors, shoes and thrift. Bought something new? Send it to laundry next.', itemsTitle: 'What are we getting?', itemsHint: 'Describe each piece. Sizes and colours go in the notes.', itemsLabel: 'Clothing (estimate)', placeNoun: 'boutique or tailor', ph: 'Size, colour, brand, tailor measurements', hint: 'Boutiques, tailors, shoes, thrift.' },
  tech: { placeTitle: 'Choose a shop or repair centre', placeHint: 'Phones, laptops and accessories. For repairs we collect your device and bring it back.', itemsTitle: 'What do you need?', itemsHint: 'Model numbers help us get the right one. For repairs add the fault in notes.', itemsLabel: 'Tech (estimate)', placeNoun: 'tech shop', ph: 'Model, storage, colour, fault description', suggest: ['Repair pick-up and return', 'Phone charger', 'Screen protector'], hint: 'Phones, laptops, accessories, repairs.' },
  business: { placeTitle: 'Where is the run going?', placeHint: 'Bank, KRA, county office or supplier. Every receipt is invoice-ready.', itemsTitle: 'What is the business run?', itemsHint: 'Add each task and any fees paid on the company’s behalf. Unused money is refunded.', itemsLabel: 'Tasks & fees', placeNoun: 'office or supplier', meLabel: 'Collect from (your office)', ph: 'Company name for the receipt, KRA PIN, reference numbers', suggest: ['Bank deposit run', 'KRA submission', 'County permit fees', 'Document delivery', 'Office supplies'], subs: false, invoice: true, hint: 'Documents, procurement, bank/KRA/county runs.' },
  fastfood: { placeTitle: 'Choose a fast food place', placeNoun: 'outlet', itemsTitle: 'Your order', ph: 'No mayo, extra chilli, sauces…', subs: false, hint: 'Burgers, pizza, chicken and chips.' },
  petrol: { placeTitle: 'Choose a petrol station', placeHint: 'Fuel is only carried in approved containers.', placeNoun: 'station', itemsTitle: 'What do you need?', ph: 'Where the car is, number plate, fuel type', subs: false, hint: 'Fuel, lubricants, station shop.' },
  butchery: { placeTitle: 'Choose a butchery or fishmonger', placeNoun: 'butchery', itemsTitle: 'What cuts?', ph: 'How you want it cut, bones or boneless', hint: 'Meat and fish, cut your way.' },
  printing: { placeTitle: 'Choose a cyber or stationer', placeNoun: 'shop', itemsTitle: 'What should we print or buy?', ph: 'Pages, colour or black, where to get the file', subs: false, hint: 'Print, bind, stationery.' },
  pickdrop: { placeTitle: 'Where from, and where to?', placeHint: 'We collect from one place and hand over at the other.', itemsTitle: 'What are we carrying?', itemsLabel: 'Options', fromLabel: 'Pick up from', toLabel: 'Drop off at', ph: 'What it is, who hands it over, who receives it and their number', subs: false, hint: 'Keys, documents, bags, anything.' },
  salon: { placeTitle: 'Choose a stylist or barber', placeHint: 'They travel to you.', itemsTitle: 'Choose services', itemsLabel: 'Services', placeNoun: 'stylist', meLabel: 'Where should they come?', ph: 'Style, hair length, preferences', subs: false, hint: 'Braids, barber, nails at home.' },
  mechanic: { placeTitle: 'Choose a mechanic', placeHint: 'Parts are agreed before fitting.', itemsTitle: 'What is wrong?', itemsLabel: 'Services', placeNoun: 'mechanic', meLabel: 'Where is the vehicle?', ph: 'Make, model, plate, what happened', subs: false, hint: 'Breakdowns, punctures, service.' },
  cleaning: { placeTitle: 'Choose a cleaning team', placeHint: 'They travel to you.', itemsTitle: 'What needs cleaning?', itemsHint: 'Pick the packages that fit.', itemsLabel: 'Services', placeNoun: 'team', meLabel: 'Where should they come?', ph: 'Access, pets, special instructions', subs: false, hint: 'Home and office cleaning.' },
  fundi: { placeTitle: 'Choose a fundi crew', placeHint: 'Price agreed before work.', itemsTitle: 'What needs fixing?', itemsHint: 'Pick the closest job type; the fundi confirms on site.', itemsLabel: 'Services', placeNoun: 'crew', meLabel: 'Where should they come?', ph: 'Describe the problem', subs: false, hint: 'Plumber, electrician, welder, painter.' },
  carwash: { placeTitle: 'Choose a car wash team', placeHint: 'Mobile wash at your home or office.', itemsTitle: 'Choose a wash package', itemsLabel: 'Services', placeNoun: 'team', meLabel: 'Where is the vehicle?', ph: 'Vehicle make, model, plate number', subs: false, hint: 'Mobile car wash.' },
}
export const copyFor = (id) => ({ ...D, ...(C[id] || {}) })

export const STEP_NAMES = {
  'shop-me': ['Shop', 'Items', 'Delivery', 'Review'],
  'me-shop': ['Place', 'Items', 'Pickup', 'Review'],
  route: ['Route', 'Details', 'Vehicle', 'Review'],
  multi: ['Stops', 'When', 'Review'],
  'at-me': ['Provider', 'Services', 'Where & when', 'Review'],
}

// Order status presentation
export const STATUS = {
  pending_payment: { label: 'Waiting for payment', sw: 'Inasubiri malipo', emoji: '💳' },
  placed: { label: 'Order placed', sw: 'Oda imewekwa', emoji: '📝' },
  accepted: { label: 'Accepted', sw: 'Imekubaliwa', emoji: '✅' },
  ready: { label: 'Ready, finding a rider', sw: 'Tayari, tunatafuta mtumishi', emoji: '🔎' },
  assigned: { label: 'Rider on the way to pickup', sw: 'Mtumishi anakuja', emoji: '🏍️' },
  picked_up: { label: 'Picked up', sw: 'Amechukua', emoji: '🛍️' },
  on_the_way: { label: 'On the way', sw: 'Yuko njiani', emoji: '🚀' },
  delivered: { label: 'Delivered', sw: 'Imefika', emoji: '🎉' },
  cancelled: { label: 'Cancelled', sw: 'Imeghairiwa', emoji: '✖️' },
}
// Steps shown on the tracker for an order
export function stepsFor(o) {
  const s = ['placed']
  if (o.provider && o.leg === 'out') s.push('accepted')
  if (o.kind === 'service') return [...s, 'on_the_way', 'delivered']
  if (o.provider && o.leg === 'out') s.push('ready')
  return [...s, 'assigned', 'picked_up', 'on_the_way', 'delivered']
}
export const isActive = (o) => ['pending_payment', 'placed', 'accepted', 'ready', 'assigned', 'picked_up', 'on_the_way'].includes(o.status)
// A laundry job stays active while the clothes are at the laundry / waiting for the return trip
export const laundryOpen = (o) => !!(o.laundry && o.leg === 'out' && o.status === 'delivered' && ['at_laundry', 'ready'].includes(o.laundry.stage))
export const isOpen = (o) => isActive(o) || laundryOpen(o)
