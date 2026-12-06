import { randomUUID } from 'node:crypto'
import { invalid } from './errors.js'

export const RIDER_MODES = ['foot', 'bicycle', 'boda', 'tuktuk']
export const MOVER_MODES = ['pickup', 'canter', 'tuktuk', 'mkokoteni']
const MOTOR = ['boda', 'tuktuk', 'pickup', 'canter']

// The `providers.vehicle` JSON is the ACTIVE vehicle in the legacy shape dispatch understands ({modes:[mode], plate, ...}).
export const activeFrom = (v) => ({
  modes: [v.mode], mode: v.mode, plate: v.plate || undefined, makeModel: v.makeModel || undefined, color: v.color || undefined, licenceNo: v.licenceNo || undefined,
  capacityKg: v.capacityKg || undefined, insuranceExpiry: v.insuranceExpiry || undefined, photoUrl: v.photoUrl || undefined, vehicleId: v.id,
})

// Validate + normalise a vehicles array. Returns the clean list or throws 422 with per-field errors (vehicles.N.field).
export function cleanVehicles(list, type, s, { requireLicence = true } = {}) {
  const allowed = type === 'mover' ? MOVER_MODES : RIDER_MODES
  const f = {}
  const out = (list || []).map((v, i) => {
    const k = (n) => `vehicles.${i}.${n}`
    const mode = String(v.mode || '')
    if (!allowed.includes(mode) || !s.modes[mode]) f[k('mode')] = `Choose from: ${allowed.join(', ')}`
    const motor = MOTOR.includes(mode)
    const plate = String(v.plate || '').trim().toUpperCase().slice(0, 20)
    if (motor && !plate) f[k('plate')] = 'Number plate is required'
    const licenceNo = String(v.licenceNo || '').trim().slice(0, 40)
    if (motor && requireLicence && !licenceNo) f[k('licenceNo')] = 'Driving licence number is required'
    const ins = v.insuranceExpiry ? String(v.insuranceExpiry).slice(0, 10) : ''
    if (ins && !/^\d{4}-\d{2}-\d{2}$/.test(ins)) f[k('insuranceExpiry')] = 'Use YYYY-MM-DD'
    const cap = v.capacityKg === '' || v.capacityKg == null ? undefined : Number(v.capacityKg)
    if (cap !== undefined && !(cap >= 0 && cap <= 100000)) f[k('capacityKg')] = 'Enter a weight in kg'
    if (type === 'mover' && ['pickup', 'canter'].includes(mode) && !(cap > 0)) f[k('capacityKg')] = 'Load capacity (kg) is required'
    return { id: v.id && /^[\w-]{8,40}$/.test(v.id) ? v.id : randomUUID(), mode, plate: plate || undefined, makeModel: String(v.makeModel || '').trim().slice(0, 80) || undefined,
      color: String(v.color || '').trim().slice(0, 30) || undefined, licenceNo: licenceNo || undefined, insuranceExpiry: ins || undefined, capacityKg: cap || undefined,
      photoUrl: String(v.photoUrl || '').slice(0, 500) || undefined }
  })
  const plates = out.filter((v) => v.plate).map((v) => v.plate)
  if (new Set(plates).size !== plates.length) f['vehicles'] = 'Each vehicle needs a different number plate'
  if (Object.keys(f).length) throw invalid('Please check your vehicles', f)
  return out
}

// Legacy single `vehicle` ({modes:[..], plate..}) -> list of vehicles, one per mode.
export const legacyToList = (vehicle) => (vehicle?.modes || []).map((m) => ({ id: randomUUID(), mode: m, plate: vehicle.plate, makeModel: vehicle.makeModel, color: vehicle.color, licenceNo: vehicle.licenceNo, capacityKg: vehicle.capacityKg }))
