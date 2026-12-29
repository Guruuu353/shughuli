// Words people type, mapped to the errand that does the job.
const WORDS = {
  petrol: 'petrol fuel diesel super station mafuta gas station stalled', fastfood: 'fast food burger pizza chips chicken smokie lunch kfc', food: 'food restaurant hotel nyama choma supper',
  pickdrop: 'pick drop pickup dropoff send keys bag collect deliver', parcels: 'parcel package document courier send', multi: 'multi errands several stops many', groceries: 'grocery groceries supermarket vegetables sukuma unga milk',
  gaswater: 'gas cylinder refill water lpg', pharmacy: 'pharmacy medicine drugs chemist prescription', laundry: 'laundry wash clothes dry clean iron', butchery: 'meat beef goat butchery fish nyama',
  printing: 'print photocopy binding stationery cyber', salon: 'salon barber hair braid nails', mechanic: 'mechanic car puncture battery breakdown', cleaning: 'clean cleaner mama fua fumigation',
  fundi: 'fundi plumber electrician repair carpenter welder', moving: 'move moving house lorry canter', carwash: 'car wash', hardware: 'hardware paint pipes nails', building: 'cement sand ballast blocks building',
  bills: 'bill token kplc pay rent fees', govt: 'kra ntsa huduma queue government permit', gifts: 'cake flowers gift birthday', tech: 'phone laptop charger electronics', fashion: 'clothes shoes tailor dress',
}
export const PLACE_ERRAND = { fuel: 'petrol', food: 'fastfood', pharmacy: 'pharmacy', bank: 'bills', market: 'groceries', shop: 'shopping' }

export function suggest(text, categories = [], max = 4) {
  const words = String(text || '').toLowerCase().split(/\s+/).filter((w) => w.length > 2)
  if (!words.length) return []
  return (categories || [])
    .map((c) => {
      const hay = `${c.name} ${c.sw || ''} ${WORDS[c.id] || ''}`.toLowerCase().split(/[^a-z]+/)
      return { c, score: words.filter((w) => hay.some((h) => h.startsWith(w))).length }
    })
    .filter((x) => x.score).sort((a, b) => b.score - a.score).slice(0, max).map((x) => x.c)
}
