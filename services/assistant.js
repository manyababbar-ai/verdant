// services/assistant.js
// ============================================================
// The "Sustainability Expert" assistant.
//
// Two modes, chosen automatically:
//   LLM mode  — used when GEMINI_API_KEY is set. Sends the user's
//               full regional context to Google Gemini.
//   Rule mode — a deterministic expert system (default). It ranks
//               the user's biggest emission source AND now reasons
//               about their region and cooking fuel, so advice is
//               specific even with zero API keys.
//
// The rule engine never throws on partial context and always
// returns useful, non-judgemental, actionable text.
// ============================================================
import { REGIONS, COOKING } from './carbon.js';

const SYSTEM_PROMPT = `You are a concise, practical Sustainability Expert.
You receive a user's daily carbon footprint, their region, and their
lifestyle including cooking fuel. Give specific, realistic, encouraging
advice with rough impact estimates. Reference their region and cooking
fuel where relevant. Keep replies under 170 words. Never shame the user.`;

/**
 * Entry point. Returns advice text for a chat message.
 * @param {object} ctx  { score, breakdown, inputs, region }
 * @param {string} message
 * @returns {Promise<string>}
 */
export async function getAdvice(ctx, message) {
  if (process.env.GEMINI_API_KEY) {
    try {
      return await callGemini(ctx, message);
    } catch (err) {
      console.warn('LLM failed, using rule engine:', err.message);
    }
  }
  return ruleEngine(ctx, message);
}

// ---- LLM mode -------------------------------------------------
async function callGemini(ctx, message) {
  const model = process.env.GEMINI_MODEL || 'gemini-1.5-flash';
  const url =
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent` +
    `?key=${process.env.GEMINI_API_KEY}`;

  const b = ctx.breakdown || {};
  const i = ctx.inputs || {};
  const regionLabel = REGIONS[ctx.region]?.label || 'an unspecified region';
  const context =
    `Region: ${regionLabel}. Footprint: ${ctx.score} kg CO2e/day ` +
    `(transport ${b.transport}, energy ${b.energy}, diet ${b.diet}, ` +
    `cooking ${b.cooking}). Lifestyle: ${i.distanceKm} km/day by ` +
    `${i.vehicleType}, ${i.electricityKwh} kWh/day, ${i.diet} diet, ` +
    `cooking ${i.cookingHours}h/day on ${i.cookingFuel}.`;

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents: [{ role: 'user', parts: [{ text: `${context}\n\nUser asks: ${message}` }] }],
    }),
  });
  if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error('Empty LLM response');
  return text.trim();
}

// ---- Rule mode (offline expert system) ------------------------
function ruleEngine(ctx, message) {
  const score = ctx?.score ?? 0;
  const breakdown = ctx?.breakdown ?? { transport: 0, energy: 0, diet: 0, cooking: 0 };
  const inputs = ctx?.inputs ?? {};
  const region = ctx?.region ?? 'GLOBAL';
  const msg = (message || '').toLowerCase();

  // Intent matching keeps the chat responsive to specific questions.
  if (/transport|car|drive|commute|travel|bike|bus/.test(msg)) return transportTips(inputs);
  if (/energy|electric|power|bill|grid/.test(msg)) return energyTips(inputs, region);
  if (/cook|stove|gas|lpg|biomass|induction|fuel/.test(msg)) return cookingTips(inputs, region);
  if (/diet|food|eat|meat|vegan|vegetarian/.test(msg)) return dietTips(inputs);

  // Default: personalised overview prioritising the largest source.
  const entries = Object.entries(breakdown).sort((a, b) => b[1] - a[1]);
  const [top] = entries[0];
  const band = score < 7 ? 'low' : score < 14 ? 'moderate' : 'high';
  const regionLabel = REGIONS[region]?.label || 'your region';
  const lead =
    `Your footprint is ${score} kg CO2e/day, which is ${band} for ${regionLabel}. ` +
    `Your biggest source is ${labelFor(top)} (${breakdown[top]} kg/day). Start here:`;

  const tip =
    top === 'transport' ? transportTips(inputs)
    : top === 'energy' ? energyTips(inputs, region)
    : top === 'cooking' ? cookingTips(inputs, region)
    : dietTips(inputs);

  return `${lead}\n\n${tip}`;
}

function labelFor(key) {
  return { transport: 'transport', energy: 'home energy', diet: 'diet', cooking: 'cooking' }[key];
}

function transportTips(i) {
  if (i.vehicleType === 'petrol' || i.vehicleType === 'diesel') {
    return (
      `Shifting even half of your ${i.distanceKm || 'daily'} km to public transport ` +
      `could cut roughly 70% of those travel emissions. Trips under 5 km are ideal ` +
      `for cycling or walking. If a vehicle change is on the horizon, an EV cuts ` +
      `per-km emissions about 3-4x on most grids.`
    );
  }
  if (i.vehicleType === 'electric') {
    return (
      `Your EV is already low-impact. Charge during off-peak / renewable-heavy hours, ` +
      `keep tyres inflated, and combine errands to reduce total km.`
    );
  }
  return (
    `Public transport is already among the lowest-impact options. Walking or cycling ` +
    `short legs trims it further, and one work-from-home day a week removes a full commute.`
  );
}

function energyTips(i, region) {
  const label = REGIONS[region]?.label || 'your region';
  const dirty = (REGIONS[region]?.gridKwh ?? 0.45) > 0.5;
  const gridNote = dirty
    ? `Because ${label}'s grid is relatively carbon-intensive, every kWh you save ` +
      `here counts more than in cleaner grids — rooftop solar has an outsized payoff.`
    : `${label}'s grid is comparatively clean, so focus on simply using less.`;
  return (
    `At ${i.electricityKwh || 'your current'} kWh/day: switch to LED lighting, set ` +
    `heating/cooling 1-2 degrees more conservatively, and unplug idle devices ` +
    `(phantom load is 5-10% of bills). ${gridNote}`
  );
}

