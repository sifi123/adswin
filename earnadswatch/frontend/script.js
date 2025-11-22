// script.js - Backend Connected Ads Watch & Earn App (Full JS)

// API base - change to your production URL when ready
const apiBase = 'http://localhost:4000/api';

const AppState = {
  currentUser: null,
  currentAd: null,
  adTimer: null,
  adsData: [], // will be filled from backend
};

/* ============================
   Helper: API Request Wrapper
   ============================ */
async function apiRequest(path, method = 'GET', body = null, token = null) {
  const opts = { method, headers: {} };
  if (body) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  if (token) opts.headers['Authorization'] = 'Bearer ' + token;

  const res = await fetch(apiBase + path, opts);
  let data;
  try {
    data = await res.json();
  } catch (e) {
    // if response not JSON
    if (!res.ok) throw { error: 'Server error' };
    return {};
  }
  if (!res.ok) throw data;
  return data;
}

/* ============================
   Initialization
   ============================ */
document.addEventListener('DOMContentLoaded', async () => {
  initializeEventListeners();
  await restoreSession();
  if (AppState.currentUser) {
    showDashboard();
    updateDashboardStats();
  } else {
    showLoginPage();
  }
});

/* Restore session using token -> /me */
async function restoreSession() {
  const token = localStorage.getItem('adsapp_token');
  if (!token) {
    // no session
    return;
  }
  try {
    const data = await apiRequest('/me', 'GET', null, token);
    AppState.currentUser = data.user;
    localStorage.setItem('adsapp_user', JSON.stringify(data.user));
  } catch (err) {
    console.warn('Session restore failed:', err);
    // invalid token: clear storage
    localStorage.removeItem('adsapp_token');
    localStorage.removeItem('adsapp_user');
    AppState.currentUser = null;
  }
}

/* ============================
   Auth (Signup / Login / Logout)
   ============================ */

async function handleSignup(e) {
  e.preventDefault();
  const name = document.getElementById('signupName').value.trim();
  const email = document.getElementById('signupEmail').value.trim().toLowerCase();
  const password = document.getElementById('signupPassword').value;
  const referralCode = document.getElementById('signupReferral').value.trim().toUpperCase();

  if (!name || !email || !password) {
    showToast('Please complete all fields', 'error');
    return;
  }

  try {
    const data = await apiRequest('/signup', 'POST', { name, email, password, referralCode });
    // server returns token + user
    localStorage.setItem('adsapp_token', data.token);
    localStorage.setItem('adsapp_user', JSON.stringify(data.user));
    AppState.currentUser = data.user;
    showToast('Account created!', 'success');
    showDashboard();
    updateDashboardStats();
  } catch (err) {
    console.error(err);
    showToast(err.error || err.message || 'Signup failed', 'error');
  }
}

async function handleLogin(e) {
  e.preventDefault();
  const email = document.getElementById('loginEmail').value.trim().toLowerCase();
  const password = document.getElementById('loginPassword').value;

  if (!email || !password) {
    showToast('Enter email and password', 'error');
    return;
  }

  try {
    const data = await apiRequest('/login', 'POST', { email, password });
    localStorage.setItem('adsapp_token', data.token);
    localStorage.setItem('adsapp_user', JSON.stringify(data.user));
    AppState.currentUser = data.user;
    showToast('Welcome back!', 'success');
    showDashboard();
    updateDashboardStats();
  } catch (err) {
    console.error(err);
    showToast(err.error || err.message || 'Login failed', 'error');
  }
}

function handleLogout() {
  localStorage.removeItem('adsapp_token');
  localStorage.removeItem('adsapp_user');
  AppState.currentUser = null;
  showToast('Logged out successfully', 'success');
  setTimeout(() => showLoginPage(), 600);
}

/* ============================
   Navigation / Pages
   ============================ */
