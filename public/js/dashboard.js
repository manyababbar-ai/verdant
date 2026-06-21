// public/js/dashboard.js
// ------------------------------------------------------------
// Dashboard controller.
//   - Guards the page (redirect to login if not authenticated)
//   - Fetches emission factors ONCE from /api/factors (single
//     source of truth) and builds all dropdowns from them
//   - Runs the calculator (instant local estimate, then the
//     authoritative server value + saved report)
//   - Powers the AI chat with the latest footprint as context
//   - Lists saved reports newest-first and supports delete
//
// DOM elements are cached once up front to avoid repeated lookups.
// ------------------------------------------------------------
const $ = (id) => document.getElementById(id);

// Cache every element we touch more than once.
const el = {
  greeting: $('user-greeting'),
  region: $('region'), vehicle: $('vehicle'), diet: $('diet'), cookingFuel: $('cookingFuel'),
  distance: $('distance'), electricity: $('electricity'), cookingHours: $('cookingHours'),
  calcForm: $('calc-form'),
  emptyResult: $('empty-result'), result: $('result'),
  gauge: $('gauge'), gaugeNum: $('gauge-num'), band: $('band'),
  regionNote: $('region-note'), breakdown: $('breakdown'),
  chatLog: $('chat-log'), chatForm: $('chat-form'), chatInput: $('chat-input'), quickPrompts: $('quick-prompts'),
  reportsList: $('reports-list'), reportsEmpty: $('reports-empty'), reportsCount: $('reports-count'),
};

let FACTORS = null;        // fetched once
let lastContext = null;    // latest calculation, used as chat context
const GAUGE_CIRCUMFERENCE = 326.7; // 2πr, r=52
const GAUGE_MAX = 30;      // kg/day mapped to a full ring

// ---- Auth guard --------------------------------------------------
async function loadUser() {
  try {
    const res = await fetch('/api/auth/me');
    if (!res.ok) throw new Error();
    const { user } = await res.json();
    el.greeting.textContent = `Hi, ${user.name.split(' ')[0]}`;
  } catch { location.href = '/'; }
}

$('logout-btn').addEventListener('click', async () => {
  await fetch('/api/auth/logout', { method: 'POST' });
  location.href = '/';
});

// ---- Build dropdowns from the single source of truth -------------
function option(value, label) {
  const o = document.createElement('option');
  o.value = value; o.textContent = label;
  return o;
}
function populateSelects() {
  for (const [k, v] of Object.entries(FACTORS.REGIONS)) el.region.appendChild(option(k, v.label));
  el.region.value = 'IN'; // sensible default for the target users
  for (const [k, v] of Object.entries(FACTORS.TRANSPORT)) el.vehicle.appendChild(option(k, v.label));
  el.vehicle.value = 'petrol';
  for (const [k, v] of Object.entries(FACTORS.DIET)) el.diet.appendChild(option(k, v.label));
  el.diet.value = 'meat-heavy';
  for (const [k, v] of Object.entries(FACTORS.COOKING)) el.cookingFuel.appendChild(option(k, v.label));
  el.cookingFuel.value = 'lpg';
}

// ---- Local estimate (mirrors server math using fetched factors) --
function localCalculate(input) {
  const r = (n) => Math.round(n * 100) / 100;
  const region = FACTORS.REGIONS[input.region] ? input.region : 'GLOBAL';
  const grid = FACTORS.REGIONS[region].gridKwh;
  const cook = FACTORS.COOKING[input.cookingFuel] || FACTORS.COOKING.lpg;
  const cookingPerHour = cook.gridBased ? cook.kwhPerHour * grid : cook.perHour;
  const breakdown = {
    transport: r(input.distanceKm * (FACTORS.TRANSPORT[input.vehicleType]?.perKm ?? 0.192)),
    energy: r(input.electricityKwh * grid),
    diet: r(FACTORS.DIET[input.diet]?.perDay ?? 7.2),
    cooking: r(input.cookingHours * cookingPerHour),
  };
  return { score: r(breakdown.transport + breakdown.energy + breakdown.diet + breakdown.cooking), breakdown, region };
}

