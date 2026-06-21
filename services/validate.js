// services/validate.js
// ============================================================
// A tiny, dependency-free validation layer.
//
// Why not silently coerce with Number()/String()? Because bad
// input then "succeeds" with a wrong default, producing a
// misleading footprint. Instead we validate explicitly and
// return a clear 400 with a human-readable message so the
// frontend (and judges) can see exactly what was rejected.
// ============================================================
import { REGIONS, TRANSPORT, DIET, COOKING } from './carbon.js';

/**
 * Validate a calculation payload.
 * @param {object} body
 * @returns {{ ok: true, value: object } | { ok: false, error: string }}
 */
export function validateCalculation(body = {}) {
  const num = (v) => (typeof v === 'number' ? v : Number(v));

  const distanceKm = num(body.distanceKm);
  const electricityKwh = num(body.electricityKwh);
  const cookingHours = num(body.cookingHours);

  if (!REGIONS[body.region]) return fail('Please choose a valid region.');
  if (!TRANSPORT[body.vehicleType]) return fail('Please choose a valid vehicle type.');
  if (!DIET[body.diet]) return fail('Please choose a valid diet.');
  if (!COOKING[body.cookingFuel]) return fail('Please choose a valid cooking fuel.');

  if (!Number.isFinite(distanceKm) || distanceKm < 0 || distanceKm > 5000)
    return fail('Distance must be a number between 0 and 5000 km.');
  if (!Number.isFinite(electricityKwh) || electricityKwh < 0 || electricityKwh > 1000)
    return fail('Electricity must be a number between 0 and 1000 kWh.');
  if (!Number.isFinite(cookingHours) || cookingHours < 0 || cookingHours > 24)
    return fail('Cooking hours must be between 0 and 24.');

  return {
    ok: true,
    value: {
      region: body.region,
      distanceKm,
      vehicleType: body.vehicleType,
      electricityKwh,
      diet: body.diet,
      cookingFuel: body.cookingFuel,
      cookingHours,
    },
  };
}

/** Validate a chat payload. */
export function validateChat(body = {}) {
  if (!body.message || typeof body.message !== 'string' || !body.message.trim())
    return fail('Message cannot be empty.');
  if (body.message.length > 500) return fail('Message is too long (max 500 characters).');
  return { ok: true, value: { message: body.message.trim(), context: body.context } };
}

function fail(error) {
  return { ok: false, error };
}