function showPage(pageName) {
  document.querySelectorAll('.auth-page, .page-content').forEach(p => p.classList.remove('active'));
  const pageMap = {
    login: 'loginPage',
    signup: 'signupPage',
    dashboard: 'dashboardPage',
    'watch-ads': 'watchAdsPage',
    'daily-bonus': 'dailyBonusPage',
    referral: 'referralPage',
    withdraw: 'withdrawPage',
    contact: 'contactPage',
  };
  const pageId = pageMap[pageName];
  if (pageId) {
    document.getElementById(pageId).classList.add('active');
    if (pageName === 'dashboard') updateDashboardStats();
    if (pageName === 'watch-ads') renderAdsList();
    if (pageName === 'daily-bonus') updateDailyBonusUI();
    if (pageName === 'referral') updateReferralInfo();
    if (pageName === 'withdraw') updateWithdrawPage();
  }
  document.getElementById('mainNav')?.classList.remove('active');
}
function showLoginPage() {
  document.getElementById('mainHeader')?.classList.add('hidden');
  document.getElementById('mainFooter')?.classList.add('hidden');
  showPage('login');
}
function showDashboard() {
  document.getElementById('mainHeader')?.classList.remove('hidden');
  document.getElementById('mainFooter')?.classList.remove('hidden');
  showPage('dashboard');
}

/* ============================
   Event Listeners
   ============================ */
function initializeEventListeners() {
  // forms
  document.getElementById('loginForm')?.addEventListener('submit', handleLogin);
  document.getElementById('signupForm')?.addEventListener('submit', handleSignup);
  document.getElementById('logoutBtn')?.addEventListener('click', handleLogout);
  document.getElementById('showSignup')?.addEventListener('click', (e) => { e.preventDefault(); showPage('signup'); });
  document.getElementById('showLogin')?.addEventListener('click', (e) => { e.preventDefault(); showPage('login'); });

  // nav links
  document.querySelectorAll('[data-page]').forEach(link => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      const page = e.currentTarget.getAttribute('data-page');
      showPage(page);
    });
  });

  document.getElementById('menuToggle')?.addEventListener('click', () => {
    document.getElementById('mainNav')?.classList.toggle('active');
  });

  document.getElementById('claimBonusBtn')?.addEventListener('click', handleDailyBonus);
  document.getElementById('copyCodeBtn')?.addEventListener('click', copyReferralCode);
  document.getElementById('withdrawForm')?.addEventListener('submit', handleWithdrawRequest);
  document.getElementById('contactForm')?.addEventListener('submit', handleContactForm);
  document.getElementById('claimAdBtn')?.addEventListener('click', claimAdReward);
}

/* ============================
   Dashboard / Stats (client shows values; server is source of truth)
   ============================ */
function updateDashboardStats() {
  if (!AppState.currentUser) return;
  document.getElementById('userName') && (document.getElementById('userName').textContent = AppState.currentUser.name);
  document.getElementById('statCoins') && (document.getElementById('statCoins').textContent = AppState.currentUser.coins ?? 0);
  document.getElementById('statBalance') && (document.getElementById('statBalance').textContent = parseFloat(AppState.currentUser.balance ?? 0).toFixed(2));
  document.getElementById('statReferrals') && (document.getElementById('statReferrals').textContent = AppState.currentUser.referrals ?? 0);
  document.getElementById('statAdsWatched') && (document.getElementById('statAdsWatched').textContent = AppState.currentUser.adsWatched ?? 0);
}

/* ============================
   Ads: fetch, show, play, claim
   ============================ */