// ---- Render result + animate gauge -------------------------------
const CATS = [
  { key: 'transport', label: 'Transport', color: '#f5b53d' },
  { key: 'energy', label: 'Home energy', color: '#2bb673' },
  { key: 'cooking', label: 'Cooking', color: '#5fd0e0' },
  { key: 'diet', label: 'Diet', color: '#8fe3bb' },
];

function renderResult({ score, breakdown, region }, inputs) {
  el.emptyResult.classList.add('hidden');
  el.result.classList.remove('hidden');

  // Gauge: clamp to GAUGE_MAX so the ring stays meaningful.
  const frac = Math.min(score / GAUGE_MAX, 1);
  el.gauge.style.strokeDashoffset = String(GAUGE_CIRCUMFERENCE * (1 - frac));
  el.gaugeNum.textContent = score;

  const [label, color] = score < 7 ? ['Low', '#2bb673'] : score < 14 ? ['Moderate', '#f5b53d'] : ['High', '#ff6b5e'];
  el.gauge.setAttribute('stroke', color);
  el.band.textContent = label;
  el.band.style.backgroundColor = color;
  el.band.style.color = '#06120d';

  const regionLabel = FACTORS.REGIONS[region]?.label || region;
  el.regionNote.textContent = `Based on ${regionLabel}'s grid intensity (${FACTORS.REGIONS[region]?.gridKwh} kg/kWh).`;

  // Breakdown bars.
  const max = Math.max(...CATS.map((c) => breakdown[c.key] || 0), 0.01);
  el.breakdown.innerHTML = '';
  for (const c of CATS) {
    const val = breakdown[c.key] || 0;
    const row = document.createElement('div');
    row.innerHTML = `
      <div class="flex justify-between mb-1"><span>${c.label}</span><span>${val} kg</span></div>
      <div class="h-2 rounded-full bg-[#18352a]"><div class="h-2 rounded-full" style="width:${(val / max) * 100}%;background:${c.color}"></div></div>`;
    el.breakdown.appendChild(row);
  }

  lastContext = { score, breakdown, inputs, region };
}

// ---- Calculate ---------------------------------------------------
function readInputs() {
  return {
    region: el.region.value,
    distanceKm: parseFloat(el.distance.value) || 0,
    vehicleType: el.vehicle.value,
    electricityKwh: parseFloat(el.electricity.value) || 0,
    diet: el.diet.value,
    cookingFuel: el.cookingFuel.value,
    cookingHours: parseFloat(el.cookingHours.value) || 0,
  };
}

el.calcForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const inputs = readInputs();
  renderResult(localCalculate(inputs), inputs); // instant feedback

  try {
    const res = await fetch('/api/calculate', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(inputs),
    });
    const data = await res.json();
    if (!res.ok) return; // local result already shown; validation message not fatal here
    renderResult({ score: data.score, breakdown: data.breakdown, region: data.region }, inputs);
    prependReport(data.report); // show the freshly saved report at the top
  } catch { /* offline-friendly: local result stands */ }
});

// ---- Chat --------------------------------------------------------
function addMessage(text, who) {
  const wrap = document.createElement('div');
  wrap.className = (who === 'user' ? 'flex justify-end' : 'flex justify-start') + ' fade-up';
  const bubble = document.createElement('div');
  bubble.className = who === 'user'
    ? 'max-w-[85%] rounded-2xl rounded-br-sm bg-[#2bb673] text-[#06120d] px-4 py-2.5 text-sm whitespace-pre-line'
    : 'max-w-[85%] rounded-2xl rounded-bl-sm bg-[#0f3d2e] border border-[#18352a] px-4 py-2.5 text-sm whitespace-pre-line';
  bubble.textContent = text;
  wrap.appendChild(bubble);
  el.chatLog.appendChild(wrap);
  el.chatLog.scrollTop = el.chatLog.scrollHeight;
  return bubble;
}

