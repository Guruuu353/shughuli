// Static app configuration. Pricing, modes, flags and support contacts come from GET /api/config at runtime.
export const APP = {
  name: 'Shughuli',
  tagline: 'Every errand in Nakuru, sorted.',
  city: 'Nakuru',
  county: 'Nakuru County',
  currency: 'KES',
  center: { lat: -0.3031, lng: 36.08 },
  apiUrl: import.meta.env.VITE_API_URL || '',
}

// Swahili names for travel modes (labels/emoji/prices themselves come from /config).
export const MODE_SW = { foot: 'Kwa miguu', bicycle: 'Baiskeli', boda: 'Boda boda', tuktuk: 'Tuk-tuk', mkokoteni: 'Mkokoteni', pickup: 'Pickup', canter: 'Lori' }

// Provider tiers (display only)
export const PRICING = {
  tiers: {
    starter: { label: 'Starter' },
    pro: { label: 'Pro' },
    business: { label: 'Business' },
  },
}
