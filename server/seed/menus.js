// Price lists per errand type. ALL PRICES ARE INDICATIVE DEMO VALUES in KES — the runner confirms the real
// price at the shop and the customer pays the receipt. Each shop applies its own multiplier (`pm`).
// Items with `ask: true` have no fixed price: the customer types the amount (bills, fees, prescriptions).
const mk = (cat, spec) => {
  let n = 0
  return Object.entries(spec).flatMap(([group, rows]) =>
    rows.map(([name, unit, price, o = {}]) => ({ id: `${cat}${n++}`, group, name, unit, price, ask: price == null, ...o }))
  )
}

export const MENUS = {
  laundry: mk('lau', {
    'Wash & fold': [
      ['Wash & fold (mixed clothes)', 'per kg', 100],
      ['Wash, dry & iron', 'per kg', 150],
      ['Hand wash (delicates)', 'per kg', 180],
    ],
    'Dry cleaning': [
      ['Suit (2-piece)', 'each', 700],
      ['Jacket / blazer', 'each', 400],
      ['Trousers', 'each', 250],
      ['Dress', 'each', 450],
      ['Shirt / blouse', 'each', 200],
      ['Coat / overcoat', 'each', 800],
    ],
    'Bedding & curtains': [
      ['Duvet (single)', 'each', 450],
      ['Duvet (double)', 'each', 650],
      ['Blanket', 'each', 400],
      ['Bedsheet set', 'set', 250],
      ['Curtains', 'per panel', 350],
      ['Carpet', 'per sqm', 150],
    ],
    'Ironing only': [
      ['Shirt', 'each', 40],
      ['Trousers', 'each', 50],
      ['Dress', 'each', 70],
    ],
    'Shoes & bags': [
      ['Shoe cleaning', 'pair', 250],
      ['Bag cleaning', 'each', 300],
    ],
  }),
  groceries: mk('gro', {
    Staples: [
      ['Maize flour (unga)', '2kg', 170], ['Wheat flour', '2kg', 200], ['Rice', '1kg', 210], ['Sugar', '1kg', 185],
      ['Cooking oil', '1L', 330], ['Salt', '500g', 40], ['Tea leaves', '250g', 130], ['Beans', '1kg', 200],
    ],
    'Dairy & eggs': [['Fresh milk', '500ml', 70], ['Eggs', 'tray of 30', 520], ['Margarine', '250g', 230], ['Yoghurt', '500ml', 140]],
    'Fresh produce': [['Tomatoes', '1kg', 110], ['Onions', '1kg', 100], ['Sukuma wiki', 'bunch', 20], ['Potatoes', '1kg', 90], ['Bananas', 'bunch of 8', 150], ['Avocado', 'each', 30]],
    Household: [['Bar soap', 'each', 60], ['Washing powder', '1kg', 280], ['Toilet paper', '4 rolls', 180], ['Bleach', '750ml', 160]],
    Bakery: [['Bread', '400g', 70], ['Mandazi', '4 pieces', 60]],
  }),
  shopping: [],
  building: mk('bld', {
    'Cement & binders': [['Cement (50kg)', 'bag', 780], ['Tile adhesive (25kg)', 'bag', 900]],
    Aggregates: [['Building sand', 'tonne', 2200], ['Ballast', 'tonne', 2500], ['Hardcore / quarry dust', 'tonne', 1800]],
    'Blocks & bricks': [['Block 6"', 'each', 75], ['Block 9"', 'each', 110], ['Clay brick', 'each', 22]],
    'Steel & roofing': [
      ['Y8 rebar (12m)', 'each', 620], ['Y12 rebar (12m)', 'each', 1250], ['Binding wire', 'per kg', 230], ['Nails 3"', 'per kg', 210],
      ['Mabati gauge 30 (3m)', 'sheet', 780], ['Roofing nails', 'per kg', 250],
    ],
    Timber: [['Timber 2×2', 'per ft', 45], ['Timber 4×2', 'per ft', 80], ['Plywood 8×4 (18mm)', 'sheet', 2800]],
  }),
  hardware: mk('hdw', {
    Plumbing: [['PVC pipe ½" (3m)', 'each', 300], ['PVC elbow ½"', 'each', 30], ['Tap (brass)', 'each', 450], ['Teflon tape', 'each', 40]],
    Electrical: [['Twin & earth cable 2.5mm', 'per metre', 95], ['Double socket', 'each', 350], ['Light switch', 'each', 200], ['LED bulb 9W', 'each', 150], ['Circuit breaker 20A', 'each', 550]],
    'Paint & finishing': [['Emulsion paint (4L)', 'each', 1650], ['Paint brush 3"', 'each', 150], ['Sandpaper', 'sheet', 30]],
    'Tools & locks': [['Padlock', 'each', 350], ['Door lock set', 'each', 1800], ['Hammer', 'each', 500], ['Tape measure 5m', 'each', 300], ['Screws', 'box', 250]],
  }),
  farminputs: mk('frm', {
    Fertiliser: [['DAP (planting)', '50kg', 5200], ['CAN (top dressing)', '50kg', 3700], ['NPK 17:17:17', '50kg', 4800], ['Foliar feed', '1L', 950]],
    Seed: [['Hybrid maize seed', '2kg', 750], ['Hybrid maize seed', '10kg', 3400], ['Bean seed', '1kg', 250], ['Kale seed', '100g', 150], ['Tomato seed', '10g', 450]],
    'Livestock feed': [['Dairy meal', '70kg', 3100], ['Layers mash', '70kg', 3400], ['Chick mash', '20kg', 1100], ['Pig finisher', '70kg', 3000]],
    'Chemicals & vet': [['Pesticide (general)', '250ml', 650], ['Fungicide', '250g', 900], ['Dewormer', '100ml', 800], ['Tick spray', '500ml', 1100], ['Poultry vaccine set', 'each', 600]],
  }),
  produce: mk('prd', {
    Vegetables: [['Irish potatoes', 'sack (~110kg)', 2800], ['Cabbage', 'each', 60], ['Tomatoes', 'crate', 3200], ['Onions', 'net (~13kg)', 1500], ['Carrots', 'per kg', 80], ['Sukuma wiki', 'bunch', 20]],
    Fruit: [['Bananas', 'bunch', 400], ['Avocados', '5 pieces', 150], ['Oranges', 'dozen', 250], ['Pineapple', 'each', 120]],
    'Milk, eggs & honey': [['Fresh milk', 'per litre', 65], ['Eggs', 'tray of 30', 480], ['Honey', '500g', 650]],
    Grains: [['Dry maize', 'per kg', 80], ['Beans', 'per kg', 190]],
  }),
  gaswater: mk('gas', {
    Gas: [['Gas refill 6kg', 'refill', 1050], ['Gas refill 13kg', 'refill', 2450], ['New 6kg cylinder (with gas)', 'each', 3800]],
    Water: [['Drinking water 20L', 'refill', 100], ['Bottled water 18.9L', 'dispenser', 350], ['Water bowser 5,000L', 'trip', 4500]],
  }),
  pharmacy: mk('phm', {
    'Pain & fever': [['Paracetamol', '16 tabs', 60], ['Ibuprofen', '10 tabs', 100]],
    'Cold & cough': [['Cough syrup', '100ml', 250], ['Lozenges', 'pack', 150]],
    Stomach: [['ORS sachets', 'each', 40], ['Antacid', 'pack', 120]],
    'First aid': [['Plasters', 'box', 150], ['Antiseptic', '100ml', 180], ['Bandage', 'each', 80]],
    'Personal care': [['Sanitary pads', 'pack', 100], ['Hand sanitiser', '250ml', 250], ['Vitamin C', '30 tabs', 350], ['Digital thermometer', 'each', 600]],
    Prescription: [['Prescription medicine (name in notes)', 'amount', null]],
  }),
  food: mk('fod', {
    Meals: [['Chips kuku (quarter)', 'plate', 450], ['Chips mayai', 'plate', 250], ['Pilau beef', 'plate', 300], ['Ugali fish', 'plate', 450], ['Ugali nyama', 'plate', 300], ['Githeri', 'plate', 150], ['Beef stew + chapati', 'plate', 250]],
    Grill: [['Nyama choma', '½ kg', 800], ['Kuku choma (whole)', 'each', 1300], ['Sausages', '2 pcs', 120]],
    Snacks: [['Samosa', 'each', 30], ['Mandazi', '4 pcs', 60], ['Chapati', 'each', 25], ['Smokie + kachumbari', 'each', 70]],
    Drinks: [['Tea (chai)', 'cup', 50], ['Soda 300ml', 'each', 60], ['Fresh juice', 'glass', 150], ['Water 500ml', 'each', 50]],
  }),
  fastfood: mk('ffd', {
    Burgers: [['Beef burger', 'each', 350], ['Chicken burger', 'each', 400], ['Cheese burger', 'each', 450]],
    Pizza: [['Pizza (medium)', 'each', 900], ['Pizza (large)', 'each', 1300]],
    Chicken: [['Fried chicken', '2 pcs', 400], ['Chicken wings', '6 pcs', 500]],
    Sides: [['Chips (regular)', 'plate', 150], ['Chips masala', 'plate', 220], ['Bhajia', 'plate', 150], ['Hot dog', 'each', 200], ['Smokie', 'each', 50]],
    Drinks: [['Soda 500ml', 'each', 80], ['Milkshake', 'each', 250], ['Water 500ml', 'each', 50]],
  }),
  petrol: mk('pet', {
    'Fuel (approved jerrican)': [['Petrol (amount in KES)', 'amount', null], ['Diesel (amount in KES)', 'amount', null], ['Kerosene (amount in KES)', 'amount', null]],
    'Lubricants & car care': [['Engine oil 1L', 'each', 750], ['Brake fluid', '500ml', 400], ['Coolant', '1L', 450]],
    'Station shop': [['Station shop items (describe)', 'amount', null]],
  }),
  butchery: mk('but', {
    Meat: [['Beef', '1kg', 650], ['Goat', '1kg', 800], ['Pork', '1kg', 600], ['Matumbo', '1kg', 350], ['Mutura', 'portion', 100]],
    'Poultry & fish': [['Kienyeji chicken', 'each', 900], ['Broiler chicken', 'each', 550], ['Tilapia', 'each', 350], ['Omena', '1kg', 500]],
  }),
  printing: mk('prn', {
    Printing: [['Black & white print', 'page', 10], ['Colour print', 'page', 30], ['Photocopy', 'page', 5], ['Spiral binding', 'each', 100], ['Lamination', 'each', 100]],
    Stationery: [['A4 ream', 'each', 650], ['Exercise books', 'pack', 400], ['Pens', 'box', 300]],
  }),
  salon: mk('sal', {
    Hair: [['Braiding (medium)', 'head', 1500], ['Cornrows', 'head', 600], ['Wash & blow dry', 'head', 600]],
    Barber: [['Haircut', 'person', 300], ['Haircut & beard', 'person', 450]],
    Beauty: [['Manicure & pedicure', 'person', 1000], ['Make-up', 'person', 2000]],
  }),
  mechanic: mk('mec', {
    Roadside: [['Battery jump start', 'job', 800], ['Puncture repair / spare change', 'job', 700], ['Breakdown diagnosis call-out', 'visit', 1000]],
    Service: [['Minor service (labour)', 'job', 2000], ['Brake pads fitting (labour)', 'job', 1500], ['Motorbike service (labour)', 'job', 600]],
  }),
  multi: [],
  pickdrop: mk('pdr', {
    Size: [['Envelope / keys', 'item', 0], ['Bag or small box', 'item', 0], ['Large item (over 15kg)', 'item', 300]],
    'Add-ons': [['Wait at pickup (15 min)', 'add-on', 100], ['Signed proof of delivery', 'add-on', 80]],
  }),
  gifts: mk('gft', {
    Cakes: [['Birthday cake 1kg', 'each', 1800], ['Birthday cake 2kg', 'each', 3200], ['Cupcakes', '6 pcs', 700], ['Cake slice', 'each', 200]],
    Flowers: [['Rose bouquet (12)', 'each', 1800], ['Mixed bouquet', 'each', 1500], ['Single rose', 'each', 150]],
    Gifts: [['Gift hamper (medium)', 'each', 3500], ['Teddy bear', 'each', 1200], ['Balloons set', 'each', 600], ['Greeting card', 'each', 100]],
  }),
  bills: mk('bil', {
    'Pay a bill (enter the amount)': [
      ['KPLC tokens', 'amount', null], ['Water bill', 'amount', null], ['School fees', 'amount', null], ['Rent', 'amount', null],
      ['DStv / Zuku / Startimes', 'amount', null], ['SACCO / loan repayment', 'amount', null], ['Airtime / data', 'amount', null],
    ],
  }),
  govt: mk('gov', {
    'Our service': [['Queue for you', 'per hour', 200], ['Submit / collect documents', 'trip', 300], ['Application follow-up', 'trip', 400]],
    'Fees paid on your behalf (enter the amount)': [['KRA / eCitizen payment', 'amount', null], ['NTSA fees', 'amount', null], ['Permit / licence fee', 'amount', null], ['Certified copies & stamps', 'amount', null]],
  }),
  cleaning: mk('cln', {
    Home: [['Studio / bedsitter clean', 'job', 1500], ['1-bedroom clean', 'job', 2000], ['2-bedroom clean', 'job', 2800], ['3-bedroom clean', 'job', 3800], ['Deep-clean add-on', 'per room', 600]],
    Furniture: [['Sofa set shampoo (5-seater)', 'job', 3000], ['Mattress cleaning', 'each', 1200], ['Carpet shampoo', 'per sqm', 120]],
    'Office & special': [['Office clean (up to 100 sqm)', 'job', 4500], ['Post-construction clean', 'per room', 1500], ['Fumigation (home)', 'job', 3500], ['Mama fua (full day)', 'day', 1000]],
  }),
  fundi: mk('fnd', {
    Plumbing: [['Plumber call-out', 'visit', 600], ['Fix leaking tap / pipe', 'job', 1000], ['Install toilet / sink', 'job', 2500], ['Unblock drain', 'job', 1500]],
    Electrical: [['Electrician call-out', 'visit', 600], ['Install socket / switch', 'each', 800], ['Fix lighting', 'job', 1200], ['House wiring', 'per room', 4500]],
    'Building trades': [['Welder call-out', 'visit', 800], ['Carpenter call-out', 'visit', 800], ['Painter', 'per room', 3500], ['Tiling', 'per sqm', 600], ['Mason', 'day', 1500]],
    Gadgets: [['TV wall-mount', 'job', 1500], ['Fridge / washer repair call-out', 'visit', 800], ['CCTV camera install', 'each', 3000]],
  }),
  carwash: mk('car', {
    Wash: [['Exterior wash (saloon)', 'car', 400], ['Full wash (saloon)', 'car', 700], ['SUV / van full wash', 'car', 1000], ['Motorbike wash', 'each', 200]],
    Detailing: [['Interior detail', 'car', 1800], ['Full detail & polish', 'car', 3500], ['Engine wash', 'each', 600], ['Seat shampoo', 'set', 1500]],
  }),
  moving: mk('mov', {
    'Add-ons (vehicle is chosen by distance & load)': [['Loaders', 'each', 800], ['Packing boxes (set of 10)', 'set', 1500], ['Bubble wrap roll', 'roll', 900], ['Dismantle & assemble furniture', 'job', 2000], ['Move-out cleaning', 'job', 2000]],
  }),
  parcels: mk('par', {
    Size: [['Document / envelope', 'item', 0], ['Small parcel (shoebox)', 'item', 0], ['Medium box', 'item', 100], ['Large / heavy (over 15kg)', 'item', 300]],
    'Add-ons': [['Fragile handling', 'add-on', 50], ['Insurance (value up to KES 20,000)', 'add-on', 150], ['Collect cash on delivery', 'add-on', 100], ['Signed proof of delivery', 'add-on', 80]],
  }),
  school: mk('sch', {
    'Buy & deliver (enter the amount)': [['Uniform item', 'amount', null], ['School fees / levy', 'amount', null], ['Lunch / snack', 'amount', null]],
    Handover: [['Photo confirmation at handover', 'add-on', 30]],
  }),
  fashion: mk('fsh', {
    'Clothes': [['Dress / outfit (as described)', 'each', null], ['Shirt / blouse', 'each', null], ['Trousers / jeans', 'each', null], ['Suit / jacket', 'each', null]],
    'Shoes & accessories': [['Shoes', 'pair', null], ['Handbag', 'each', null], ['Belt / watch', 'each', null]],
    'Tailor': [['Alteration / hemming', 'each', 300], ['New outfit pick-up from tailor', 'each', null]],
    'Thrift (mitumba)': [['Mitumba bale pick', 'each', null]],
  }),
  tech: mk('tch', {
    'Phones & tablets': [['Smartphone', 'each', null], ['Screen protector', 'each', 300], ['Phone case', 'each', 400]],
    'Computers': [['Laptop', 'each', null], ['Laptop charger', 'each', null], ['Flash disk 64GB', 'each', 900], ['Mouse / keyboard', 'each', null]],
    'Accessories': [['Charger & cable', 'set', 800], ['Earphones', 'each', 700], ['Power bank', 'each', 1800]],
    'Repair pick-up & return': [['Repair pick-up and return (device)', 'trip', 0], ['Quoted repair fee (pay on collection)', 'each', null]],
  }),
  business: mk('biz', {
    'Documents': [['Document delivery / signing', 'each', 0], ['Photocopy / printing / binding', 'per set', null], ['Courier to bus-stage', 'each', null]],
    'Bank & statutory runs': [['Bank deposit / withdrawal run', 'trip', 0], ['KRA submission / PIN / returns', 'each', null], ['County licence / permit fees', 'each', null], ['NTSA / Huduma service', 'each', null]],
    'Procurement': [['Office supplies purchase', 'each', null], ['Stationery (reams, pens)', 'each', null], ['Quoted goods (pay on receipt)', 'each', null]],
  }),
  anything: [],
}

