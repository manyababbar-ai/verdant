// public/js/auth.js
// ------------------------------------------------------------
// Login / signup: tab switching, client validation mirroring the
// server, and Google Identity Services. On success the server sets
// an httpOnly cookie and we go to the dashboard.
// ------------------------------------------------------------
const $ = (id) => document.getElementById(id);
const els = {
  tabLogin: $('tab-login'), tabSignup: $('tab-signup'),
  formLogin: $('form-login'), formSignup: $('form-signup'), banner: $('banner'),
};

function showTab(which) {
  const isLogin = which === 'login';
  els.formLogin.classList.toggle('hidden', !isLogin);
  els.formSignup.classList.toggle('hidden', isLogin);
  els.tabLogin.setAttribute('aria-selected', String(isLogin));
  els.tabSignup.setAttribute('aria-selected', String(!isLogin));
  const on = 'bg-[#2bb673] text-[#06120d]', off = 'text-[#9cc3b2]';
  const base = 'flex-1 py-2.5 rounded-lg text-sm font-semibold transition ';
  els.tabLogin.className = base + (isLogin ? on : off);
  els.tabSignup.className = base + (isLogin ? off : on);
  hideBanner();
}
els.tabLogin.addEventListener('click', () => showTab('login'));
els.tabSignup.addEventListener('click', () => showTab('signup'));

const showBanner = (m) => { els.banner.textContent = m; els.banner.classList.remove('hidden'); };
const hideBanner = () => els.banner.classList.add('hidden');

async function postJSON(url, body) {
  const res = await fetch(url, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Something went wrong.');
  return data;
}

els.formLogin.addEventListener('submit', async (e) => {
  e.preventDefault(); hideBanner();
  const email = $('login-email').value.trim(), password = $('login-password').value;
  if (!email || !password) return showBanner('Please enter your email and password.');
  const btn = els.formLogin.querySelector('button[type=submit]'); btn.disabled = true;
  try { await postJSON('/api/auth/login', { email, password }); location.href = '/dashboard.html'; }
  catch (err) { showBanner(err.message); } finally { btn.disabled = false; }
});

els.formSignup.addEventListener('submit', async (e) => {
  e.preventDefault(); hideBanner();
  const name = $('signup-name').value.trim(), email = $('signup-email').value.trim(), password = $('signup-password').value;
  if (name.length < 2) return showBanner('Please enter your name.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return showBanner('Please enter a valid email.');
  if (password.length < 8) return showBanner('Password must be at least 8 characters.');
  if (!/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) return showBanner('Password needs at least one letter and one number.');
  const btn = els.formSignup.querySelector('button[type=submit]'); btn.disabled = true;
  try { await postJSON('/api/auth/signup', { name, email, password }); location.href = '/dashboard.html'; }
  catch (err) { showBanner(err.message); } finally { btn.disabled = false; }
});

async function handleGoogle(response) {
  hideBanner();
  try { await postJSON('/api/auth/google', { credential: response.credential }); location.href = '/dashboard.html'; }
  catch (err) { showBanner(err.message); }
}

async function initGoogle() {
  let clientId = '';
  try { clientId = (await (await fetch('/api/auth/config')).json()).googleClientId; }
  catch { return; }
  if (!clientId || !window.google) return;
  google.accounts.id.initialize({ client_id: clientId, callback: handleGoogle });
  google.accounts.id.renderButton($('google-btn'),
    { theme: 'filled_black', size: 'large', shape: 'pill', text: 'continue_with', width: 320 });
}

let tries = 0;
const t = setInterval(() => { if (window.google || tries++ > 40) { clearInterval(t); initGoogle(); } }, 100);