async function renderAdsList() {
  try {
    const token = localStorage.getItem('adsapp_token');
    const data = await apiRequest('/ads', 'GET', null, token);
    AppState.adsData = data.ads || [];
    const adsList = document.getElementById('adsList');
    if (!adsList) return;
    adsList.innerHTML = '';
    AppState.adsData.forEach(ad => {
      const adCard = document.createElement('div');
      adCard.className = 'ad-card';
      adCard.innerHTML = `
        <div class="ad-card-header">
          <div class="ad-thumbnail">${ad.icon ?? '📺'}</div>
          <div class="ad-card-info">
            <h3>${escapeHtml(ad.title)}</h3>
            <div class="ad-card-meta"><span>⏱️ ${ad.duration}s</span></div>
          </div>
        </div>
        <div class="ad-card-footer">
          <span class="ad-reward">+${ad.reward} coins</span>
          <button class="btn btn-primary btn-small">Watch</button>
        </div>
      `;
      adCard.querySelector('button').addEventListener('click', () => startAdPlayer(ad));
      adsList.appendChild(adCard);
    });
  } catch (err) {
    console.error('Render ads failed', err);
    showToast('Failed to load ads', 'error');
  }
}

function startAdPlayer(ad) {
  AppState.currentAd = ad;
  const modal = document.getElementById('adPlayerModal');
  modal && modal.classList.add('active');
  document.getElementById('adReward') && (document.getElementById('adReward').textContent = ad.reward);
  const claimBtn = document.getElementById('claimAdBtn');
  if (claimBtn) claimBtn.disabled = true;
  startAdTimer(ad.duration || 30);
}

function startAdTimer(duration) {
  clearInterval(AppState.adTimer);
  let timeLeft = duration;
  const timerText = document.getElementById('timerSeconds');
  const progressCircle = document.getElementById('timerProgress');
  const circumference = 283; // if using svg circle
  if (timerText) timerText.textContent = timeLeft;
  if (progressCircle) progressCircle.style.strokeDashoffset = '0';

  AppState.adTimer = setInterval(() => {
    timeLeft--;
    if (timerText) timerText.textContent = timeLeft;
    if (progressCircle) {
      const progress = (duration - timeLeft) / duration;
      const offset = circumference * (1 - progress);
      progressCircle.style.strokeDashoffset = offset;
    }
    if (timeLeft <= 0) {
      clearInterval(AppState.adTimer);
      const claimBtn = document.getElementById('claimAdBtn');
      if (claimBtn) claimBtn.disabled = false;
    }
  }, 1000);
}

async function claimAdReward() {
  if (!AppState.currentAd) return;
  const token = localStorage.getItem('adsapp_token');
  if (!token) { showToast('Please login', 'error'); return; }
  try {
    const res = await apiRequest('/ads/claim', 'POST', { adId: AppState.currentAd.id }, token);
    // server returns updated user
    AppState.currentUser = res.user;
    localStorage.setItem('adsapp_user', JSON.stringify(AppState.currentUser));
    updateDashboardStats();
    showToast(res.message || 'Reward claimed', 'success');
    document.getElementById('adPlayerModal')?.classList.remove('active');
    AppState.currentAd = null;
  } catch (err) {
    console.error('Claim error', err);
    showToast(err.error || err.message || 'Claim failed', 'error');
  }
}

/* ============================
   Daily Bonus (via backend)
   ============================ */
async function updateDailyBonusUI() {
  // refresh user data first
  await refreshCurrentUser();
  const claimBtn = document.getElementById('claimBonusBtn');
  const timerDiv = document.getElementById('bonusTimer');
  const countdownSpan = document.getElementById('bonusCountdown');

  if (!AppState.currentUser || !AppState.currentUser.lastBonusClaim) {
    claimBtn?.classList.remove('hidden');
    timerDiv?.classList.add('hidden');
    return;
  }

  const lastClaim = new Date(AppState.currentUser.lastBonusClaim);
  const now = new Date();
  const hoursPassed = (now - lastClaim) / (1000 * 60 * 60);

  if (hoursPassed >= 24) {
    claimBtn?.classList.remove('hidden');
    timerDiv?.classList.add('hidden');
  } else {
    claimBtn?.classList.add('hidden');
    timerDiv?.classList.remove('hidden');
    const nextClaim = new Date(lastClaim.getTime() + 24 * 60 * 60 * 1000);
    updateBonusCountdown(nextClaim, countdownSpan);
  }
}

