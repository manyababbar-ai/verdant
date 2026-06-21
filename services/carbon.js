// services/carbon.js
// ============================================================
// Verdant carbon engine — the single source of truth for all
// emission factors. The frontend fetches these via GET /api/factors
// so nothing is duplicated by hand anywhere.
//
// Everything is expressed in kg CO2-equivalent (CO2e). These are
// approximate lifecycle / well-to-wheel averages meant for
// awareness and relative comparison, not regulatory reporting.
//
// WHY REGIONAL FACTORS?
// The carbon intensity of electricity varies enormously by country
// because grids burn different fuels. 1 kWh in coal-heavy India emits
// far more CO2 than 1 kWh in nuclear/renewable-heavy France. A single
// "global average" would mislead most users, so electricity and
// cooking-fuel impacts are anchored to the user's selected region.
//
// SOURCES (rounded): IEA grid-intensity data, UK DEFRA conversion
// factors, IPCC AR6 lifecycle ranges, and published LPG/biomass
// combustion factors.
// ============================================================

/**
 * Per-region electricity grid intensity (kg CO2e per kWh).
 * Ordered roughly high -> low carbon intensity.
 */
export const REGIONS = {
  IN: { label: 'India', gridKwh: 0.71 },
  US: { label: 'United States', gridKwh: 0.37 },
  CN: { label: 'China', gridKwh: 0.58 },
  EU: { label: 'European Union (avg)', gridKwh: 0.25 },
  UK: { label: 'United Kingdom', gridKwh: 0.21 },
  FR: { label: 'France', gridKwh: 0.06 },
  AU: { label: 'Australia', gridKwh: 0.66 },
  GLOBAL: { label: 'Global average', gridKwh: 0.45 },
};

/** Transport emission factors (kg CO2e per km). */
export const TRANSPORT = {
  electric: { label: 'Electric', perKm: 0.05 },
  petrol: { label: 'Petrol', perKm: 0.192 },
  diesel: { label: 'Diesel', perKm: 0.171 },
  public: { label: 'Public transport', perKm: 0.041 },
};

/** Diet emission factors (kg CO2e per day). */
export const DIET = {
  'meat-heavy': { label: 'Meat-heavy', perDay: 7.2 },
  vegetarian: { label: 'Vegetarian', perDay: 3.8 },
  vegan: { label: 'Vegan', perDay: 2.9 },
};

/**
 * Cooking-fuel emission factors (kg CO2e per hour of cooking).
 * This is the regional-lifestyle dimension called out in the
 * problem statement and is calculated separately from diet.
 * Induction is grid-dependent, so it is computed from the region.
 */
export const COOKING = {
  lpg: { label: 'LPG cylinder', perHour: 0.51, gridBased: false },
  piped: { label: 'Piped natural gas', perHour: 0.43, gridBased: false },
  biomass: { label: 'Biomass / firewood', perHour: 1.05, gridBased: false },
  induction: { label: 'Electric induction', kwhPerHour: 0.9, gridBased: true },
};

/**
 * Public, serialisable snapshot of every factor.
 * The dashboard fetches this once to build its dropdowns and to
 * run an instant local estimate — guaranteeing the client and
 * server always agree.
 * @returns {object}
 */
export function getFactors() {
  return { REGIONS, TRANSPORT, DIET, COOKING };
}

/**
 * Compute a daily footprint and per-category breakdown.
 * @param {object} input
 * @param {string} input.region          region key (e.g. 'IN')
 * @param {number} input.distanceKm      daily distance (km)
 * @param {string} input.vehicleType     transport key
 * @param {number} input.electricityKwh  daily electricity (kWh)
 * @param {string} input.diet            diet key
 * @param {string} input.cookingFuel     cooking key
 * @param {number} input.cookingHours    daily cooking time (hours)
 * @returns {{score:number, breakdown:object, region:string}}
 */
export function calculateCarbon(input) {
  const region = REGIONS[input.region] ? input.region : 'GLOBAL';
  const grid = REGIONS[region].gridKwh;

  const distance = clamp(input.distanceKm, 0, 100000);
  const kwh = clamp(input.electricityKwh, 0, 100000);
  const cookHours = clamp(input.cookingHours, 0, 24);

  const vFactor = TRANSPORT[input.vehicleType]?.perKm ?? TRANSPORT.petrol.perKm;
  const dFactor = DIET[input.diet]?.perDay ?? DIET['meat-heavy'].perDay;

  // Cooking: induction uses the regional grid; fuels use their own factor.
  const cook = COOKING[input.cookingFuel] ?? COOKING.lpg;
  const cookingPerHour = cook.gridBased ? cook.kwhPerHour * grid : cook.perHour;

  const breakdown = {
    transport: round(distance * vFactor),
    energy: round(kwh * grid), // region-specific, not a global average
    diet: round(dFactor),
    cooking: round(cookHours * cookingPerHour),
  };

  const score = round(
    breakdown.transport + breakdown.energy + breakdown.diet + breakdown.cooking
  );
  return { score, breakdown, region };
}

// --- helpers ---------------------------------------------------
function clamp(value, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.min(Math.max(n, min), max);
}
function round(n) {
  return Math.round(n * 100) / 100;
}