export const menuFor = (catId) => MENUS[catId] || []
export const groupsOf = (menu) => [...new Set(menu.map((m) => m.group))]

// How each errand type flows through the booking wizard.
//  shop-me : runner goes to the chosen shop, buys/collects, brings it to you
//  me-shop : runner collects from you and takes it to the chosen shop/office (laundry, bills, queues)
//  route   : you choose both ends (parcels, moving, school runs, anything)
//  at-me   : the provider comes to you (cleaning, fundis, car wash)
export const FLOWS = {
  laundry:    { type: 'me-shop', laundry: true, placeTitle: 'Choose your laundry', placeHint: 'Pick the laundry you trust — or type your own.', itemsTitle: 'What are we washing?', itemsHint: 'Pick services and quantities. Weights are estimated; the laundry confirms on receipt.', itemsLabel: 'Laundry bill (estimate)', placeNoun: 'laundry', meLabel: 'Collect clothes from', ph: 'e.g. 2 bags (~8kg), 1 duvet, 3 shirts to iron' },
  groceries:  { type: 'shop-me', subs: true, placeTitle: 'Choose a store', placeHint: 'Naivas, your mama mboga, anywhere you prefer.', itemsTitle: 'Build your basket', itemsHint: 'Prices are indicative. The runner buys at the shop price and sends the receipt.', itemsLabel: 'Items (estimate)', placeNoun: 'store', meLabel: 'Deliver to', ph: 'Brand preferences, ripeness, anything not on the list' },
  shopping:   { type: 'shop-me', subs: true, placeTitle: 'Which shop?', placeHint: 'Choose a shop below or type any shop in Nakuru.', itemsTitle: 'What should we buy?', itemsHint: 'Add each item with an estimated price so we can hold the right budget.', itemsLabel: 'Items (estimate)', placeNoun: 'shop', meLabel: 'Deliver to', ph: 'Describe what to buy, size, colour, brand' },
  building:   { type: 'shop-me', subs: true, placeTitle: 'Choose a supplier or yard', placeHint: 'Bigger loads go by pickup or lorry automatically.', itemsTitle: 'Materials list', itemsHint: 'Quantities are exact; the supplier confirms stock and today’s price.', itemsLabel: 'Materials (estimate)', placeNoun: 'supplier', meLabel: 'Deliver to site', ph: 'Site details, offloading help needed, preferred brand' },
  hardware:   { type: 'shop-me', subs: true, placeTitle: 'Choose a hardware shop', placeHint: 'Your usual fundi supplier works best.', itemsTitle: 'What do you need?', itemsHint: 'Add sizes in the notes or as extra items.', itemsLabel: 'Items (estimate)', placeNoun: 'shop', meLabel: 'Deliver to', ph: 'Sizes, brands, quantities' },
  farminputs: { type: 'shop-me', subs: true, placeTitle: 'Choose an agrovet', placeHint: 'Seed, fertiliser, feed and vet supplies.', itemsTitle: 'Farm inputs list', itemsHint: 'Ask the agrovet for brand substitutions using the “if unavailable” option.', itemsLabel: 'Inputs (estimate)', placeNoun: 'agrovet', meLabel: 'Deliver to farm', ph: 'Variety, brand, crop or animal type' },
  produce:    { type: 'shop-me', subs: true, placeTitle: 'Choose a market or farm', placeHint: 'Buy fresh from the source.', itemsTitle: 'What are you buying?', itemsHint: 'Market prices change daily; your runner confirms before buying.', itemsLabel: 'Produce (estimate)', placeNoun: 'market', meLabel: 'Deliver to', ph: 'Ripeness, size, sorting instructions' },
  gaswater:   { type: 'shop-me', subs: false, placeTitle: 'Choose a refill station', placeHint: 'We swap your empty cylinder and bring it back full.', itemsTitle: 'Gas & water', itemsHint: 'Hand the empty cylinder to the runner on delivery.', itemsLabel: 'Items (estimate)', placeNoun: 'station', meLabel: 'Deliver to', ph: 'Cylinder brand (Total, K-Gas, Afrigas…)' },
  pharmacy:   { type: 'shop-me', subs: true, placeTitle: 'Choose a pharmacy', placeHint: 'Licensed pharmacies only. Prescription medicines need a valid prescription.', itemsTitle: 'What do you need?', itemsHint: 'Over-the-counter items below; add prescription items in notes.', itemsLabel: 'Items (estimate)', placeNoun: 'pharmacy', meLabel: 'Deliver to', ph: 'Medicine names, strength, prescription details' },
  fastfood:   { type: 'shop-me', subs: false },
  petrol:     { type: 'shop-me', subs: false },
  butchery:   { type: 'shop-me', subs: true },
  printing:   { type: 'me-shop' },
  salon:      { type: 'at-me' },
  mechanic:   { type: 'at-me' },
  multi:      { type: 'multi' },
  pickdrop:   { type: 'route' },
  food:       { type: 'shop-me', subs: false, placeTitle: 'Choose a restaurant', placeHint: 'From nyama choma to mama ntilie.', itemsTitle: 'Pick your meal', itemsHint: 'Menu prices are indicative and confirmed by the restaurant.', itemsLabel: 'Food (estimate)', placeNoun: 'restaurant', meLabel: 'Deliver to', ph: 'Spice level, no onions, extra kachumbari…' },
  gifts:      { type: 'shop-me', subs: true, placeTitle: 'Choose a bakery or florist', placeHint: 'Surprise someone today.', itemsTitle: 'Choose cakes & gifts', itemsHint: 'Add the message for the card in notes.', itemsLabel: 'Gifts (estimate)', placeNoun: 'bakery or florist', meLabel: 'Deliver to', ph: 'Message on card, name to write on cake, colours' },
  bills:      { type: 'me-shop', placeTitle: 'Who are you paying?', placeHint: 'Choose the office or type the payee. Your runner pays and sends the receipt photo.', itemsTitle: 'What are we paying?', itemsHint: 'Enter each amount. The total is held and any unused part is refunded.', itemsLabel: 'Payments', placeNoun: 'payee', meLabel: 'Collect cash / details from', ph: 'Account / meter / admission numbers' },
  govt:       { type: 'me-shop', placeTitle: 'Which office?', placeHint: 'We queue so you do not have to.', itemsTitle: 'What do you need done?', itemsHint: 'Pick our service and enter any fees to pay on your behalf.', itemsLabel: 'Service & fees', placeNoun: 'office', meLabel: 'Meet runner at', ph: 'Documents needed, reference numbers, what to ask for' },
  parcels:    { type: 'route', placeTitle: 'Where is it going?', placeHint: 'Pick-up and drop-off can be any area or a Shughuli Point.', itemsTitle: 'Describe the parcel', itemsHint: 'Choose a size and any extras.', itemsLabel: 'Parcel options', fromLabel: 'Pick up from', toLabel: 'Deliver to', ph: 'What are we sending? Fragile? Recipient name & phone' },
  moving:     { type: 'route', placeTitle: 'Where are you moving?', placeHint: 'We pick the right vehicle for the distance.', itemsTitle: 'What are we moving?', itemsHint: 'Add loaders, boxes and extras. Describe big items in notes.', itemsLabel: 'Moving extras', fromLabel: 'Move from', toLabel: 'Move to', ph: 'Bedrooms, big items, floors / stairs, access' },
  school:     { type: 'route', placeTitle: 'Where is it going?', placeHint: 'Handover goes only to the person you name.', itemsTitle: 'What is this run for?', itemsHint: 'Enter amounts for anything the runner buys.', itemsLabel: 'School run', fromLabel: 'Pick up from', toLabel: 'Drop at (school)', ph: 'Child’s name & class, who collects, items' },
  fashion:    { type: 'shop-me', subs: true, placeTitle: 'Choose a boutique, tailor or shoe shop', placeHint: 'Boutiques, tailors, shoes and thrift. Bought something new? Send it to laundry next.', itemsTitle: 'What are we getting?', itemsHint: 'Add each piece with size and colour in the notes.', itemsLabel: 'Clothing (estimate)', placeNoun: 'boutique or tailor', meLabel: 'Deliver to', ph: 'Size, colour, brand, tailor measurements' },
  tech:       { type: 'shop-me', subs: true, placeTitle: 'Choose a shop or repair centre', placeHint: 'Phones, laptops, accessories. For repairs we collect and return the device.', itemsTitle: 'What do you need?', itemsHint: 'Model numbers help us get the right one. Repairs: add the fault in notes.', itemsLabel: 'Tech (estimate)', placeNoun: 'tech shop', meLabel: 'Deliver to', ph: 'Model, storage, colour, fault description' },
  business:   { type: 'me-shop', placeTitle: 'Where is the run going?', placeHint: 'Bank, KRA, county office, supplier. Every receipt is invoice-ready.', itemsTitle: 'What is the business run?', itemsHint: 'Add each task and any fees paid on the company’s behalf.', itemsLabel: 'Tasks & fees', placeNoun: 'office or supplier', meLabel: 'Collect from (your office)', ph: 'Company name for the receipt, KRA PIN, reference numbers' },
  anything:   { type: 'route', placeTitle: 'Where should we go?', placeHint: 'Tell us the route and we will quote you.', itemsTitle: 'Describe the errand', itemsHint: 'Add items with a budget if the runner must buy something.', itemsLabel: 'Errand items', fromLabel: 'Start at', toLabel: 'Finish at', ph: 'Describe the errand in detail' },
  cleaning:   { type: 'at-me', placeTitle: 'Choose a cleaning team', placeHint: 'They travel to you.', itemsTitle: 'What needs cleaning?', itemsHint: 'Pick the packages that fit.', itemsLabel: 'Services', placeNoun: 'team', meLabel: 'Where should they come?', ph: 'Access, pets, special instructions' },
  fundi:      { type: 'at-me', placeTitle: 'Choose a fundi crew', placeHint: 'Fixed call-out price agreed before work.', itemsTitle: 'What needs fixing?', itemsHint: 'Pick the closest job type; the fundi confirms on site.', itemsLabel: 'Services', placeNoun: 'crew', meLabel: 'Where should they come?', ph: 'Describe the problem so they bring the right tools' },
  carwash:    { type: 'at-me', placeTitle: 'Choose a car wash team', placeHint: 'Mobile wash at your home or office.', itemsTitle: 'Choose a wash package', itemsHint: 'Water and power are provided by the team.', itemsLabel: 'Services', placeNoun: 'team', meLabel: 'Where is the vehicle?', ph: 'Vehicle make, model, plate number' },
}