function updateBonusCountdown(targetTime, element) {
  const updateTimer = () => {
    const now = new Date();
    const diff = targetTime - now;
    if (diff <= 0) {
      element && (element.textContent = '00:00:00');
      updateDailyBonusUI();
      return;
    }
    const hours = Math.floor(diff / (1000 * 60 * 60));
    const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
    const seconds = Math.floor((diff % (1000 * 60)) / 1000);
    element && (element.textContent = `${String(hours).padStart(2,'0')}:${String(minutes).padStart(2,'0')}:${String(seconds).padStart(2,'0')}`);
  };
  updateTimer();
  setInterval(updateTimer, 1000);
}

async function handleDailyBonus() {
  const token = localStorage.getItem('adsapp_token');
  if (!token) { showToast('Please login', 'error'); return; }
  try {
    const res = await apiRequest('/bonus/daily', 'POST', null, token);
    AppState.currentUser = res.user;
    localStorage.setItem('adsapp_user', JSON.stringify(AppState.currentUser));
    updateDashboardStats();
    showToast(res.message || 'Daily bonus claimed!', 'success');
    updateDailyBonusUI();
  } catch (err) {
    console.error('Daily bonus error', err);
    showToast(err.error || err.message || 'Unable to claim bonus', 'error');
  }
}

/* ============================
   Referral
   ============================ */
function updateReferralInfo() {
  if (!AppState.currentUser) return;
  document.getElementById('referralCode') && (document.getElementById('referralCode').textContent = AppState.currentUser.referralCode || '');
  document.getElementById('totalReferrals') && (document.getElementById('totalReferrals').textContent = AppState.currentUser.referrals || 0);
  document.getElementById('referralEarnings') && (document.getElementById('referralEarnings').textContent = AppState.currentUser.referralEarnings || 0);
}

function copyReferralCode() {
  if (!AppState.currentUser) return showToast('No referral code', 'error');
  const code = AppState.currentUser.referralCode;
  navigator.clipboard.writeText(code).then(() => showToast('Referral code copied!', 'success')).catch(() => showToast('Failed to copy', 'error'));
}

/* ============================
   Withdrawals (server-backed)
   ============================ */
async function updateWithdrawPage() {
  await refreshCurrentUser();
  document.getElementById('availableCoins') && (document.getElementById('availableCoins').textContent = AppState.currentUser.coins ?? 0);
  await renderWithdrawalHistory();
}

async function handleWithdrawRequest(e) {
  e.preventDefault();
  const amount = parseInt(document.getElementById('withdrawAmount').value);
  const method = document.getElementById('withdrawMethod').value;
  const account = document.getElementById('withdrawAccount').value.trim();

  if (!AppState.currentUser) { showToast('Please login', 'error'); return; }
  if (!amount || amount < 100) { // adjust min as per server rules (client shows 100)
    showToast('Minimum withdrawal is 100 coins', 'error');
    return;
  }
  if (amount > AppState.currentUser.coins) {
    showToast('Insufficient coins', 'error');
    return;
  }
  const token = localStorage.getItem('adsapp_token');
  try {
    const res = await apiRequest('/withdrawals', 'POST', { amount, method, account }, token);
    // server should return updated user or message
    if (res.user) {
      AppState.currentUser = res.user;
      localStorage.setItem('adsapp_user', JSON.stringify(AppState.currentUser));
    }
    showToast(res.message || 'Withdrawal requested', 'success');
    document.getElementById('withdrawForm')?.reset();
    await updateWithdrawPage();
  } catch (err) {
    console.error('Withdraw error', err);
    showToast(err.error || err.message || 'Withdrawal failed', 'error');
  }
}

