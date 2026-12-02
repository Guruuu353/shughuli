// Nakuru neighbourhoods and nearby towns. Coordinates are approximate centroids
// for demo routing — verify with Google Places / OSM when onboarding real addresses.
export const AREAS = [
  { id: 'cbd',      name: 'Nakuru CBD',     lat: -0.3031, lng: 36.0800, zone: 'Town' },
  { id: 'milimani', name: 'Milimani',       lat: -0.2930, lng: 36.0690, zone: 'Town' },
  { id: 'section58',name: 'Section 58',     lat: -0.2830, lng: 36.0560, zone: 'Town' },
  { id: 'naka',     name: 'Naka',           lat: -0.2740, lng: 36.0640, zone: 'Town' },
  { id: 'freearea', name: 'Free Area',      lat: -0.3000, lng: 36.0950, zone: 'East' },
  { id: 'pipeline', name: 'Pipeline',       lat: -0.3140, lng: 36.1050, zone: 'East' },
  { id: 'london',   name: 'London',         lat: -0.3250, lng: 36.0900, zone: 'South' },
  { id: 'shabab',   name: 'Shabab',         lat: -0.2650, lng: 36.1050, zone: 'East' },
  { id: 'lanet',    name: 'Lanet',          lat: -0.2820, lng: 36.1630, zone: 'East' },
  { id: 'kiamunyi', name: 'Kiamunyi',       lat: -0.2500, lng: 36.0350, zone: 'North-West' },
  { id: 'bahati',   name: 'Bahati',         lat: -0.2400, lng: 36.1000, zone: 'North' },
  { id: 'njoro',    name: 'Njoro',          lat: -0.3330, lng: 35.9420, zone: 'Peri-urban' },
]

export const areaById = (id) => AREAS.find((a) => a.id === id)