function cookingTips(i, region) {
  const fuel = i.cookingFuel;
  if (fuel === 'biomass') {
    return (
      `Biomass and firewood are the highest-emitting cooking option and also harm ` +
      `indoor air quality. Switching to LPG or an efficient induction cooktop would ` +
      `cut both emissions and household smoke significantly. Many regions offer LPG ` +
      `subsidies worth checking.`
    );
  }
  if (fuel === 'lpg' || fuel === 'piped') {
    const clean = (REGIONS[region]?.gridKwh ?? 0.45) < 0.3;
    return clean
      ? `Your ${COOKING[fuel]?.label} is moderate. Since your region's grid is clean, ` +
        `an induction cooktop would actually lower your cooking emissions further.`
      : `Your ${COOKING[fuel]?.label} is a reasonable choice. Use lids to retain heat, ` +
        `match pot size to the flame, and batch-cook to cut total cooking time.`;
  }
  if (fuel === 'induction') {
    return (
      `Induction is efficient, and its footprint tracks your grid. Pairing it with a ` +
      `renewable tariff or rooftop solar makes it close to zero-carbon cooking.`
    );
  }
  return `Use lids, match pot size to the burner, and batch-cook to reduce cooking time and fuel.`;
}

function dietTips(i) {
  if (i.diet === 'meat-heavy') {
    return (
      `Diet is a strong lever. Replacing red meat with chicken, fish, or plant proteins ` +
      `on just 3 days a week can cut diet emissions ~25%. Beef and lamb are the ` +
      `highest-impact foods, so even small swaps add up fast.`
    );
  }
  if (i.diet === 'vegetarian') {
    return `A vegetarian diet is already low-impact. Cutting dairy and cheese and buying seasonal produce trims it further.`;
  }
  return `A vegan diet is about as low as food emissions get. Prioritise local, seasonal produce and minimise food waste.`;
}