async function renderWithdrawalHistory() {
  const historyDiv = document.getElementById('withdrawalHistory');
  if (!historyDiv) return;
  try {
    const token = localStorage.getItem('adsapp_token');
    const res = await apiRequest('/withdrawals', 'GET', null, token);
    const userWithdrawals = (res.withdrawals || []).filter(w => w.userId === AppState.currentUser?.id);
    if (userWithdrawals.length === 0) {
      historyDiv.innerHTML = '<p class="empty-state">No withdrawal requests yet</p>';
      return;
    }
    historyDiv.innerHTML = userWithdrawals.map(w => `
      <div class="history-item">
        <div class="history-header">
          <span class="history-amount">${w.amount} coins</span>
          <span class="history-status ${w.status}">${escapeHtml(w.status)}</span>
        </div>
        <div class="history-details">
          <div>${escapeHtml(w.method)} • ${new Date(w.createdAt).toLocaleDateString()}</div>
        </div>
      </div>
    `).join('');
  } catch (err) {
    console.error('Fetch withdrawals failed', err);
    historyDiv.innerHTML = '<p class="empty-state">Unable to load history</p>';
  }
}

/* ============================
   Contact Form
   ============================ */
async function handleContactForm(e) {
  e.preventDefault();
  const name = document.getElementById('contactName')?.value || '';
  const email = document.getElementById('contactEmail')?.value || '';
  const message = document.getElementById('contactMessage')?.value || '';

  try {
    const res = await apiRequest('/contact', 'POST', { name, email, message });
    showToast(res.message || 'Message sent successfully! We will respond soon.', 'success');
    document.getElementById('contactForm')?.reset();
  } catch (err) {
    console.error('Contact failed', err);
    showToast(err.error || err.message || 'Failed to send message', 'error');
  }
}

/* ============================
   Utilities
   ============================ */
async function refreshCurrentUser() {
  const token = localStorage.getItem('adsapp_token');
  if (!token) return;
  try {
    const res = await apiRequest('/me', 'GET', null, token);
    AppState.currentUser = res.user;
    localStorage.setItem('adsapp_user', JSON.stringify(AppState.currentUser));
    updateDashboardStats();
  } catch (err) {
    console.warn('refresh user failed', err);
  }
}

function escapeHtml(str) {
  if (!str && str !== 0) return '';
  return String(str).replace(/[&<>"'`=\/]/g, s => {
    return ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
      '/': '&#x2F;',
      '`': '&#x60;',
      '=': '&#x3D;'
    })[s];
  });
}

function showToast(message, type = 'success') {
  const toast = document.getElementById('toast');
  if (!toast) {
    // fallback alert
    if (type === 'error') alert('Error: ' + message);
    else console.log(message);
    return;
  }
  toast.textContent = message;
  toast.className = `toast ${type} show`;
  setTimeout(() => toast.classList.remove('show'), 3000);
}

/* (Optional) SVG timer gradient injection kept for UI support */
(function addSvgGradientIfNeeded() {
  const svg = document.querySelector('.timer-circle svg');
  if (!svg) return;
  const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
  const gradient = document.createElementNS('http://www.w3.org/2000/svg', 'linearGradient');
  gradient.setAttribute('id', 'gradient');
  gradient.setAttribute('x1', '0%');
  gradient.setAttribute('y1', '0%');
  gradient.setAttribute('x2', '100%');
  gradient.setAttribute('y2', '100%');
  const stop1 = document.createElementNS('http://www.w3.org/2000/svg', 'stop');
  stop1.setAttribute('offset', '0%');
  stop1.setAttribute('style', 'stop-color:#667eea;stop-opacity:1');
  const stop2 = document.createElementNS('http://www.w3.org/2000/svg', 'stop');
  stop2.setAttribute('offset', '100%');
  stop2.setAttribute('style', 'stop-color:#764ba2;stop-opacity:1');
  gradient.appendChild(stop1);
  gradient.appendChild(stop2);
  defs.appendChild(gradient);
  svg.appendChild(defs);
})();

/* ============================
   End of file
   ============================ */