async function sendMessage(message) {
  if (!message.trim()) return;
  addMessage(message, 'user');
  const thinking = addMessage('Thinking…', 'ai');
  try {
    const res = await fetch('/api/chat', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, context: lastContext }),
    });
    const data = await res.json();
    thinking.textContent = res.ok ? data.reply : (data.error || 'Sorry, I could not respond.');
  } catch { thinking.textContent = 'Network error — please try again.'; }
}

el.chatForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const msg = el.chatInput.value; el.chatInput.value = '';
  sendMessage(msg);
});
el.quickPrompts.addEventListener('click', (e) => {
  const q = e.target?.dataset?.q; if (q) sendMessage(q);
});

// ---- Reports list ------------------------------------------------
function reportCard(r) {
  const date = new Date(r.createdAt).toLocaleString(undefined,
    { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const regionLabel = FACTORS?.REGIONS[r.region]?.label || r.region;
  const wrap = document.createElement('div');
  wrap.className = 'fade-up flex items-center justify-between gap-4 rounded-xl bg-[#0f3d2e] border border-[#18352a] px-4 py-3';
  wrap.dataset.id = r.id;
  wrap.innerHTML = `
    <div class="min-w-0">
      <div class="flex items-baseline gap-2">
        <span class="font-display text-lg font-bold text-[#34cf85]">${r.score}</span>
        <span class="text-xs text-[#9cc3b2]">kg CO₂e/day</span>
      </div>
      <p class="text-xs text-[#9cc3b2] truncate">${regionLabel} · ${r.inputs.vehicleType} · ${r.inputs.diet} · ${r.inputs.cookingFuel} · ${date}</p>
    </div>
    <button class="icon-btn w-9 h-9 shrink-0" aria-label="Delete this report" title="Delete">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
        <path d="M3 6h18M8 6V4a2 2 0 012-2h4a2 2 0 012 2v2m2 0v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6"/>
      </svg>
    </button>`;
  wrap.querySelector('button').addEventListener('click', () => deleteReport(r.id, wrap));
  return wrap;
}

function refreshReportsMeta() {
  const count = el.reportsList.querySelectorAll('[data-id]').length;
  el.reportsEmpty.classList.toggle('hidden', count > 0);
  el.reportsCount.textContent = count ? `${count} saved` : '';
}

function prependReport(r) {
  el.reportsList.insertBefore(reportCard(r), el.reportsList.firstChild);
  refreshReportsMeta();
}

async function loadReports() {
  try {
    const { reports } = await (await fetch('/api/reports')).json();
    el.reportsList.querySelectorAll('[data-id]').forEach((n) => n.remove());
    for (const r of reports) el.reportsList.appendChild(reportCard(r)); // already newest-first
    refreshReportsMeta();
  } catch { /* leave the empty state */ }
}

async function deleteReport(id, node) {
  // Optimistic removal with rollback if the server rejects.
  const next = node.nextSibling;
  node.remove(); refreshReportsMeta();
  try {
    const res = await fetch(`/api/reports/${id}`, { method: 'DELETE' });
    if (!res.ok) throw new Error();
  } catch {
    el.reportsList.insertBefore(node, next); // rollback
    refreshReportsMeta();
  }
}

// ---- Init --------------------------------------------------------
(async function init() {
  await loadUser();
  try {
    FACTORS = await (await fetch('/api/factors')).json();
    populateSelects();
  } catch {
    addMessage('Could not load emission factors. Please refresh.', 'ai');
    return;
  }
  addMessage("Hi! I'm your sustainability assistant. Calculate your footprint, then ask me how to lower it — I'll tailor advice to your region and cooking fuel.", 'ai');
  loadReports();
})();
