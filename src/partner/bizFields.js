// Extra questions by kind of business, so the application captures what each one actually has.
// [key, label, type, options?]  type: chips | text | number | check
export const BIZ_FIELDS = {
  petrol: [['fuels', 'Fuel sold', 'chips', ['Super', 'Diesel', 'Kerosene', 'LPG gas', 'Lubricants']], ['pumps', 'Number of pumps', 'number'], ['extras', 'On site', 'chips', ['Shop', 'Car wash', 'Tyre service', 'ATM', 'Restaurant']], ['open24', 'Open 24 hours', 'check'], ['epraNo', 'EPRA licence number', 'text']],
  fastfood: [['cuisine', 'What you serve', 'chips', ['Chips & chicken', 'Burgers', 'Pizza', 'Smokies & sausages', 'Swahili', 'Nyama choma', 'Juice & drinks']], ['seats', 'Seats', 'number'], ['cookMinutes', 'Usual wait (minutes)', 'number'], ['healthCert', 'Food handlers certificate held', 'check']],
  food: [['cuisine', 'What you serve', 'chips', ['Lunch plates', 'Nyama choma', 'Bakery', 'Swahili', 'Vegetarian', 'Catering']], ['seats', 'Seats', 'number'], ['cookMinutes', 'Usual wait (minutes)', 'number'], ['healthCert', 'Food handlers certificate held', 'check']],
  pharmacy: [['ppbNo', 'PPB licence number', 'text'], ['pharmacist', 'Pharmacist on duty', 'text'], ['stock', 'You handle', 'chips', ['Prescriptions', 'Over the counter', 'Baby care', 'Cold chain', 'Medical supplies']], ['open24', 'Open 24 hours', 'check']],
  gaswater: [['gasBrands', 'Gas brands', 'chips', ['K-Gas', 'ProGas', 'Total', 'Hashi', 'Sea Gas', 'Rubis']], ['cylinders', 'Cylinder sizes', 'chips', ['3 kg', '6 kg', '13 kg', '50 kg']], ['water', 'Water', 'chips', ['20 L refill', 'Bottled', 'Bulk bowser']]],
  groceries: [['sections', 'What you stock', 'chips', ['Fresh produce', 'Dry foods', 'Dairy', 'Household', 'Toiletries', 'Drinks']], ['products', 'About how many products?', 'number']],
  hardware: [['sections', 'What you stock', 'chips', ['Plumbing', 'Electrical', 'Paint', 'Tools', 'Timber', 'Iron sheets']], ['ownTruck', 'We have our own truck', 'check']],
  building: [['sections', 'What you supply', 'chips', ['Cement', 'Sand', 'Ballast', 'Blocks', 'Steel', 'Timber']], ['ownTruck', 'We have our own truck', 'check']],
  butchery: [['meats', 'What you sell', 'chips', ['Beef', 'Goat', 'Mutton', 'Chicken', 'Pork', 'Fish']], ['healthCert', 'Meat inspection certificate held', 'check']],
  printing: [['jobs', 'Jobs you do', 'chips', ['Printing', 'Photocopy', 'Binding', 'Banners', 'Branding', 'Stationery']], ['turnaround', 'Usual turnaround (hours)', 'number']],
  salon: [['jobs', 'Services', 'chips', ['Braiding', 'Barber', 'Nails', 'Make-up', 'Hair treatment', 'Massage']], ['staff', 'Number of stylists', 'number'], ['homeVisits', 'We visit customers at home', 'check']],
  mechanic: [['jobs', 'Services', 'chips', ['Breakdown', 'Puncture', 'Battery', 'Service', 'Electrical', 'Body work', 'Motorbikes']], ['tow', 'We have a tow vehicle', 'check']],
  carwash: [['jobs', 'Services', 'chips', ['Exterior', 'Interior', 'Engine', 'Polish', 'Carpets']], ['waterSource', 'Water source', 'text']],
  cleaning: [['jobs', 'Services', 'chips', ['House', 'Office', 'Carpets', 'Sofa', 'Fumigation', 'After construction']], ['staff', 'Team size', 'number']],
  farminputs: [['sections', 'What you stock', 'chips', ['Seed', 'Fertiliser', 'Chemicals', 'Animal feed', 'Vet supplies']], ['pcpbNo', 'PCPB / KEPHIS licence number', 'text']],
  gifts: [['jobs', 'What you do', 'chips', ['Cakes', 'Flowers', 'Hampers', 'Balloons', 'Custom gifts']], ['noticeHours', 'Notice needed (hours)', 'number']],
  fashion: [['jobs', 'What you do', 'chips', ['Clothes', 'Shoes', 'Tailoring', 'Uniforms', 'Mitumba']]],
  tech: [['jobs', 'What you do', 'chips', ['Phones', 'Computers', 'Accessories', 'Repairs', 'TV & audio']], ['warranty', 'We give a warranty', 'check']],
}
export const GENERAL_FIELDS = [['yearStarted', 'Year you started', 'number'], ['staffCount', 'Number of staff', 'number'], ['branches', 'Other branches (where?)', 'text'], ['accepts', 'Payments you accept today', 'chips', ['Cash', 'M-Pesa till', 'Paybill', 'Card', 'Credit to regulars']], ['social', 'Website or social page', 'text'], ['otherOffer', 'Anything else you offer', 'text']]
