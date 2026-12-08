// ============================================================
// Ideal Home - Firebase Realtime Database & Pro Mess Manager
// ============================================================

const FIREBASE_CONFIG = {
  apiKey: "AIzaSyDULPuKrGYLa7YeR_OcZvefLZ0uFPoUeSQ",
  authDomain: "ideal-home-c884e.firebaseapp.com",
  databaseURL: "https://ideal-home-c884e-default-rtdb.firebaseio.com",
  projectId: "ideal-home-c884e",
  storageBucket: "ideal-home-c884e.firebasestorage.app",
  messagingSenderId: "1028678303516",
  appId: "1:1028678303516:web:7e39a9579e8ff9320044d9"
};

firebase.initializeApp(FIREBASE_CONFIG);
const db = firebase.database();
const dataRef = db.ref('messData');

const DEFAULT_MONTHLY_FEE = 4000;
const DEFAULT_BIBIDH_DIVISOR = 7;
const BN_DAYS = ['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহঃ', 'শুক্র', 'শনি'];
const BN_MONTHS = ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'];
const BN_NUMS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

function toBnNum(n) {
  return String(n).split('').map(c => BN_NUMS[c] !== undefined ? BN_NUMS[c] : c).join('');
}

function roundMeal(n) {
  return Math.round((Number(n) || 0) * 10) / 10;
}

function fmtMeal(n) {
  const r = roundMeal(n);
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
}

function fmtMoney(n) {
  return Math.round(Number(n) || 0).toLocaleString('en-US');
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getTodayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatMonthBn(ym) {
  if (!ym || !ym.includes('-')) return ym || '';
  const [y, m] = ym.split('-');
  return `${BN_MONTHS[parseInt(m, 10) - 1] || m} ${y}`;
}

let state = {
  members: [],
  meals: {},
  expenses: [],
  deposits: [],
  bibidhExpenses: [],
  bibidhDeposits: [],
  notifications: [],
  adminCode: '1751',
  settings: {
    monthlyFee: DEFAULT_MONTHLY_FEE,
    bibidhDivisor: DEFAULT_BIBIDH_DIVISOR,
    lunchCutoff: '08:00',
    dinnerCutoff: '18:00'
  },
  selectedDate: getTodayStr(),
  selectedMonth: getTodayStr().slice(0, 7)
};

function getMonthlyFee() {
  const v = parseInt(state.settings?.monthlyFee, 10);
  return v >= 500 ? v : DEFAULT_MONTHLY_FEE;
}

function getMemberMonthlyFee(member) {
  if (member && member.monthlyFee !== undefined && member.monthlyFee !== null && member.monthlyFee !== '') {
    const v = parseInt(member.monthlyFee, 10);
    if (!isNaN(v) && v >= 0) return v;
  }
  return getMonthlyFee();
}

function getBibidhDivisor() {
  const v = parseInt(state.settings?.bibidhDivisor, 10);
  return v >= 1 ? v : DEFAULT_BIBIDH_DIVISOR;
}

function getLunchCutoff() {
  return /^\d{2}:\d{2}$/.test(state.settings?.lunchCutoff || '') ? state.settings.lunchCutoff : '08:00';
}

function getDinnerCutoff() {
  return /^\d{2}:\d{2}$/.test(state.settings?.dinnerCutoff || '') ? state.settings.dinnerCutoff : '18:00';
}

function getNowHHMM() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function formatCutoffBn(hhmm) {
  if (!hhmm || !hhmm.includes(':')) return hhmm || '';
  const [hStr, mStr] = hhmm.split(':');
  const h = parseInt(hStr, 10);
  const period = h < 5 ? 'রাত' : h < 12 ? 'সকাল' : h < 16 ? 'দুপুর' : h < 18 ? 'বিকাল' : h < 20 ? 'সন্ধ্যা' : 'রাত';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${period} ${toBnNum(h12)}:${toBnNum(mStr)}`;
}

function isPastCutoffForDate(date, slot) {
  const today = getTodayStr();
  if (date < today) {
    return { blocked: true, reason: 'আগের তারিখের মিল পরিবর্তন করা যাবে না (শুধু ম্যানেজার পারবেন)' };
  }
  if (date === today) {
    const cutoff = slot === 'day' ? getLunchCutoff() : getDinnerCutoff();
    if (getNowHHMM() >= cutoff) {
      const slotLabel = slot === 'day' ? 'দুপুরের' : 'রাতের';
      return {
        blocked: true,
        reason: `${formatCutoffBn(cutoff)}-এর পরে আজকের ${slotLabel} মিল বন্ধ করা যাবে না! (অটোমেটিক চালু থাকবে)`
      };
    }
  }
  return { blocked: false, reason: '' };
}

let currentLoggedInUser = null;
let isAdminUnlockedInSession = false;
let tempPhotoData = '';
let tempEditPhotoData = '';
let deferredPrompt = null;
let firebaseConnected = false;
let toastTimer = null;
let lastNotifCount = -1;
let currentAdminSubTab = 'overview';
let currentAdminChartMode = 'meals';
let currentBazaarFeedMode = 'mine';
let notifPanelOpen = false;

function showToast(msg, type = 'success') {
  const el = document.getElementById('app-toast');
  const msgEl = document.getElementById('app-toast-msg');
  const dot = document.getElementById('app-toast-dot');
  if (!el || !msgEl) return;
  msgEl.textContent = msg;
  dot.className = 'w-2.5 h-2.5 rounded-full shrink-0 ' + (
    type === 'error' ? 'bg-rose-500' : type === 'warn' ? 'bg-amber-400' : 'bg-emerald-400'
  );
  el.classList.remove('toast-hidden');
  el.classList.add('toast-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.classList.remove('toast-visible');
    el.classList.add('toast-hidden');
  }, 2800);
}

// PWA Install & Service Worker
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
});
function triggerPwaInstall() {
  if (deferredPrompt) {
    deferredPrompt.prompt();
    deferredPrompt.userChoice.then(() => { deferredPrompt = null; });
  } else {
    showToast('Chrome মেনু (⋮) থেকে "Install app" চাপুন বা APK ডাউনলোড করুন', 'warn');
  }
}

async function initApp() {
  loadLocalState();
  syncMonthPickers();
  const rf = document.getElementById('range-off-from');
  const rt = document.getElementById('range-off-to');
  if (rf) rf.value = getTodayStr();
  if (rt) rt.value = getTodayStr();
  setupEventListeners();
  setupFirebaseListener();
}

function syncMonthPickers() {
  const gp = document.getElementById('global-month-picker');
  const kp = document.getElementById('khata-month-picker');
  if (gp) gp.value = state.selectedMonth;
  if (kp) kp.value = state.selectedMonth;
}

function onGlobalMonthChange(newMonth) {
  if (!newMonth) return;
  state.selectedMonth = newMonth;
  syncMonthPickers();
  renderAll();
}

// Device Lock & Phone Helpers
function getDeviceId() {
  let id = localStorage.getItem('ih_device_id');
  if (!id) {
    id = 'dev_' + Date.now() + '_' + Math.random().toString(36).slice(2, 10);
    localStorage.setItem('ih_device_id', id);
  }
  return id;
}
function normalizePhone(phone) { return (phone || '').replace(/[\s\-()]/g, '').trim(); }
function getDeviceRegisteredMember() {
  const myDeviceId = getDeviceId();
  const savedRegId = localStorage.getItem('ih_registered_member_id');
  return state.members.find(m => (m.deviceId && m.deviceId === myDeviceId) || (savedRegId && m.id === savedRegId)) || null;
}

function updateSyncDot(status) {
  const dot = document.getElementById('header-sync-dot');
  if (!dot) return;
  if (status === 'live') {
    dot.className = 'absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-[#f2f5f3]';
    dot.title = 'Firebase Connected (Live)';
  } else if (status === 'offline') {
    dot.className = 'absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-rose-500 border-2 border-[#f2f5f3]';
    dot.title = 'Offline / Local Mode';
  } else {
    dot.className = 'absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-amber-400 border-2 border-[#f2f5f3]';
    dot.title = 'Connecting...';
  }
}

// Firebase Listener
function setupFirebaseListener() {
  dataRef.on('value', (snapshot) => {
    const data = snapshot.val();
    if (!data) { saveToFirebase(); return; }

    firebaseConnected = true;
    updateSyncDot('live');
    document.getElementById('loading-screen').classList.add('hidden');

    state.members = Array.isArray(data.members) ? data.members.filter(m => m && m !== '__EMPTY__') : [];
    state.meals = (data.meals && typeof data.meals === 'object') ? data.meals : {};
    delete state.meals.init;
    state.expenses = Array.isArray(data.expenses) ? data.expenses.filter(e => e && e !== '__EMPTY__') : [];
    state.deposits = Array.isArray(data.deposits) ? data.deposits.filter(d => d && d !== '__EMPTY__') : [];
    state.bibidhExpenses = Array.isArray(data.bibidhExpenses) ? data.bibidhExpenses.filter(b => b && b !== '__EMPTY__') : [];
    state.bibidhDeposits = Array.isArray(data.bibidhDeposits) ? data.bibidhDeposits.filter(b => b && b !== '__EMPTY__') : [];
    state.notifications = Array.isArray(data.notifications) ? data.notifications.filter(n => n && n !== '__EMPTY__') : [];
    if (data.adminCode) state.adminCode = data.adminCode;
    if (data.settings && typeof data.settings === 'object') {
      state.settings = {
        monthlyFee: parseInt(data.settings.monthlyFee, 10) || DEFAULT_MONTHLY_FEE,
        bibidhDivisor: parseInt(data.settings.bibidhDivisor, 10) || DEFAULT_BIBIDH_DIVISOR,
        lunchCutoff: /^\d{2}:\d{2}$/.test(data.settings.lunchCutoff || '') ? data.settings.lunchCutoff : '08:00',
        dinnerCutoff: /^\d{2}:\d{2}$/.test(data.settings.dinnerCutoff || '') ? data.settings.dinnerCutoff : '18:00'
      };
    }

    if (currentLoggedInUser) {
      const fresh = state.members.find(m => m.id === currentLoggedInUser.id);
      if (fresh) {
        currentLoggedInUser = fresh;
        if (fresh.isAdmin) isAdminUnlockedInSession = true;
        localStorage.setItem('ih_current_user', JSON.stringify(fresh));
      } else {
        currentLoggedInUser = null;
        isAdminUnlockedInSession = false;
        localStorage.removeItem('ih_current_user');
      }
    } else if (localStorage.getItem('ih_manual_logout') !== '1') {
      const devMember = getDeviceRegisteredMember();
      if (devMember) {
        currentLoggedInUser = devMember;
        if (devMember.isAdmin) isAdminUnlockedInSession = true;
        localStorage.setItem('ih_current_user', JSON.stringify(devMember));
      }
    }

    // Live OS/Phone notification + toast when manager gets a meal-off notification
    const unread = state.notifications.filter(n => !n.read).length;
    if (isAdminUnlockedInSession && lastNotifCount !== -1 && unread > lastNotifCount) {
      const latest = state.notifications[0];
      if (latest) {
        showToast(`🔔 ${latest.message}`, 'warn');
        sendPhoneAlert('Ideal Home — মিল বন্ধ হয়েছে', latest.message);
      }
    }
    lastNotifCount = unread;

    saveLocalOnly();
    populateLoginSelect();
    if (currentLoggedInUser) renderAll();
    evaluateScreen();
  }, () => {
    updateSyncDot('offline');
    document.getElementById('loading-screen').classList.add('hidden');
    evaluateScreen();
  });

  setTimeout(() => {
    document.getElementById('loading-screen').classList.add('hidden');
    if (!firebaseConnected) {
      updateSyncDot('offline');
      evaluateScreen();
    }
  }, 3000);
}

function saveToFirebase() {
  dataRef.set({
    members: state.members.length > 0 ? state.members : ['__EMPTY__'],
    meals: Object.keys(state.meals).length > 0 ? state.meals : { init: 'true' },
    expenses: state.expenses.length > 0 ? state.expenses : ['__EMPTY__'],
    deposits: state.deposits.length > 0 ? state.deposits : ['__EMPTY__'],
    bibidhExpenses: state.bibidhExpenses.length > 0 ? state.bibidhExpenses : ['__EMPTY__'],
    bibidhDeposits: state.bibidhDeposits.length > 0 ? state.bibidhDeposits : ['__EMPTY__'],
    notifications: state.notifications.length > 0 ? state.notifications.slice(0, 40) : ['__EMPTY__'],
    adminCode: state.adminCode,
    settings: state.settings
  }).catch(err => console.error('Save error:', err));
}

function saveState() {
  saveLocalOnly();
  saveToFirebase();
}

function loadLocalState() {
  const safeParse = (k, fallback) => {
    try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : fallback; }
    catch (e) { return fallback; }
  };

  state.members = safeParse('ih_members', []);
  state.meals = safeParse('ih_meals', {});
  state.expenses = safeParse('ih_expenses', []);
  state.deposits = safeParse('ih_deposits', []);
  state.bibidhExpenses = safeParse('ih_bibidh_exp', []);
  state.bibidhDeposits = safeParse('ih_bibidh_dep', []);
  state.notifications = safeParse('ih_notifications', []);
  const savedSettings = safeParse('ih_settings', null);
  if (savedSettings) state.settings = { ...state.settings, ...savedSettings };
  const savedAdminCode = localStorage.getItem('ih_admin_code');
  if (savedAdminCode) state.adminCode = savedAdminCode;

  const savedUser = safeParse('ih_current_user', null);
  if (savedUser) {
    currentLoggedInUser = savedUser;
    if (currentLoggedInUser.isAdmin) isAdminUnlockedInSession = true;
  }
}

function saveLocalOnly() {
  localStorage.setItem('ih_members', JSON.stringify(state.members));
  localStorage.setItem('ih_meals', JSON.stringify(state.meals));
  localStorage.setItem('ih_expenses', JSON.stringify(state.expenses));
  localStorage.setItem('ih_deposits', JSON.stringify(state.deposits));
  localStorage.setItem('ih_bibidh_exp', JSON.stringify(state.bibidhExpenses));
  localStorage.setItem('ih_bibidh_dep', JSON.stringify(state.bibidhDeposits));
  localStorage.setItem('ih_notifications', JSON.stringify(state.notifications));
  localStorage.setItem('ih_admin_code', state.adminCode);
  localStorage.setItem('ih_settings', JSON.stringify(state.settings));
}

// Native Phone / OS Push Notification Helpers
function sendPhoneAlert(title, body) {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.ready.then(reg => {
      reg.showNotification(title, {
        body,
        icon: './icon-192.png',
        badge: './icon-192.png',
        vibrate: [200, 100, 200],
        tag: 'ideal-home-meal-alert'
      });
    }).catch(() => {
      try { new Notification(title, { body, icon: './icon-192.png' }); } catch (e) {}
    });
  } else {
    try { new Notification(title, { body, icon: './icon-192.png' }); } catch (e) {}
  }
}

function requestPhoneNotificationAccess() {
  if (typeof Notification === 'undefined') {
    return showToast('এই ব্রাউজার ফোন নোটিফিকেশন সাপোর্ট করে না', 'error');
  }
  Notification.requestPermission().then(perm => {
    updatePhoneNotifButton();
    if (perm === 'granted') {
      sendPhoneAlert('Ideal Home অ্যালার্ট চালু হয়েছে', 'এখন থেকে কেউ মিল অফ করলে সরাসরি আপনার ফোনে মেসেজ/নোটিফিকেশন আসবে!');
      showToast('ফোন নোটিফিকেশন চালু হয়েছে ✓');
    } else {
      showToast('ফোনের Settings থেকে Notification Allow করে দিন', 'warn');
    }
  });
}

function updatePhoneNotifButton() {
  const btn = document.getElementById('btn-enable-phone-notif');
  if (!btn || typeof Notification === 'undefined') return;
  if (Notification.permission === 'granted') {
    btn.textContent = 'ফোনে চালু আছে ✓';
    btn.className = 'bg-emerald-600/20 border border-emerald-500/40 text-emerald-300 text-[11px] font-semibold px-2.5 py-1 rounded-lg';
  } else {
    btn.textContent = 'ফোনে অ্যালার্ট চালু করুন';
    btn.className = 'bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-semibold px-2.5 py-1 rounded-lg transition active:scale-95';
  }
}

function toggleNotifPanel() {
  notifPanelOpen = !notifPanelOpen;
  const list = document.getElementById('adm-notif-list');
  if (list) list.classList.toggle('hidden', !notifPanelOpen);
}

// Notification helper when a member turns meals OFF
function pushManagerNotification(message) {
  if (!currentLoggedInUser) return;
  const now = new Date();
  const timeStr = now.toLocaleTimeString('bn-BD', { hour: '2-digit', minute: '2-digit' });
  state.notifications.unshift({
    id: 'n_' + Date.now(),
    memberId: currentLoggedInUser.id,
    memberName: currentLoggedInUser.name,
    message,
    time: `${getTodayStr()} • ${timeStr}`,
    read: false
  });
  if (state.notifications.length > 40) state.notifications.length = 40;
}

function markAllNotifsRead() {
  state.notifications.forEach(n => { n.read = true; });
  saveState();
  renderAdminNotifications();
  showToast('সব নোটিফিকেশন পড়া হয়েছে');
}

function findNotifIndex(notifId, fallbackIdx) {
  if (notifId) {
    const byId = state.notifications.findIndex(n => n.id === notifId);
    if (byId !== -1) return byId;
  }
  if (typeof fallbackIdx === 'number' && fallbackIdx >= 0 && fallbackIdx < state.notifications.length) {
    return fallbackIdx;
  }
  return -1;
}

function markNotifRead(notifId, idx) {
  const i = findNotifIndex(notifId, idx);
  if (i === -1 || state.notifications[i].read) return;
  state.notifications[i].read = true;
  saveState();
  renderAdminNotifications();
}

function dismissNotification(notifId, idx) {
  const i = findNotifIndex(notifId, idx);
  if (i === -1) return;
  state.notifications.splice(i, 1);
  saveState();
  renderAdminNotifications();
  showToast('নোটিফিকেশন কেটে দেওয়া হয়েছে');
}

function clearReadNotifications() {
  const readCount = state.notifications.filter(n => n.read).length;
  if (readCount === 0) return showToast('পড়া হয়েছে এমন কোনো নোটিফিকেশন নেই', 'warn');
  state.notifications = state.notifications.filter(n => !n.read);
  saveState();
  renderAdminNotifications();
  showToast(`পড়া ${toBnNum(readCount)}টি নোটিফিকেশন কাটা হয়েছে`);
}

function clearAllNotifications() {
  if (state.notifications.length === 0) return;
  if (!confirm('সবগুলো নোটিফিকেশন কেটে দিতে চান?')) return;
  state.notifications = [];
  saveState();
  renderAdminNotifications();
  showToast('সব নোটিফিকেশন কেটে দেওয়া হয়েছে');
}

function isRunningInsideInstalledApp() {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches ||
    window.navigator.standalone === true ||
    document.referrer.startsWith('android-app://')
  );
}

function onDownloadApkGateClick() {
  showToast('অ্যাপ ডাউনলোড শুরু হয়েছে! ইনস্টল করে ওপেন করুন');
}

function enterAuthFromDownloadGate() {
  localStorage.setItem('ih_gate_passed', '1');
  evaluateScreen();
}

// Screen Evaluator
function evaluateScreen() {
  const gateScreen = document.getElementById('download-gate-screen');
  const authScreen = document.getElementById('auth-screen');
  const mainApp = document.getElementById('main-app');
  if (currentLoggedInUser) {
    gateScreen?.classList.add('hidden');
    authScreen.classList.add('hidden');
    mainApp.classList.remove('hidden');
    updateHeaderAndProfile();
    renderAll();
  } else if (!isRunningInsideInstalledApp() && !getDeviceRegisteredMember() && localStorage.getItem('ih_gate_passed') !== '1') {
    gateScreen?.classList.remove('hidden');
    authScreen.classList.add('hidden');
    mainApp.classList.add('hidden');
  } else {
    gateScreen?.classList.add('hidden');
    authScreen.classList.remove('hidden');
    mainApp.classList.add('hidden');
    populateLoginSelect();
    const devMember = getDeviceRegisteredMember();
    if (devMember) switchAuthTab('login');
    else switchAuthTab('register');
  }
}

function updateHeaderAndProfile() {
  if (!currentLoggedInUser) return;
  document.getElementById('topUserName').textContent = currentLoggedInUser.name;
  document.getElementById('topUserRole').textContent = currentLoggedInUser.isAdmin ? 'ম্যানেজার' : 'সদস্য';
  document.getElementById('topUserRole').className = currentLoggedInUser.isAdmin ? 'text-[10px] text-amber-700 font-bold leading-tight' : 'text-[10px] text-emerald-700 font-semibold leading-tight';
  document.getElementById('headerSubtitle').textContent = currentLoggedInUser.isAdmin ? 'ম্যানেজার মোড' : 'ব্যক্তিগত খাতা';

  const avatarEl = document.getElementById('topUserAvatar');
  avatarEl.innerHTML = currentLoggedInUser.photo
    ? `<img src="${escapeHtml(currentLoggedInUser.photo)}" class="w-full h-full object-cover">`
    : escapeHtml(currentLoggedInUser.name.charAt(0));

  document.getElementById('my-profile-name').textContent = currentLoggedInUser.name;
  const phoneText = currentLoggedInUser.phone ? `${currentLoggedInUser.phone} • ` : '';
  document.getElementById('my-profile-meta').textContent = `${phoneText}বয়স: ${currentLoggedInUser.age || 22} • ${currentLoggedInUser.isAdmin ? 'মেস ম্যানেজার' : 'সদস্য'}`;
  const bigAvatar = document.getElementById('my-profile-big-avatar');
  bigAvatar.innerHTML = currentLoggedInUser.photo
    ? `<img src="${escapeHtml(currentLoggedInUser.photo)}" class="w-full h-full object-cover">`
    : escapeHtml(currentLoggedInUser.name.charAt(0));

  const editName = document.getElementById('edit-prof-name');
  const editPhone = document.getElementById('edit-prof-phone');
  const editAge = document.getElementById('edit-prof-age');
  if (editName) editName.value = currentLoggedInUser.name;
  if (editPhone) editPhone.value = currentLoggedInUser.phone || '';
  if (editAge) editAge.value = currentLoggedInUser.age || 22;

  const expLoggedName = document.getElementById('expense-logged-name');
  if (expLoggedName) expLoggedName.textContent = currentLoggedInUser.name;
  if (currentLoggedInUser.isAdmin) isAdminUnlockedInSession = true;

  renderProfileMemberDirectory();
}

function renderProfileMemberDirectory() {
  const dir = document.getElementById('profile-member-directory');
  if (!dir) return;
  if (state.members.length === 0) {
    dir.innerHTML = `<p class="text-slate-400 col-span-2">কোনো সদস্য নেই।</p>`;
    return;
  }
  dir.innerHTML = state.members.map((m, idx) => `
    <div class="card-soft rounded-xl p-2.5 flex items-center justify-between gap-2">
      <div class="flex items-center gap-2 min-w-0">
        <div class="w-8 h-8 rounded-full bg-[#0f3d2e] text-[#d4f86b] flex items-center justify-center font-bold shrink-0 overflow-hidden">
          ${m.photo ? `<img src="${escapeHtml(m.photo)}" class="w-full h-full object-cover">` : escapeHtml(m.name.charAt(0))}
        </div>
        <div class="min-w-0">
          <p class="font-bold text-slate-900 truncate">${toBnNum(idx + 1)}. ${escapeHtml(m.name)}${m.isAdmin ? ' <span class="text-[10px] text-amber-600">★</span>' : ''}</p>
          <p class="text-[10px] text-slate-500 tabular-nums">${escapeHtml(m.phone || 'নম্বর নেই')}</p>
        </div>
      </div>
      ${m.phone ? `<a href="tel:${escapeHtml(m.phone)}" class="text-[10px] bg-emerald-100 hover:bg-emerald-200 text-emerald-800 border border-emerald-200 px-2.5 py-1 rounded-lg font-bold shrink-0">কল</a>` : ''}
    </div>
  `).join('');
}

function logoutCurrentUser() {
  currentLoggedInUser = null;
  isAdminUnlockedInSession = false;
  localStorage.removeItem('ih_current_user');
  localStorage.setItem('ih_manual_logout', '1');
  evaluateScreen();
}

function switchAuthTab(type) {
  const regBtn = document.getElementById('auth-tab-reg');
  const logBtn = document.getElementById('auth-tab-log');
  const regForm = document.getElementById('screen-reg-form');
  const logForm = document.getElementById('screen-login-form');
  const lockedBox = document.getElementById('reg-device-locked-box');
  const lockedInfo = document.getElementById('reg-locked-member-info');

  if (type === 'register') {
    regBtn.className = 'py-2.5 rounded-xl bg-[#0f3d2e] text-white transition shadow-sm';
    logBtn.className = 'py-2.5 rounded-xl text-slate-600 hover:text-slate-900 transition';
    logForm.classList.add('hidden');
    const existing = getDeviceRegisteredMember();
    if (existing) {
      regForm.classList.add('hidden');
      lockedBox?.classList.remove('hidden');
      if (lockedInfo) lockedInfo.textContent = `নিবন্ধিত নাম: ${existing.name}${existing.phone ? ' (' + existing.phone + ')' : ''}`;
    } else {
      lockedBox?.classList.add('hidden');
      regForm.classList.remove('hidden');
    }
  } else {
    logBtn.className = 'py-2.5 rounded-xl bg-[#0f3d2e] text-white transition shadow-sm';
    regBtn.className = 'py-2.5 rounded-xl text-slate-600 hover:text-slate-900 transition';
    logForm.classList.remove('hidden');
    regForm.classList.add('hidden');
    lockedBox?.classList.add('hidden');
    populateLoginSelect();
  }
}

function toggleAdminKeyInput() {
  const chk = document.getElementById('screen-reg-admin-chk');
  document.getElementById('admin-key-container').classList.toggle('hidden', !chk.checked);
}

function populateLoginSelect() {
  const select = document.getElementById('screen-login-member-select');
  if (!select) return;
  const devMember = getDeviceRegisteredMember();
  select.innerHTML = state.members.map(m =>
    `<option value="${escapeHtml(m.id)}">${escapeHtml(m.name)}${m.phone ? ' • ' + escapeHtml(m.phone) : ''} (${m.isAdmin ? 'ম্যানেজার' : 'সদস্য'})</option>`
  ).join('');
  if (devMember) select.value = devMember.id;
}

function previewScreenPhoto(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = function(e) {
    const img = new Image();
    img.onload = function() {
      const canvas = document.createElement('canvas');
      const MAX = 160;
      let w = img.width, h = img.height;
      if (w > h) { if (w > MAX) { h *= MAX / w; w = MAX; } }
      else { if (h > MAX) { w *= MAX / h; h = MAX; } }
      canvas.width = w; canvas.height = h;
      canvas.getContext('2d').drawImage(img, 0, 0, w, h);
      tempPhotoData = canvas.toDataURL('image/jpeg', 0.8);
      document.getElementById('screen-photo-preview').innerHTML = `<img src="${tempPhotoData}" class="w-full h-full object-cover">`;
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

function previewEditPhoto(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = function(e) {
    const img = new Image();
    img.onload = function() {
      const canvas = document.createElement('canvas');
      const MAX = 160;
      let w = img.width, h = img.height;
      if (w > h) { if (w > MAX) { h *= MAX / w; w = MAX; } }
      else { if (h > MAX) { w *= MAX / h; h = MAX; } }
      canvas.width = w; canvas.height = h;
      canvas.getContext('2d').drawImage(img, 0, 0, w, h);
      tempEditPhotoData = canvas.toDataURL('image/jpeg', 0.8);
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

// Event Listeners
function setupEventListeners() {
  document.getElementById('screen-reg-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const existingDeviceMember = getDeviceRegisteredMember();
    if (existingDeviceMember) {
      showToast(`এই ফোনে "${existingDeviceMember.name}" অ্যাকাউন্ট ইতিমধ্যেই আছে`, 'warn');
      switchAuthTab('login');
      return;
    }

    const name = document.getElementById('screen-reg-name').value.trim();
    const phone = normalizePhone(document.getElementById('screen-reg-phone').value);
    const age = parseInt(document.getElementById('screen-reg-age').value, 10) || 22;
    const pin = document.getElementById('screen-reg-pin').value.trim();
    const wantsAdmin = document.getElementById('screen-reg-admin-chk').checked;
    const adminKey = document.getElementById('screen-reg-admin-key')?.value.trim();

    if (!name || pin.length < 4) return showToast('সঠিক নাম ও ৪ সংখ্যার পিন দিন', 'error');
    if (!/^\+?\d{10,15}$/.test(phone)) return showToast('সঠিক মোবাইল নম্বর দিন (যেমন: 017XXXXXXXX)', 'error');
    if (state.members.some(m => normalizePhone(m.phone) === phone)) {
      return showToast('এই ফোন নম্বর দিয়ে ইতিমধ্যেই রেজিস্ট্রেশন করা আছে', 'error');
    }

    let isAdmin = false;
    if (wantsAdmin) {
      if (adminKey !== (state.adminCode || '1751')) return showToast('ভুল অ্যাডমিন কোড', 'error');
      isAdmin = true;
      isAdminUnlockedInSession = true;
    }

    const newMember = {
      id: 'm_' + Date.now(), name, phone, age, pin, isAdmin,
      deviceId: getDeviceId(), joinedDate: getTodayStr(), photo: tempPhotoData || ''
    };
    state.members.push(newMember);
    currentLoggedInUser = newMember;
    localStorage.setItem('ih_current_user', JSON.stringify(currentLoggedInUser));
    localStorage.setItem('ih_registered_member_id', newMember.id);
    localStorage.removeItem('ih_manual_logout');

    saveState();
    document.getElementById('screen-reg-form').reset();
    tempPhotoData = '';
    evaluateScreen();
    showToast(`স্বাগতম ${name}! প্রোফাইল তৈরি হয়েছে`);
  });

  document.getElementById('screen-login-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const memberId = document.getElementById('screen-login-member-select').value;
    const pin = document.getElementById('screen-login-pin').value.trim();
    const member = state.members.find(m => m.id === memberId);
    if (!member) return;
    if (member.pin && member.pin !== pin) return showToast('ভুল পিন কোড!', 'error');

    currentLoggedInUser = member;
    if (member.isAdmin) isAdminUnlockedInSession = true;
    localStorage.setItem('ih_current_user', JSON.stringify(currentLoggedInUser));
    localStorage.removeItem('ih_manual_logout');
    document.getElementById('screen-login-form').reset();
    evaluateScreen();
    showToast(`স্বাগতম ${member.name}`);
  });

  initBazaarSerialRows();
  const expForm = document.getElementById('expense-form');
  const expDate = document.getElementById('exp-date');
  expDate.value = getTodayStr();
  expForm.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!currentLoggedInUser) return;
    const date = expDate.value;
    const rows = document.querySelectorAll('#bazaar-serial-rows .bazaar-row');
    const items = [];
    let totalAmount = 0;

    rows.forEach((row) => {
      const name = row.querySelector('.bz-name')?.value.trim() || '';
      const rate = row.querySelector('.bz-rate')?.value.trim() || '';
      const amt = parseFloat(row.querySelector('.bz-amt')?.value) || 0;
      if (name && amt > 0) {
        items.push({ name, rate, amount: amt });
        totalAmount += amt;
      }
    });

    if (items.length === 0 || totalAmount <= 0) {
      return showToast('কমপক্ষে ১টি পণ্যের নাম ও টাকা দিন', 'error');
    }

    const desc = items.map((it, idx) => `${idx + 1}. ${it.name}${it.rate ? ` (${it.rate})` : ''} — ৳${it.amount}`).join(' | ');
    state.expenses.unshift({ id: Date.now().toString(), date, memberId: currentLoggedInUser.id, desc, items, amount: totalAmount });
    saveState();
    initBazaarSerialRows();
    expDate.value = getTodayStr();
    renderAll();
    showToast(`বাজার খরচ সেভ হয়েছে (মোট ৳${totalAmount})`);
  });

  document.getElementById('unified-admin-gate-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const entered = document.getElementById('unified-admin-pin').value.trim();
    if (entered === (state.adminCode || '1751')) {
      isAdminUnlockedInSession = true;
      document.getElementById('unified-admin-pin').value = '';
      renderAdminSection(calculateStats());
      showToast('ম্যানেজার অ্যাডমিন প্যানেল আনলক হয়েছে');
    } else {
      showToast('ভুল পাসকোড!', 'error');
    }
  });

  const admMealDatePicker = document.getElementById('adm-meal-date-picker');
  admMealDatePicker.value = state.selectedDate;
  admMealDatePicker.addEventListener('change', (e) => {
    state.selectedDate = e.target.value;
    renderMasterMealRows();
  });

  const admDepForm = document.getElementById('adm-dep-form');
  const admDepDate = document.getElementById('adm-dep-date');
  admDepDate.value = getTodayStr();
  admDepForm.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!isAdminUnlockedInSession) return showToast('অ্যাডমিন অ্যাক্সেস প্রয়োজন', 'error');
    const date = admDepDate.value;
    const memberId = document.getElementById('adm-dep-member-select').value;
    const amount = parseFloat(document.getElementById('adm-dep-amount').value) || 0;
    if (amount <= 0) return showToast('সঠিক টাকার পরিমাণ দিন', 'error');

    state.deposits.unshift({ id: Date.now().toString(), date, memberId, amount });
    saveState();
    admDepForm.reset();
    admDepDate.value = getTodayStr();
    renderAll();
    showToast('কিস্তি জমা রেকর্ড হয়েছে');
  });

  // Admin Quick Bazaar Entry Form (for any member)
  const admBzDate = document.getElementById('adm-bz-date');
  if (admBzDate) admBzDate.value = getTodayStr();
  document.getElementById('adm-quick-bz-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!isAdminUnlockedInSession) return showToast('অ্যাডমিন অ্যাক্সেস প্রয়োজন', 'error');
    const date = admBzDate.value;
    const memberId = document.getElementById('adm-bz-member-select').value;
    const desc = document.getElementById('adm-bz-desc').value.trim();
    const amount = parseFloat(document.getElementById('adm-bz-amount').value) || 0;
    if (!memberId || !desc || amount <= 0) return showToast('সঠিক তথ্য দিন', 'error');
    state.expenses.unshift({
      id: 'exp_' + Date.now(),
      date,
      memberId,
      desc,
      items: [{ name: desc, rate: '', amount }],
      amount
    });
    saveState();
    e.target.reset();
    admBzDate.value = getTodayStr();
    renderAll();
    showToast(`বাজার এন্ট্রি যোগ হয়েছে (৳${amount})`);
  });

  // Bibidh Expense & Deposit Forms
  const bibExpDate = document.getElementById('bibidh-exp-date');
  if (bibExpDate) bibExpDate.value = getTodayStr();
  document.getElementById('adm-bibidh-exp-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!isAdminUnlockedInSession) return showToast('অ্যাডমিন অ্যাক্সেস প্রয়োজন', 'error');
    const date = bibExpDate.value;
    const desc = document.getElementById('bibidh-exp-desc').value.trim();
    const amount = parseFloat(document.getElementById('bibidh-exp-amount').value) || 0;
    if (!desc || amount <= 0) return showToast('সঠিক বিবরণ ও টাকা দিন', 'error');
    state.bibidhExpenses.unshift({ id: 'be_' + Date.now(), date, desc, amount });
    saveState();
    e.target.reset();
    bibExpDate.value = getTodayStr();
    renderAll();
    const div = getBibidhDivisor();
    showToast(`বিবিধ খরচ যোগ হয়েছে (÷${toBnNum(div)} = ৳${Math.ceil(amount / div)}/জন)`);
  });

  const bibDepDate = document.getElementById('bibidh-dep-date');
  if (bibDepDate) bibDepDate.value = getTodayStr();
  document.getElementById('adm-bibidh-dep-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!isAdminUnlockedInSession) return showToast('অ্যাডমিন অ্যাক্সেস প্রয়োজন', 'error');
    const date = bibDepDate.value;
    const memberId = document.getElementById('bibidh-dep-member-select').value;
    const amount = parseFloat(document.getElementById('bibidh-dep-amount').value) || 0;
    if (!memberId || amount <= 0) return showToast('সদস্য ও সঠিক টাকা দিন', 'error');
    state.bibidhDeposits.unshift({ id: 'bd_' + Date.now(), date, memberId, amount });
    saveState();
    e.target.reset();
    bibDepDate.value = getTodayStr();
    renderAll();
    showToast('বিবিধ জমা রেকর্ড হয়েছে');
  });

  // Admin Add Member Form
  const admNewJoin = document.getElementById('adm-new-mem-joined');
  if (admNewJoin) admNewJoin.value = getTodayStr();
  document.getElementById('adm-add-member-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!isAdminUnlockedInSession) return showToast('অ্যাডমিন অ্যাক্সেস প্রয়োজন', 'error');
    const name = document.getElementById('adm-new-mem-name').value.trim();
    const phone = normalizePhone(document.getElementById('adm-new-mem-phone').value);
    const pin = document.getElementById('adm-new-mem-pin').value.trim();
    const joinedDate = admNewJoin.value || getTodayStr();
    const isAdmin = document.getElementById('adm-new-mem-admin').checked;

    if (!name || pin.length < 4) return showToast('সঠিক নাম ও ৪ সংখ্যার পিন দিন', 'error');
    if (!/^\+?\d{10,15}$/.test(phone)) return showToast('সঠিক মোবাইল নম্বর দিন', 'error');
    if (state.members.some(m => normalizePhone(m.phone) === phone)) {
      return showToast('এই ফোন নম্বরে ইতিমধ্যেই সদস্য আছে', 'error');
    }

    state.members.push({
      id: 'm_' + Date.now(),
      name,
      phone,
      age: 22,
      pin,
      isAdmin,
      deviceId: '',
      joinedDate,
      photo: ''
    });
    saveState();
    e.target.reset();
    if (admNewJoin) admNewJoin.value = getTodayStr();
    renderAll();
    showToast(`সদস্য "${name}" যোগ করা হয়েছে`);
  });

  // Admin Config Form
  document.getElementById('adm-config-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!isAdminUnlockedInSession) return showToast('অ্যাডমিন অ্যাক্সেস প্রয়োজন', 'error');
    const fee = parseInt(document.getElementById('cfg-monthly-fee').value, 10) || DEFAULT_MONTHLY_FEE;
    const div = parseInt(document.getElementById('cfg-bibidh-div').value, 10) || DEFAULT_BIBIDH_DIVISOR;
    if (fee < 500 || div < 1) return showToast('সঠিক মান দিন', 'error');
    state.settings = { ...state.settings, monthlyFee: fee, bibidhDivisor: div };
    saveState();
    renderAll();
    showToast('সিস্টেম সেটিংস সেভ হয়েছে ✓');
  });

  // Manager Meal Cutoff Time Form
  document.getElementById('adm-cutoff-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!isAdminUnlockedInSession) return showToast('অ্যাডমিন অ্যাক্সেস প্রয়োজন', 'error');
    const lc = document.getElementById('adm-lunch-cutoff')?.value || '08:00';
    const dc = document.getElementById('adm-dinner-cutoff')?.value || '18:00';
    state.settings = { ...state.settings, lunchCutoff: lc, dinnerCutoff: dc };
    saveState();
    renderAll();
    showToast(`মিল বন্ধের সময় আপডেট: দুপুর ${formatCutoffBn(lc)}, রাত ${formatCutoffBn(dc)} ✓`);
  });

  document.getElementById('adm-change-code-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const newCode = document.getElementById('adm-new-passcode').value.trim();
    if (!newCode || newCode.length < 4) return showToast('কমপক্ষে ৪ সংখ্যার পাসকোড দিন', 'error');
    state.adminCode = newCode;
    saveState();
    document.getElementById('adm-change-code-form').reset();
    showToast('অ্যাডমিন পাসকোড পরিবর্তন হয়েছে');
  });

  document.getElementById('edit-profile-form').addEventListener('submit', (e) => {
    e.preventDefault();
    if (!currentLoggedInUser) return;
    const newName = document.getElementById('edit-prof-name').value.trim();
    const newPhone = normalizePhone(document.getElementById('edit-prof-phone')?.value);
    const newAge = parseInt(document.getElementById('edit-prof-age').value, 10) || 22;
    const newPin = document.getElementById('edit-prof-pin').value.trim();

    if (newPhone && !/^\+?\d{10,15}$/.test(newPhone)) return showToast('সঠিক ফোন নম্বর দিন', 'error');
    if (newPhone && state.members.some(m => m.id !== currentLoggedInUser.id && normalizePhone(m.phone) === newPhone)) {
      return showToast('এই ফোন নম্বরটি অন্য সদস্য ব্যবহার করছেন', 'error');
    }

    const member = state.members.find(m => m.id === currentLoggedInUser.id);
    if (member) {
      if (newName) member.name = newName;
      if (newPhone) member.phone = newPhone;
      member.age = newAge;
      if (newPin && newPin.length === 4) member.pin = newPin;
      if (tempEditPhotoData) { member.photo = tempEditPhotoData; tempEditPhotoData = ''; }
      currentLoggedInUser = member;
      localStorage.setItem('ih_current_user', JSON.stringify(member));
      saveState();
      updateHeaderAndProfile();
      renderAll();
      document.getElementById('edit-prof-pin').value = '';
      showToast('প্রোফাইল আপডেট হয়েছে');
    }
  });
}

function switchTab(tabName) {
  ['dashboard', 'meals', 'expenses', 'admin', 'profile'].forEach(t => {
    document.getElementById(`view-${t}`)?.classList.toggle('hidden', t !== tabName);
    document.getElementById(`nav-${t}`)?.classList.toggle('active', t === tabName);
  });
  renderAll();
}

function switchAdminSubTab(sub) {
  currentAdminSubTab = sub;
  const titles = {
    overview: 'ম্যানেজার হোম',
    khata: 'মিল বক্স ও হাজিরা',
    deposit: 'কিস্তি জমা ও বাতি',
    audit: 'কেমন বাজার (অডিট)',
    bibidh: 'বিবিধ হিসাব',
    settings: 'সদস্য ও সেটিংস'
  };
  ['overview', 'deposit', 'khata', 'audit', 'bibidh', 'settings'].forEach(s => {
    document.getElementById(`adm-sub-${s}`)?.classList.toggle('hidden', s !== sub);
    const btn = document.getElementById(`adm-topbtn-${s}`);
    if (btn) {
      btn.className = s === sub
        ? 'px-3 py-1.5 rounded-xl bg-[#0b2538] text-emerald-300 whitespace-nowrap transition shadow-sm'
        : 'px-3 py-1.5 rounded-xl text-slate-600 hover:bg-slate-100 whitespace-nowrap transition';
    }
  });
  const topbar = document.getElementById('adm-subscreen-topbar');
  const titleEl = document.getElementById('adm-subscreen-title');
  if (topbar) topbar.classList.toggle('hidden', sub === 'overview');
  if (titleEl) titleEl.textContent = titles[sub] || '';
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function switchAdminChartMode(mode) {
  currentAdminChartMode = mode;
  ['meals', 'bazaar', 'finance', 'bibidh'].forEach(m => {
    const btn = document.getElementById(`adm-chart-btn-${m}`);
    if (btn) {
      btn.className = m === mode
        ? 'px-2.5 py-1.5 rounded-lg bg-[#0b2538] text-emerald-300 whitespace-nowrap transition'
        : 'px-2.5 py-1.5 rounded-lg text-slate-600 hover:text-slate-900 whitespace-nowrap transition';
    }
  });
  renderAdminOverviewChart(calculateStats());
}

function switchBazaarFeedMode(mode) {
  currentBazaarFeedMode = mode;
  const bMine = document.getElementById('bz-feed-btn-mine');
  const bAll = document.getElementById('bz-feed-btn-all');
  if (bMine && bAll) {
    bMine.className = mode === 'mine' ? 'px-3 py-1 rounded-lg bg-[#0f3d2e] text-white transition' : 'px-3 py-1 rounded-lg text-slate-600 hover:text-slate-900 transition';
    bAll.className = mode === 'all' ? 'px-3 py-1 rounded-lg bg-[#0f3d2e] text-white transition' : 'px-3 py-1 rounded-lg text-slate-600 hover:text-slate-900 transition';
  }
  renderMyExpenses(calculateStats());
}

// Month & Meal Helpers (supports 0, 0.5, 1)
function getDaysInMonth(ym) {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}
function getMonthDates(ym) {
  const total = getDaysInMonth(ym);
  const arr = [];
  for (let d = 1; d <= total; d++) arr.push(`${ym}-${String(d).padStart(2, '0')}`);
  return arr;
}
function parseMealVal(v) {
  if (v === undefined || v === null) return 1;
  const n = Number(v);
  if (n === 0.5) return 0.5;
  return n > 0 ? 1 : 0;
}
function getEffectiveMeal(date, member) {
  const saved = state.meals[date]?.[member.id];
  if (saved) {
    return {
      day: parseMealVal(saved.day),
      night: parseMealVal(saved.night),
      custom: parseInt(saved.custom, 10) || 0,
      explicit: true
    };
  }
  return { day: 1, night: 1, custom: 0, explicit: false };
}
function getOrInitMealEntry(date, memberId) {
  if (!state.meals[date]) state.meals[date] = {};
  if (!state.meals[date][memberId]) state.meals[date][memberId] = { day: 1, night: 1, custom: 0 };
  return state.meals[date][memberId];
}
function cycleMealValue(val) {
  const n = parseMealVal(val);
  if (n === 1) return 0.5;
  if (n === 0.5) return 0;
  return 1;
}

// Monthly Stats (Comprehensive Meal Taken vs Not Taken + Bazaar + Finance + Bibidh)
function calculateStats() {
  const ym = state.selectedMonth;
  const today = getTodayStr();
  const dates = getMonthDates(ym);
  const monthExpenses = state.expenses.filter(e => (e.date || '').startsWith(ym));
  const monthDeposits = state.deposits.filter(d => (d.date || '').startsWith(ym));
  const monthBibExp = state.bibidhExpenses.filter(b => (b.date || '').startsWith(ym));
  const monthBibDep = state.bibidhDeposits.filter(b => (b.date || '').startsWith(ym));

  const totalExpense = monthExpenses.reduce((a, c) => a + (Number(c.amount) || 0), 0);
  const totalDeposit = monthDeposits.reduce((a, c) => a + (Number(c.amount) || 0), 0);
  const totalBibExp = monthBibExp.reduce((a, c) => a + (Number(c.amount) || 0), 0);
  const bibDiv = getBibidhDivisor();
  const bibidhPerPerson = Math.ceil(totalBibExp / bibDiv);

  const memberStats = {};
  state.members.forEach((m, idx) => {
    memberStats[m.id] = {
      id: m.id,
      serial: idx + 1,
      name: m.name,
      phone: m.phone || '',
      age: m.age || 22,
      isAdmin: Boolean(m.isAdmin),
      joinedDate: m.joinedDate || today,
      photo: m.photo || '',
      meals: 0,
      ownMeals: 0,
      guestMeals: 0,
      lunchMeals: 0,
      dinnerMeals: 0,
      missedMeals: 0,
      possibleMeals: 0,
      futureOffSlots: 0,
      bazaarAmount: 0,
      bazaarCount: 0,
      deposit: 0,
      cost: 0,
      balance: 0,
      bibidhPaid: 0,
      bibidhDue: 0
    };
  });

  let totalMeals = 0;
  let totalMissedMeals = 0;
  let totalPossibleMeals = 0;
  let totalGuestMeals = 0;

  dates.forEach(d => {
    const isFuture = d > today;
    state.members.forEach(m => {
      const s = memberStats[m.id];
      const startDate = m.joinedDate || today;
      const hasExplicit = Boolean(state.meals[d]?.[m.id]);

      if (d < startDate && !hasExplicit) return;

      if (isFuture) {
        if (hasExplicit) {
          const meal = getEffectiveMeal(d, m);
          const count = meal.day + meal.night + meal.custom;
          s.meals = roundMeal(s.meals + count);
          s.ownMeals = roundMeal(s.ownMeals + meal.day + meal.night);
          s.lunchMeals = roundMeal(s.lunchMeals + meal.day);
          s.dinnerMeals = roundMeal(s.dinnerMeals + meal.night);
          s.guestMeals += meal.custom;
          s.futureOffSlots = roundMeal(s.futureOffSlots + (1 - meal.day) + (1 - meal.night));
          totalMeals = roundMeal(totalMeals + count);
          totalGuestMeals += meal.custom;
        }
        return;
      }

      const meal = getEffectiveMeal(d, m);
      const own = meal.day + meal.night;
      const count = own + meal.custom;
      const missed = (1 - meal.day) + (1 - meal.night);

      s.possibleMeals += 2;
      s.ownMeals = roundMeal(s.ownMeals + own);
      s.lunchMeals = roundMeal(s.lunchMeals + meal.day);
      s.dinnerMeals = roundMeal(s.dinnerMeals + meal.night);
      s.guestMeals += meal.custom;
      s.meals = roundMeal(s.meals + count);
      s.missedMeals = roundMeal(s.missedMeals + missed);

      totalPossibleMeals += 2;
      totalMeals = roundMeal(totalMeals + count);
      totalMissedMeals = roundMeal(totalMissedMeals + missed);
      totalGuestMeals += meal.custom;
    });
  });

  monthDeposits.forEach(d => {
    if (memberStats[d.memberId]) memberStats[d.memberId].deposit += (Number(d.amount) || 0);
  });

  monthExpenses.forEach(e => {
    if (memberStats[e.memberId]) {
      memberStats[e.memberId].bazaarAmount += (Number(e.amount) || 0);
      memberStats[e.memberId].bazaarCount += 1;
    }
  });

  monthBibDep.forEach(d => {
    if (memberStats[d.memberId]) memberStats[d.memberId].bibidhPaid += (Number(d.amount) || 0);
  });

  const mealRate = totalMeals > 0 ? (totalExpense / totalMeals) : 0;
  state.members.forEach(m => {
    const s = memberStats[m.id];
    s.cost = s.meals * mealRate;
    s.balance = s.deposit - s.cost;
    s.bibidhDue = Math.max(0, bibidhPerPerson - s.bibidhPaid);
  });

  // Today's Live Kitchen Breakdown
  let todayLunchCount = 0;
  let todayDinnerCount = 0;
  let todayGuestCount = 0;
  const todayOffMembers = [];
  state.members.forEach(m => {
    const startDate = m.joinedDate || today;
    const hasExplicit = Boolean(state.meals[today]?.[m.id]);
    if (today < startDate && !hasExplicit) return;
    const meal = getEffectiveMeal(today, m);
    todayLunchCount = roundMeal(todayLunchCount + meal.day);
    todayDinnerCount = roundMeal(todayDinnerCount + meal.night);
    todayGuestCount += meal.custom;
    if (meal.day < 1 || meal.night < 1) {
      todayOffMembers.push({ name: m.name, day: meal.day, night: meal.night });
    }
  });

  // Bazaar summary metrics
  const todayBazaarTotal = state.expenses
    .filter(e => e.date === today)
    .reduce((a, c) => a + (Number(c.amount) || 0), 0);

  const todayYm = today.slice(0, 7);
  let activeDaysInMonth = getDaysInMonth(ym);
  if (ym === todayYm) activeDaysInMonth = Math.max(1, parseInt(today.slice(8, 10), 10));
  else if (ym > todayYm) activeDaysInMonth = 1;
  const dailyAvgBazaar = totalExpense / activeDaysInMonth;
  const cashInHand = totalDeposit - totalExpense;

  return {
    ym,
    totalExpense,
    totalDeposit,
    totalMeals,
    totalMissedMeals,
    totalPossibleMeals,
    totalGuestMeals,
    mealRate,
    memberStats,
    monthExpenses,
    monthDeposits,
    monthBibExp,
    monthBibDep,
    totalBibExp,
    bibidhPerPerson,
    bibDiv,
    todayLunchCount,
    todayDinnerCount,
    todayGuestCount,
    todayOffMembers,
    todayBazaarTotal,
    dailyAvgBazaar,
    cashInHand
  };
}

function getRateZone(rate) {
  if (!rate || rate <= 0) return { cls: 'rate-anim-neutral', label: 'হিসাব শুরু' };
  if (rate <= 45) return { cls: 'rate-anim-green', label: 'সাশ্রয়ী (সবুজ)' };
  if (rate <= 55) return { cls: 'rate-anim-yellow', label: 'মাঝারি (হলুদ)' };
  return { cls: 'rate-anim-red', label: 'বেশি (সতর্ক)' };
}

function getDepositSignal(deposit, customFee) {
  const fee = (customFee !== undefined && customFee !== null) ? Number(customFee) : getMonthlyFee();
  const due = Math.max(0, fee - deposit);
  if (fee <= 0) {
    return {
      cls: 'rate-anim-green',
      dot: 'bg-emerald-400',
      ping: 'status-dot-ping bg-emerald-400',
      bar: 'bg-gradient-to-r from-emerald-500 via-teal-400 to-emerald-500',
      badgeCls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
      badgeText: 'সবুজ বাতি • নির্ধারিত নেই',
      dueText: `জমা: ৳ ${fmtMoney(deposit)} ✓`,
      shortLabel: 'সবুজ'
    };
  }
  const pct = fee > 0 ? (deposit / fee) : 0;
  if (pct >= 0.875) {
    return {
      cls: 'rate-anim-green',
      dot: 'bg-emerald-400',
      ping: 'status-dot-ping bg-emerald-400',
      bar: 'bg-gradient-to-r from-emerald-500 via-teal-400 to-emerald-500',
      badgeCls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
      badgeText: due === 0 ? 'সবুজ বাতি • পরিশোধিত' : 'সবুজ বাতি • ভালো জমা',
      dueText: due === 0 ? `৳ ${fmtMoney(fee)} পরিশোধিত ✓` : `আরও বাকি: ৳ ${fmtMoney(due)}`,
      shortLabel: 'সবুজ'
    };
  }
  if (pct >= 0.675) {
    return {
      cls: 'rate-anim-yellow',
      dot: 'bg-amber-400',
      ping: 'status-dot-ping bg-amber-400',
      bar: 'bg-gradient-to-r from-amber-500 via-yellow-400 to-amber-500',
      badgeCls: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
      badgeText: 'হলুদ বাতি • আরও জমা দিন',
      dueText: `আরও বাকি: ৳ ${fmtMoney(due)}`,
      shortLabel: 'হলুদ'
    };
  }
  return {
    cls: 'rate-anim-red',
    dot: 'bg-rose-500',
    ping: 'status-dot-ping bg-rose-500',
    bar: 'bg-gradient-to-r from-rose-600 via-red-400 to-rose-600',
    badgeCls: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
    badgeText: 'লাল সিগন্যাল • টাকা অ্যাড করুন',
    dueText: `আরও অ্যাড করতে হবে: ৳ ${fmtMoney(due)}`,
    shortLabel: 'লাল'
  };
}

function renderAll() {
  if (!currentLoggedInUser) return;
  const stats = calculateStats();
  renderPersonalDashboard(stats);
  renderMonthlyHajiraKhata();
  renderMyExpenses(stats);
  renderAdminSection(stats);
}

function renderPersonalDashboard(stats) {
  const fee = getMemberMonthlyFee(currentLoggedInUser);
  const s = stats.memberStats[currentLoggedInUser.id] || { meals: 0, missedMeals: 0, deposit: 0, bibidhPaid: 0, bibidhDue: 0 };
  const myBazaarTotal = stats.monthExpenses.filter(e => e.memberId === currentLoggedInUser.id).reduce((a, c) => a + c.amount, 0);

  const myBzEl = document.getElementById('dash-my-bazaar');
  const messBzEl = document.getElementById('dash-mess-bazaar');
  if (myBzEl) myBzEl.textContent = `৳ ${fmtMoney(myBazaarTotal)}`;
  if (messBzEl) messBzEl.textContent = `মেস বাজার: ৳ ${fmtMoney(stats.totalExpense)}`;

  document.getElementById('personalWelcomeTitle').textContent = currentLoggedInUser.name;
  document.getElementById('dash-month-badge').textContent = formatMonthBn(stats.ym);
  document.getElementById('dash-fee-label').textContent = `মাসিক নির্ধারিত ${fmtMoney(fee)} টাকা থেকে আপনার অবস্থা`;
  document.getElementById('my-stat-target-fee').textContent = `৳ ${fmtMoney(fee)}`;
  document.getElementById('my-stat-deposit').textContent = `৳ ${fmtMoney(s.deposit)}`;
  document.getElementById('my-stat-meals').textContent = `${fmtMeal(s.meals)} টি`;
  document.getElementById('my-stat-missed').textContent = `নেয় নাই: ${fmtMeal(s.missedMeals)}`;

  document.getElementById('dash-bib-share').textContent = `৳${fmtMoney(stats.bibidhPerPerson)}`;
  document.getElementById('dash-bib-paid').textContent = `৳${fmtMoney(s.bibidhPaid)}`;
  const bibDueEl = document.getElementById('dash-bib-due');
  if (s.bibidhDue === 0) {
    bibDueEl.textContent = 'পরিশোধিত ✓';
    bibDueEl.className = 'font-semibold text-emerald-400';
  } else {
    bibDueEl.textContent = `বাকি: ৳${fmtMoney(s.bibidhDue)}`;
    bibDueEl.className = 'font-semibold text-amber-300';
  }

  const sig = getDepositSignal(s.deposit, fee);
  const pct = fee > 0 ? Math.min(100, Math.round((s.deposit / fee) * 100)) : 100;

  document.getElementById('dash-deposit-signal-card').className = `bg-white/10 border border-white/15 rounded-2xl p-3 space-y-2 transition-all`;
  document.getElementById('dash-signal-dot').className = `relative inline-flex rounded-full h-3 w-3 ${sig.dot}`;
  document.getElementById('dash-signal-ping').className = `absolute inline-flex h-full w-full rounded-full opacity-75 ${sig.ping}`;
  document.getElementById('my-stat-due').textContent = sig.dueText;

  const badge = document.getElementById('dash-signal-badge');
  badge.textContent = sig.badgeText;
  badge.className = `text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-white/15 text-white shrink-0`;

  const bar = document.getElementById('dash-deposit-progress');
  bar.className = `h-full rounded-full transition-all duration-500 progress-shimmer ${sig.bar}`;
  bar.style.width = `${pct}%`;
  document.getElementById('dash-deposit-submsg').textContent = `মোট জমা: ৳ ${fmtMoney(s.deposit)} / ৳ ${fmtMoney(fee)}`;
  document.getElementById('dash-deposit-pct').textContent = `${pct}%`;

  const today = getTodayStr();
  document.getElementById('today-date-badge').textContent = `তারিখ: ${today}`;
  const todayMeal = getEffectiveMeal(today, currentLoggedInUser);

  applySwitchBtn('today-lunch-btn', 'today-lunch-sub', 'today-lunch-pill', todayMeal.day > 0, todayMeal.day === 0.5 ? 'হাফ (০.৫)' : 'চালু (১)', 'বন্ধ (০)');
  applySwitchBtn('today-dinner-btn', 'today-dinner-sub', 'today-dinner-pill', todayMeal.night > 0, todayMeal.night === 0.5 ? 'হাফ (০.৫)' : 'চালু (১)', 'বন্ধ (০)');
  const lunchHint = document.getElementById('today-lunch-cutoff-hint');
  const dinnerHint = document.getElementById('today-dinner-cutoff-hint');
  if (lunchHint) {
    if (todayMeal.day === 0) lunchHint.textContent = '🔒 বন্ধ (ম্যানেজার চালু করবেন)';
    else if (isPastCutoffForDate(today, 'day').blocked) lunchHint.textContent = `🔒 ${formatCutoffBn(getLunchCutoff())} পার হয়েছে (চালু থাকবে)`;
    else lunchHint.textContent = `শেষ সময়: ${formatCutoffBn(getLunchCutoff())}`;
  }
  if (dinnerHint) {
    if (todayMeal.night === 0) dinnerHint.textContent = '🔒 বন্ধ (ম্যানেজার চালু করবেন)';
    else if (isPastCutoffForDate(today, 'night').blocked) dinnerHint.textContent = `🔒 ${formatCutoffBn(getDinnerCutoff())} পার হয়েছে (চালু থাকবে)`;
    else dinnerHint.textContent = `শেষ সময়: ${formatCutoffBn(getDinnerCutoff())}`;
  }
  const tg = document.getElementById('today-guest-count');
  if (tg) tg.textContent = todayMeal.custom;
}

function applySwitchBtn(btnId, subId, pillId, isOn, onTxt, offTxt) {
  const btn = document.getElementById(btnId);
  const sub = document.getElementById(subId);
  const pill = document.getElementById(pillId);
  const knob = pill?.firstElementChild;
  if (!btn || !pill || !knob) return;
  if (isOn) {
    btn.className = btnId.includes('lunch')
      ? 'pastel-peach rounded-3xl p-3.5 text-left space-y-2 transition active:scale-[0.98]'
      : 'pastel-pink rounded-3xl p-3.5 text-left space-y-2 transition active:scale-[0.98]';
    pill.className = 'w-9 h-5 rounded-full flex items-center px-0.5 bg-[#0f3d2e] transition';
    knob.className = 'w-4 h-4 rounded-full bg-[#d4f86b] shadow translate-x-4 transition-transform';
    sub.textContent = onTxt;
    sub.className = 'text-sm font-extrabold text-[#0f3d2e]';
  } else {
    btn.className = 'bg-slate-100 border border-slate-200 rounded-3xl p-3.5 text-left space-y-2 transition active:scale-[0.98]';
    pill.className = 'w-9 h-5 rounded-full flex items-center px-0.5 bg-slate-300 transition';
    knob.className = 'w-4 h-4 rounded-full bg-white shadow translate-x-0 transition-transform';
    sub.textContent = offTxt;
    sub.className = 'text-sm font-extrabold text-rose-600';
  }
}

function toggleTodayLunch() {
  const today = getTodayStr();
  const meal = getOrInitMealEntry(today, currentLoggedInUser.id);
  const curr = parseMealVal(meal.day);
  if (curr === 0) {
    return showToast('একবার মিল বন্ধ করলে আপনি নিজে চালু করতে পারবেন না — ম্যানেজারকে জানান', 'warn');
  }
  const check = isPastCutoffForDate(today, 'day');
  if (check.blocked) {
    return showToast(check.reason, 'error');
  }
  meal.day = 0;
  pushManagerNotification(`${currentLoggedInUser.name} আজ (${today}) দুপুরের মিল বন্ধ করেছেন`);
  saveState(); renderAll();
  showToast('আজ দুপুরের মিল বন্ধ (ম্যানেজারকে জানানো হয়েছে)');
}

function toggleTodayDinner() {
  const today = getTodayStr();
  const meal = getOrInitMealEntry(today, currentLoggedInUser.id);
  const curr = parseMealVal(meal.night);
  if (curr === 0) {
    return showToast('একবার মিল বন্ধ করলে আপনি নিজে চালু করতে পারবেন না — ম্যানেজারকে জানান', 'warn');
  }
  const check = isPastCutoffForDate(today, 'night');
  if (check.blocked) {
    return showToast(check.reason, 'error');
  }
  meal.night = 0;
  pushManagerNotification(`${currentLoggedInUser.name} আজ (${today}) রাতের মিল বন্ধ করেছেন`);
  saveState(); renderAll();
  showToast('আজ রাতের মিল বন্ধ (ম্যানেজারকে জানানো হয়েছে)');
}

function stepTodayCustom(delta) {
  const today = getTodayStr();
  const meal = getOrInitMealEntry(today, currentLoggedInUser.id);
  meal.custom = Math.max(0, Math.min(20, (parseInt(meal.custom, 10) || 0) + delta));
  saveState(); renderAll();
}

// 1-Click Date Range Meal Off/On
function applyMealRange(targetVal) {
  if (targetVal === 1 && !isAdminUnlockedInSession) {
    return showToast('একবার মিল বন্ধ করলে শুধু ম্যানেজারই পুনরায় চালু করতে পারবেন', 'warn');
  }
  const from = document.getElementById('range-off-from')?.value;
  const to = document.getElementById('range-off-to')?.value;
  const slot = document.getElementById('range-off-slot')?.value || 'both';

  if (!from || !to) return showToast('শুরু এবং শেষ তারিখ নির্বাচন করুন', 'error');
  if (from > to) return showToast('শুরু তারিখ শেষ তারিখের পরে হতে পারবে না', 'error');

  let curr = new Date(from + 'T00:00:00');
  const end = new Date(to + 'T00:00:00');
  let daysCount = 0;

  while (curr <= end && daysCount < 45) {
    const ds = `${curr.getFullYear()}-${String(curr.getMonth() + 1).padStart(2, '0')}-${String(curr.getDate()).padStart(2, '0')}`;
    const entry = getOrInitMealEntry(ds, currentLoggedInUser.id);
    if (slot === 'both' || slot === 'day') entry.day = targetVal;
    if (slot === 'both' || slot === 'night') entry.night = targetVal;
    curr.setDate(curr.getDate() + 1);
    daysCount++;
  }

  const slotLabel = slot === 'both' ? 'সব মিল' : slot === 'day' ? 'দুপুরের মিল' : 'রাতের মিল';
  if (targetVal === 0) {
    pushManagerNotification(`${currentLoggedInUser.name} ${from} থেকে ${to} (${daysCount} দিন) ${slotLabel} বন্ধ করেছেন`);
    showToast(`${daysCount} দিনের ${slotLabel} বন্ধ করা হয়েছে (ম্যানেজারকে জানানো হয়েছে)`);
  } else {
    showToast(`${daysCount} দিনের ${slotLabel} চালু করা হয়েছে`);
  }

  saveState();
  renderAll();
}

// Monthly Hajira Khata
function mealBtnStyle(val) {
  if (val === 1) return { cls: 'bg-emerald-50 border-emerald-300 text-emerald-800', txt: '✓ পূর্ণ (১)' };
  if (val === 0.5) return { cls: 'bg-amber-50 border-amber-300 text-amber-800', txt: '◐ হাফ (০.৫)' };
  return { cls: 'bg-rose-50 border-rose-200 text-rose-700', txt: '✗ বন্ধ (০)' };
}

function renderMonthlyHajiraKhata() {
  const ym = state.selectedMonth;
  const today = getTodayStr();
  const dates = getMonthDates(ym);
  const startDate = currentLoggedInUser.joinedDate || today;

  let sumTotal = 0, sumDay = 0, sumNight = 0, sumOff = 0;

  const rowsHtml = dates.map(d => {
    const dt = new Date(d + 'T00:00:00');
    const dayNum = d.slice(8, 10);
    const dayName = BN_DAYS[dt.getDay()];
    const isToday = d === today;
    const isFuture = d > today;
    const isBeforeJoin = d < startDate && !state.meals[d]?.[currentLoggedInUser.id];

    if (isBeforeJoin) {
      return `<tr class="opacity-40 bg-slate-50">
        <td class="py-2 px-3 font-medium text-slate-400">${dayNum} <span class="text-[10px]">(${dayName})</span></td>
        <td colspan="4" class="py-2 px-3 text-center text-[11px] text-slate-400">জয়েন করার আগে</td>
      </tr>`;
    }

    const meal = getEffectiveMeal(d, currentLoggedInUser);
    const dayTotal = roundMeal(meal.day + meal.night + meal.custom);

    if (!isFuture || meal.explicit) {
      sumDay = roundMeal(sumDay + meal.day);
      sumNight = roundMeal(sumNight + meal.night);
      sumTotal = roundMeal(sumTotal + dayTotal);
      sumOff = roundMeal(sumOff + (1 - meal.day) + (1 - meal.night));
    }

    const dStyle = mealBtnStyle(meal.day);
    const nStyle = mealBtnStyle(meal.night);

    const lunchBtn = `<button onclick="toggleKhataMeal('${d}','day')" class="px-2 py-1 rounded-lg text-[11px] font-bold border transition active:scale-95 ${dStyle.cls}">${dStyle.txt}</button>`;
    const dinnerBtn = `<button onclick="toggleKhataMeal('${d}','night')" class="px-2 py-1 rounded-lg text-[11px] font-bold border transition active:scale-95 ${nStyle.cls}">${nStyle.txt}</button>`;

    const guestCtrl = `<div class="inline-flex items-center gap-1 bg-[#f2f5f3] border border-slate-200 rounded-lg px-1 py-0.5">
      <button onclick="stepKhataCustom('${d}',-1)" class="w-5 h-5 text-slate-600 hover:text-slate-900 font-bold">-</button>
      <span class="w-4 text-center tabular-nums text-slate-900 font-bold">${meal.custom}</span>
      <button onclick="stepKhataCustom('${d}',1)" class="w-5 h-5 text-slate-600 hover:text-slate-900 font-bold">+</button>
    </div>`;

    return `<tr class="${isToday ? 'bg-emerald-50/70 border-l-4 border-l-[#0f3d2e]' : isFuture ? 'opacity-65' : ''}">
      <td class="py-2 px-3">
        <div class="flex items-center gap-1.5">
          <span class="font-bold tabular-nums ${isToday ? 'text-[#0f3d2e]' : 'text-slate-900'}">${dayNum}</span>
          <span class="text-[11px] text-slate-500">${dayName}</span>
          ${isToday ? '<span class="text-[9px] bg-[#0f3d2e] text-[#d4f86b] font-bold px-1.5 py-0.5 rounded">আজ</span>' : ''}
          ${isFuture ? '<span class="text-[9px] bg-slate-100 text-slate-500 px-1.5 py-0.5 rounded">আগামী</span>' : ''}
        </div>
      </td>
      <td class="py-2 px-1.5 text-center">${lunchBtn}</td>
      <td class="py-2 px-1.5 text-center">${dinnerBtn}</td>
      <td class="py-2 px-1.5 text-center">${guestCtrl}</td>
      <td class="py-2 px-3 text-right font-extrabold tabular-nums ${dayTotal === 0 ? 'text-rose-600' : 'text-[#0f3d2e]'}">${fmtMeal(dayTotal)}</td>
    </tr>`;
  }).join('');

  document.getElementById('khata-sum-total').textContent = fmtMeal(sumTotal);
  document.getElementById('khata-sum-day').textContent = fmtMeal(sumDay);
  document.getElementById('khata-sum-night').textContent = fmtMeal(sumNight);
  document.getElementById('khata-sum-off').textContent = fmtMeal(sumOff);
  document.getElementById('khata-tbody').innerHTML = rowsHtml;

  const kb = document.getElementById('khata-cutoff-banner');
  if (kb) {
    kb.textContent = `দুপুর বন্ধের শেষ সময়: ${formatCutoffBn(getLunchCutoff())} • রাত: ${formatCutoffBn(getDinnerCutoff())} • একবার বন্ধ করলে শুধু ম্যানেজার চালু করতে পারবেন`;
  }
}

function toggleKhataMeal(date, slot) {
  const meal = getOrInitMealEntry(date, currentLoggedInUser.id);
  const curr = parseMealVal(meal[slot]);
  if (curr === 0) {
    return showToast('মিল বন্ধ আছে — চালু করতে চাইলে ম্যানেজারকে জানান', 'warn');
  }
  const check = isPastCutoffForDate(date, slot);
  if (check.blocked) {
    return showToast(check.reason, 'error');
  }
  const next = curr === 1 ? 0.5 : 0;
  meal[slot] = next;
  const slotLabel = slot === 'day' ? 'দুপুরের' : 'রাতের';
  if (next === 0) {
    pushManagerNotification(`${currentLoggedInUser.name} ${date} তারিখের ${slotLabel} মিল বন্ধ করেছেন`);
    showToast(`${date} ${slotLabel} মিল বন্ধ (ম্যানেজারকে জানানো হয়েছে)`);
  } else if (next === 0.5) {
    showToast(`${date} ${slotLabel} হাফ মিল (০.৫) সেট হয়েছে`);
  }
  saveState(); renderAll();
}

function stepKhataCustom(date, delta) {
  const meal = getOrInitMealEntry(date, currentLoggedInUser.id);
  meal.custom = Math.max(0, Math.min(20, (parseInt(meal.custom, 10) || 0) + delta));
  saveState(); renderAll();
}

// Serial Bazaar
function initBazaarSerialRows() {
  const container = document.getElementById('bazaar-serial-rows');
  if (!container) return;
  container.innerHTML = '';
  for (let i = 0; i < 4; i++) addBazaarRow();
  updateBazaarLiveTotal();
}

function addBazaarRow() {
  const container = document.getElementById('bazaar-serial-rows');
  if (!container) return;
  const idx = container.children.length + 1;
  const row = document.createElement('div');
  row.className = 'bazaar-row grid grid-cols-12 gap-1.5 items-center';
  row.innerHTML = `
    <div class="col-span-1 text-center text-xs font-bold text-slate-500 bz-idx">${toBnNum(idx)}</div>
    <input type="text" placeholder="যেমন: চাল / মাছ" class="bz-name col-span-5 inp-clean rounded-xl px-2.5 py-2 text-xs">
    <input type="text" placeholder="২ কেজি / ৮০৳" class="bz-rate col-span-3 inp-clean rounded-xl px-2 py-2 text-xs">
    <div class="col-span-3 flex items-center gap-1">
      <input type="number" min="0" placeholder="৳" oninput="updateBazaarLiveTotal()" class="bz-amt w-full inp-clean rounded-xl px-2 py-2 text-xs text-right tabular-nums">
      <button type="button" onclick="removeBazaarRow(this)" class="text-slate-400 hover:text-rose-600 text-xs px-1">✕</button>
    </div>
  `;
  container.appendChild(row);
  return row;
}

function quickFillBazaarItem(itemName) {
  const rows = Array.from(document.querySelectorAll('#bazaar-serial-rows .bazaar-row'));
  let target = rows.find(r => !(r.querySelector('.bz-name')?.value || '').trim());
  if (!target) target = addBazaarRow();
  if (!target) return;
  const nameInput = target.querySelector('.bz-name');
  const amtInput = target.querySelector('.bz-amt');
  if (nameInput) nameInput.value = itemName;
  if (amtInput) amtInput.focus();
}

function removeBazaarRow(btn) {
  const container = document.getElementById('bazaar-serial-rows');
  if (!container || container.children.length <= 1) return;
  btn.closest('.bazaar-row')?.remove();
  Array.from(container.children).forEach((r, i) => {
    const idxEl = r.querySelector('.bz-idx');
    if (idxEl) idxEl.textContent = toBnNum(i + 1);
  });
  updateBazaarLiveTotal();
}

function updateBazaarLiveTotal() {
  let sum = 0;
  document.querySelectorAll('#bazaar-serial-rows .bz-amt').forEach(inp => { sum += parseFloat(inp.value) || 0; });
  const el = document.getElementById('bazaar-live-total');
  if (el) el.textContent = `৳ ${fmtMoney(sum)}`;
}

function formatExpenseItemsHtml(e) {
  if (Array.isArray(e.items) && e.items.length > 0) {
    return `<div class="flex flex-wrap gap-1 mt-1">${e.items.map(it =>
      `<span class="inline-flex items-center gap-1 bg-white border border-slate-200 px-2 py-0.5 rounded-lg text-[11px] text-slate-700">${escapeHtml(it.name)}${it.rate ? ` <span class="text-slate-400">(${escapeHtml(it.rate)})</span>` : ''} <strong class="text-rose-600 tabular-nums">৳${fmtMoney(it.amount)}</strong></span>`
    ).join('')}</div>`;
  }
  return `<p class="font-bold text-slate-800 text-xs sm:text-sm">${escapeHtml(e.desc)}</p>`;
}

function renderMyExpenses(stats) {
  const container = document.getElementById('my-expenses-list');
  const isAll = currentBazaarFeedMode === 'all';
  const list = isAll ? stats.monthExpenses : stats.monthExpenses.filter(e => e.memberId === currentLoggedInUser.id);
  const sum = list.reduce((a, c) => a + (Number(c.amount) || 0), 0);
  document.getElementById('my-expenses-total').textContent = `মোট ৳ ${fmtMoney(sum)}`;

  if (list.length === 0) {
    container.innerHTML = `<p class="text-xs text-slate-500 py-4 text-center">${isAll ? 'এই মাসে মেসের কোনো বাজার খরচ নেই।' : 'এই মাসে আপনার কোনো বাজার খরচ নেই।'}</p>`;
    return;
  }
  container.innerHTML = list.map(e => {
    const mem = state.members.find(m => m.id === e.memberId);
    const canDelete = e.memberId === currentLoggedInUser.id || isAdminUnlockedInSession;
    return `
      <div class="flex items-start justify-between gap-2 p-3 card-soft rounded-2xl">
        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-2 text-[11px] text-slate-500">
            <span class="tabular-nums">${escapeHtml(e.date)}</span>
            <span>•</span>
            <span class="text-emerald-700 font-bold">${escapeHtml(mem ? mem.name : 'অজানা')}</span>
          </div>
          ${formatExpenseItemsHtml(e)}
        </div>
        <div class="flex items-center gap-2 shrink-0 pt-0.5">
          <span class="font-extrabold tabular-nums text-rose-600 text-sm">৳ ${fmtMoney(e.amount)}</span>
          ${canDelete ? `<button onclick="deleteMyExpense('${escapeHtml(e.id)}')" class="text-slate-400 hover:text-rose-600 text-xs px-1.5 py-1">✕</button>` : ''}
        </div>
      </div>`;
  }).join('');
}

function deleteMyExpense(id) {
  if (!confirm('এই বাজার খরচটি মুছতে চান?')) return;
  state.expenses = state.expenses.filter(e => e.id !== id);
  saveState(); renderAll();
  showToast('খরচ মুছে ফেলা হয়েছে');
}

// ============================================================
// MANAGER / ADMIN PANEL SECTION
// ============================================================
function renderAdminNotifications() {
  updatePhoneNotifButton();
  const unreadCount = state.notifications.filter(n => !n.read).length;
  const readCount = state.notifications.length - unreadCount;
  const navDot = document.getElementById('nav-admin-badge');
  if (navDot) navDot.classList.toggle('hidden', unreadCount === 0);

  const badge = document.getElementById('adm-notif-badge');
  const ping = document.getElementById('adm-notif-ping');
  const list = document.getElementById('adm-notif-list');
  const clearReadBtn = document.getElementById('btn-clear-read-notifs');
  const clearAllBtn = document.getElementById('btn-clear-all-notifs');
  if (!list || !badge) return;

  badge.textContent = unreadCount;
  if (ping) ping.classList.toggle('hidden', unreadCount === 0);
  if (clearReadBtn) clearReadBtn.classList.toggle('hidden', readCount === 0);
  if (clearAllBtn) clearAllBtn.classList.toggle('hidden', state.notifications.length === 0);

  if (unreadCount > 0 && !notifPanelOpen) {
    notifPanelOpen = true;
  }
  list.classList.toggle('hidden', !notifPanelOpen);

  if (state.notifications.length === 0) {
    list.innerHTML = `<p class="text-slate-500 py-2 text-center">এখনো কোনো মিল বন্ধের নোটিফিকেশন নেই।</p>`;
    return;
  }

  list.innerHTML = state.notifications.map((n, idx) => {
    const safeId = escapeHtml(n.id || '');
    return `
      <div class="flex items-start justify-between gap-2 p-2.5 rounded-xl border transition ${n.read ? 'bg-[#f6f9f7] border-slate-200 text-slate-500' : 'bg-amber-50 border-amber-300 text-slate-900'}">
        <div onclick="markNotifRead('${safeId}', ${idx})" class="flex-1 min-w-0 cursor-pointer" title="${n.read ? 'পড়া হয়েছে' : 'পড়া হিসেবে চিহ্নিত করতে ট্যাপ করুন'}">
          <p class="font-semibold">${escapeHtml(n.message)}</p>
          <p class="text-[10px] text-slate-500 mt-0.5">${escapeHtml(n.time || '')}${n.read ? ' • <span class="text-emerald-700 font-semibold">পড়া হয়েছে</span>' : ''}</p>
        </div>
        <div class="flex items-center gap-1 shrink-0">
          ${!n.read ? `<button type="button" onclick="markNotifRead('${safeId}', ${idx})" title="পড়া হয়েছে" class="text-[10px] bg-emerald-100 hover:bg-emerald-200 text-emerald-800 px-2 py-1 rounded-lg border border-emerald-200 font-semibold transition">✓ পড়া</button>` : ''}
          <a href="sms:01805209334?body=${encodeURIComponent(n.message || '')}" class="text-[10px] bg-white hover:bg-slate-100 text-emerald-800 px-2 py-1 rounded-lg border border-slate-200 font-semibold">SMS</a>
          <button type="button" onclick="dismissNotification('${safeId}', ${idx})" title="নোটিফিকেশন কেটে দিন" aria-label="নোটিফিকেশন কেটে দিন" class="text-[11px] bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white px-2 py-1 rounded-lg border border-rose-200 font-bold transition">✕</button>
        </div>
      </div>
    `;
  }).join('');
}

function renderAdminSection(stats) {
  const unreadCount = state.notifications.filter(n => !n.read).length;
  const navDot = document.getElementById('nav-admin-badge');
  if (navDot) navDot.classList.toggle('hidden', unreadCount === 0);

  const gate = document.getElementById('unified-admin-gate');
  const content = document.getElementById('unified-admin-content');
  if (!isAdminUnlockedInSession) { gate?.classList.remove('hidden'); content?.classList.add('hidden'); return; }

  gate?.classList.add('hidden');
  content?.classList.remove('hidden');

  renderAdminNotifications();

  // Top KPI Strip
  document.getElementById('adm-month-label').textContent = formatMonthBn(stats.ym);
  const subMonth = document.getElementById('adm-subscreen-month');
  if (subMonth) subMonth.textContent = formatMonthBn(stats.ym);
  document.getElementById('adm-member-count').textContent = `${toBnNum(state.members.length)} জন সদস্য`;
  document.getElementById('adm-total-dep').textContent = `৳ ${fmtMoney(stats.totalDeposit)}`;
  const cashEl = document.getElementById('adm-cash-balance');
  if (cashEl) {
    const sign = stats.cashInHand >= 0 ? '' : '-';
    cashEl.textContent = `${sign}৳ ${fmtMoney(Math.abs(stats.cashInHand))}`;
    cashEl.className = `text-3xl font-extrabold tabular-nums mt-0.5 ${stats.cashInHand >= 0 ? 'text-white' : 'text-rose-300'}`;
  }

  document.getElementById('adm-total-exp').textContent = `৳ ${fmtMoney(stats.totalExpense)}`;
  const admBibEl = document.getElementById('adm-total-bibidh');
  if (admBibEl) admBibEl.textContent = `৳ ${fmtMoney(stats.totalBibExp)}`;
  const avgEl = document.getElementById('adm-avg-bazaar');
  if (avgEl) avgEl.textContent = `৳ ${fmtMoney(stats.dailyAvgBazaar)}`;
  const todayBzMini = document.getElementById('adm-today-bz-mini');
  if (todayBzMini) todayBzMini.textContent = `আজকের বাজার: ৳ ${fmtMoney(stats.todayBazaarTotal)}`;

  document.getElementById('adm-total-meals').textContent = `${fmtMeal(stats.totalMeals)} টি`;
  const missedEl = document.getElementById('adm-missed-meals');
  if (missedEl) missedEl.textContent = `নেয় নাই: ${fmtMeal(stats.totalMissedMeals)}`;

  document.getElementById('adm-meal-rate').textContent = `৳ ${stats.mealRate.toFixed(2)}`;
  const zone = getRateZone(stats.mealRate);
  document.getElementById('adm-rate-card').className = `${zone.cls} rounded-3xl p-3.5 space-y-1 transition-all`;
  const zoneLbl = document.getElementById('adm-rate-zone-lbl');
  if (zoneLbl) zoneLbl.textContent = zone.label;

  // Today's Kitchen Strip
  const todayCntEl = document.getElementById('adm-today-meal-counts');
  const todayOffCntEl = document.getElementById('adm-today-off-count');
  const kitchenStrip = document.getElementById('adm-today-kitchen-strip');
  if (todayCntEl) {
    todayCntEl.textContent = `দু: ${fmtMeal(stats.todayLunchCount)} • রা: ${fmtMeal(stats.todayDinnerCount)}`;
  }
  if (todayOffCntEl) {
    todayOffCntEl.textContent = stats.todayGuestCount > 0
      ? `মেহমান: +${stats.todayGuestCount}`
      : `আজ বন্ধ: ${toBnNum(stats.todayOffMembers.length)} জন`;
  }
  if (kitchenStrip) {
    if (stats.todayOffMembers.length === 0) {
      kitchenStrip.innerHTML = `<span class="text-emerald-800 font-bold">✓ আজ সবার দুপুর ও রাতের মিল চালু আছে</span><span class="text-[11px] text-slate-500">তারিখ: ${getTodayStr()}</span>`;
    } else {
      const chips = stats.todayOffMembers.map(o => {
        const parts = [];
        if (o.day < 1) parts.push(o.day === 0 ? 'দুপুর বন্ধ' : 'দুপুর হাফ');
        if (o.night < 1) parts.push(o.night === 0 ? 'রাত বন্ধ' : 'রাত হাফ');
        return `<span class="inline-flex items-center gap-1 bg-rose-50 border border-rose-200 text-rose-700 font-semibold px-2 py-0.5 rounded-lg text-[11px]">${escapeHtml(o.name)} (${parts.join(', ')})</span>`;
      }).join('');
      kitchenStrip.innerHTML = `<div class="flex flex-wrap items-center gap-1.5"><span class="text-amber-700 font-bold mr-1">আজ অফ/হাফ:</span>${chips}</div>`;
    }
  }

  // Sync Settings Inputs & Labels
  const fee = getMonthlyFee();
  const div = getBibidhDivisor();
  const ledgerTitle = document.getElementById('adm-ledger-title');
  const ledgerDueCol = document.getElementById('adm-ledger-due-col');
  if (ledgerTitle) ledgerTitle.textContent = `সদস্যদের সিরিয়াল হিসাব (ডিফল্ট ৳${fmtMoney(fee)} • ব্যক্তিগত কিস্তি নিয়ন্ত্রণ)`;
  if (ledgerDueCol) ledgerDueCol.textContent = 'নির্ধারিত';

  const cfgFee = document.getElementById('cfg-monthly-fee');
  const cfgDiv = document.getElementById('cfg-bibidh-div');
  const lcInp = document.getElementById('adm-lunch-cutoff');
  const dcInp = document.getElementById('adm-dinner-cutoff');
  if (cfgFee && document.activeElement !== cfgFee) cfgFee.value = fee;
  if (cfgDiv && document.activeElement !== cfgDiv) cfgDiv.value = div;
  if (lcInp && document.activeElement !== lcInp) lcInp.value = getLunchCutoff();
  if (dcInp && document.activeElement !== dcInp) dcInp.value = getDinnerCutoff();

  // Member Selects across Admin Tabs
  const memberOptionsHtml = state.members.map(m =>
    `<option value="${escapeHtml(m.id)}">${escapeHtml(m.name)}${m.phone ? ' (' + escapeHtml(m.phone) + ')' : ''}</option>`
  ).join('');
  ['adm-dep-member-select', 'adm-bz-member-select', 'bibidh-dep-member-select'].forEach(selId => {
    const sel = document.getElementById(selId);
    if (sel) {
      const prev = sel.value;
      sel.innerHTML = memberOptionsHtml;
      if (prev && state.members.some(m => m.id === prev)) sel.value = prev;
    }
  });

  // Render Sub-tabs
  renderAdminOverviewChart(stats);
  renderAdminDepositLedger(stats);
  renderMasterMealRows();
  renderAdminKhataMatrix(stats);
  renderAdminBibidh(stats);
  renderAdminAllExpenses(stats);
  renderAdminMemberManager();
}

// ============================================================
// SUB-TAB 1: ADMIN OVERVIEW CHART & COMPLETE MEMBER TABLE
// ============================================================
function renderAdminOverviewChart(stats) {
  const summaryStrip = document.getElementById('adm-chart-summary-strip');
  const chartBox = document.getElementById('adm-visual-chart');
  const tbody = document.getElementById('adm-master-chart-tbody');
  const tfoot = document.getElementById('adm-master-chart-tfoot');
  if (!summaryStrip || !chartBox || !tbody || !tfoot) return;

  const memberList = state.members.map((m, idx) => stats.memberStats[m.id] || {
    id: m.id, serial: idx + 1, name: m.name, phone: m.phone || '', isAdmin: m.isAdmin,
    meals: 0, ownMeals: 0, guestMeals: 0, lunchMeals: 0, dinnerMeals: 0,
    missedMeals: 0, possibleMeals: 0, futureOffSlots: 0,
    bazaarAmount: 0, bazaarCount: 0, deposit: 0, cost: 0, balance: 0
  });

  if (memberList.length === 0) {
    summaryStrip.innerHTML = `<p class="text-xs text-slate-500 text-center">কোনো সদস্য নিবন্ধিত নেই।</p>`;
    chartBox.innerHTML = '';
    tbody.innerHTML = `<tr><td colspan="9" class="p-4 text-center text-slate-500">কোনো সদস্য নেই</td></tr>`;
    tfoot.innerHTML = '';
    return;
  }

  // 1. Visual Chart Modes
  if (currentAdminChartMode === 'meals') {
    const totalConsidered = stats.totalMeals + stats.totalMissedMeals;
    const takePct = totalConsidered > 0 ? Math.round((stats.totalMeals / totalConsidered) * 100) : 0;
    const offPct = 100 - takePct;

    summaryStrip.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div class="flex flex-wrap items-center gap-3">
          <span class="inline-flex items-center gap-1.5 text-emerald-800 font-bold"><span class="w-2.5 h-2.5 rounded-sm bg-emerald-600"></span>মিল নিছে: <strong class="tabular-nums">${fmtMeal(stats.totalMeals)}</strong></span>
          <span class="inline-flex items-center gap-1.5 text-rose-700 font-bold"><span class="w-2.5 h-2.5 rounded-sm bg-rose-500"></span>নেয় নাই: <strong class="tabular-nums">${fmtMeal(stats.totalMissedMeals)}</strong></span>
          ${stats.totalGuestMeals > 0 ? `<span class="inline-flex items-center gap-1.5 text-amber-700 font-bold"><span class="w-2.5 h-2.5 rounded-sm bg-amber-400"></span>মেহমান: <strong class="tabular-nums">${stats.totalGuestMeals}</strong></span>` : ''}
        </div>
        <span class="text-[11px] text-slate-600 tabular-nums">উপস্থিতি: <strong class="text-emerald-700">${takePct}%</strong></span>
      </div>
      <div class="w-full h-2.5 rounded-full bg-slate-200 overflow-hidden flex">
        <div style="width:${takePct}%" class="bg-[#0f3d2e] transition-all duration-500"></div>
        <div style="width:${offPct}%" class="bg-rose-500 transition-all duration-500"></div>
      </div>
    `;

    const maxScale = Math.max(1, ...memberList.map(s => s.meals + s.missedMeals));
    chartBox.innerHTML = memberList.map(s => {
      const ownOnly = Math.max(0, roundMeal(s.meals - s.guestMeals));
      const takenW = ((ownOnly / maxScale) * 100).toFixed(2);
      const guestW = ((s.guestMeals / maxScale) * 100).toFixed(2);
      const missedW = ((s.missedMeals / maxScale) * 100).toFixed(2);
      return `
        <div onclick="openMemberDetailModal('${escapeHtml(s.id)}')" class="card-soft hover:border-emerald-400 rounded-2xl p-3 space-y-1.5 cursor-pointer transition">
          <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div class="flex items-center gap-2 min-w-0">
              <span class="text-[11px] font-bold text-slate-400 w-5 tabular-nums">${toBnNum(s.serial)}.</span>
              <span class="font-bold text-slate-900 truncate">${escapeHtml(s.name)}</span>
              ${s.isAdmin ? '<span class="text-[9px] bg-amber-100 text-amber-800 border border-amber-200 px-1.5 py-0.5 rounded font-bold">ম্যানেজার</span>' : ''}
            </div>
            <div class="flex items-center gap-1.5 text-[11px] tabular-nums shrink-0">
              <span class="bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-lg font-bold">নিছে: ${fmtMeal(s.meals)}</span>
              <span class="bg-rose-100 text-rose-700 px-2 py-0.5 rounded-lg font-bold">নেয় নাই: ${fmtMeal(s.missedMeals)}</span>
              <span class="hidden sm:inline bg-amber-100 text-amber-800 px-2 py-0.5 rounded-lg font-semibold">বাজার: ৳${fmtMoney(s.bazaarAmount)}</span>
            </div>
          </div>
          <div class="w-full h-3 bg-slate-200 rounded-full overflow-hidden flex">
            <div style="width:${takenW}%" title="নিছে: ${fmtMeal(ownOnly)}" class="bg-[#0f3d2e] h-full transition-all duration-500"></div>
            ${guestW > 0 ? `<div style="width:${guestW}%" title="মেহমান: ${s.guestMeals}" class="bg-amber-400 h-full transition-all duration-500"></div>` : ''}
            ${missedW > 0 ? `<div style="width:${missedW}%" title="নেয় নাই: ${fmtMeal(s.missedMeals)}" class="bg-rose-500 h-full transition-all duration-500"></div>` : ''}
          </div>
        </div>
      `;
    }).join('');
  } else if (currentAdminChartMode === 'bazaar') {
    summaryStrip.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span class="text-slate-700">মোট মেস বাজার: <strong class="text-rose-700 tabular-nums">৳ ${fmtMoney(stats.totalExpense)}</strong></span>
        <span class="text-slate-700">আজকের বাজার: <strong class="text-amber-700 tabular-nums">৳ ${fmtMoney(stats.todayBazaarTotal)}</strong></span>
        <span class="text-slate-700">দৈনিক গড়: <strong class="text-emerald-700 tabular-nums">৳ ${fmtMoney(stats.dailyAvgBazaar)}</strong></span>
      </div>
    `;
    const maxBz = Math.max(1, ...memberList.map(s => s.bazaarAmount));
    const sortedBz = [...memberList].sort((a, b) => b.bazaarAmount - a.bazaarAmount);
    chartBox.innerHTML = sortedBz.map(s => {
      const w = stats.totalExpense > 0 ? Math.round((s.bazaarAmount / maxBz) * 100) : 0;
      const share = stats.totalExpense > 0 ? Math.round((s.bazaarAmount / stats.totalExpense) * 100) : 0;
      return `
        <div onclick="openMemberDetailModal('${escapeHtml(s.id)}')" class="card-soft hover:border-amber-400 rounded-2xl p-3 space-y-1.5 cursor-pointer transition">
          <div class="flex items-center justify-between gap-2 text-xs">
            <div class="flex items-center gap-2 min-w-0">
              <span class="text-[11px] font-bold text-slate-400 w-5 tabular-nums">${toBnNum(s.serial)}.</span>
              <span class="font-bold text-slate-900 truncate">${escapeHtml(s.name)}</span>
              <span class="text-[10px] text-slate-500">(${toBnNum(s.bazaarCount)} বার)</span>
            </div>
            <div class="flex items-center gap-2 tabular-nums shrink-0 text-[11px]">
              <span class="text-slate-500">${share}%</span>
              <span class="font-extrabold ${s.bazaarAmount > 0 ? 'text-amber-700' : 'text-slate-400'}">৳ ${fmtMoney(s.bazaarAmount)}</span>
            </div>
          </div>
          <div class="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden">
            <div style="width:${w}%" class="bg-amber-500 h-full rounded-full transition-all duration-500"></div>
          </div>
        </div>
      `;
    }).join('');
  } else if (currentAdminChartMode === 'finance') {
    const fee = getMonthlyFee();
    summaryStrip.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span class="text-emerald-800">মোট জমা: <strong class="tabular-nums">৳ ${fmtMoney(stats.totalDeposit)}</strong></span>
        <span class="text-rose-700">মোট খরচ: <strong class="tabular-nums">৳ ${fmtMoney(stats.totalExpense)}</strong></span>
        <span class="${stats.cashInHand >= 0 ? 'text-[#0b2538]' : 'text-rose-700'}">হাতে তহবিল: <strong class="tabular-nums">${stats.cashInHand >= 0 ? '' : '-'}৳ ${fmtMoney(Math.abs(stats.cashInHand))}</strong></span>
      </div>
    `;
    const maxFin = Math.max(fee, ...memberList.map(s => Math.max(s.deposit, s.cost)));
    chartBox.innerHTML = memberList.map(s => {
      const depW = Math.round((s.deposit / maxFin) * 100);
      const costW = Math.round((s.cost / maxFin) * 100);
      const balCls = s.balance >= 0 ? 'text-emerald-700' : 'text-rose-600';
      const balTxt = s.balance >= 0 ? `+৳${fmtMoney(s.balance)}` : `-৳${fmtMoney(Math.abs(s.balance))}`;
      return `
        <div onclick="openMemberDetailModal('${escapeHtml(s.id)}')" class="card-soft hover:border-emerald-400 rounded-2xl p-3 space-y-2 cursor-pointer transition">
          <div class="flex items-center justify-between gap-2 text-xs">
            <span class="font-bold text-slate-900 truncate">${toBnNum(s.serial)}. ${escapeHtml(s.name)}</span>
            <span class="font-extrabold tabular-nums ${balCls}">ব্যালেন্স: ${balTxt}</span>
          </div>
          <div class="space-y-1 text-[10px] tabular-nums">
            <div class="flex items-center gap-2">
              <span class="w-10 text-emerald-700 font-semibold">জমা</span>
              <div class="flex-1 h-2 bg-slate-200 rounded-full overflow-hidden"><div style="width:${depW}%" class="h-full bg-emerald-600 rounded-full"></div></div>
              <span class="w-14 text-right text-emerald-800 font-bold">৳${fmtMoney(s.deposit)}</span>
            </div>
            <div class="flex items-center gap-2">
              <span class="w-10 text-rose-600 font-semibold">খরচ</span>
              <div class="flex-1 h-2 bg-slate-200 rounded-full overflow-hidden"><div style="width:${costW}%" class="h-full bg-rose-500 rounded-full"></div></div>
              <span class="w-14 text-right text-rose-700 font-bold">৳${fmtMoney(s.cost)}</span>
            </div>
          </div>
        </div>
      `;
    }).join('');
  } else {
    const per = stats.bibidhPerPerson;
    summaryStrip.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span class="text-rose-700">মোট বিবিধ খরচ: <strong class="tabular-nums">৳ ${fmtMoney(stats.totalBibExp)}</strong></span>
        <span class="text-indigo-700">জনপ্রতি অংশ (÷${toBnNum(stats.bibDiv)}): <strong class="tabular-nums">৳ ${fmtMoney(per)}</strong></span>
      </div>
    `;
    const maxBib = Math.max(1, per, ...memberList.map(s => s.bibidhPaid || 0));
    chartBox.innerHTML = memberList.map(s => {
      const paid = s.bibidhPaid || 0;
      const due = s.bibidhDue || 0;
      const w = Math.round((paid / maxBib) * 100);
      return `
        <div onclick="openMemberDetailModal('${escapeHtml(s.id)}')" class="card-soft hover:border-indigo-400 rounded-2xl p-3 space-y-1.5 cursor-pointer transition">
          <div class="flex items-center justify-between gap-2 text-xs">
            <span class="font-bold text-slate-900 truncate">${toBnNum(s.serial)}. ${escapeHtml(s.name)}</span>
            <div class="flex items-center gap-2 tabular-nums text-[11px]">
              <span class="text-emerald-700 font-bold">জমা: ৳${fmtMoney(paid)}</span>
              <span class="${due === 0 ? 'text-emerald-700' : 'text-rose-600'} font-bold">${due === 0 ? 'পরিশোধ ✓' : `বাকি: ৳${fmtMoney(due)}`}</span>
            </div>
          </div>
          <div class="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden">
            <div style="width:${w}%" class="h-full ${due === 0 ? 'bg-emerald-600' : 'bg-indigo-500'} rounded-full transition-all duration-500"></div>
          </div>
        </div>
      `;
    }).join('');
  }

  // 2. Complete Master Chart Table (Sortable)
  const sortMode = document.getElementById('adm-chart-sort')?.value || 'serial';
  const sortedTable = [...memberList];
  if (sortMode === 'taken_desc') sortedTable.sort((a, b) => b.meals - a.meals);
  else if (sortMode === 'missed_desc') sortedTable.sort((a, b) => b.missedMeals - a.missedMeals);
  else if (sortMode === 'bazaar_desc') sortedTable.sort((a, b) => b.bazaarAmount - a.bazaarAmount);
  else if (sortMode === 'balance_asc') sortedTable.sort((a, b) => a.balance - b.balance);

  tbody.innerHTML = sortedTable.map(s => {
    const memObj = state.members.find(x => x.id === s.id);
    const memFee = getMemberMonthlyFee(memObj);
    const sig = getDepositSignal(s.deposit, memFee);
    const balBadge = s.balance >= 0
      ? `<span class="text-emerald-700 font-extrabold tabular-nums">+৳${fmtMoney(s.balance)}</span>`
      : `<span class="text-rose-600 font-extrabold tabular-nums">-৳${fmtMoney(Math.abs(s.balance))}</span>`;

    return `
      <tr onclick="openMemberDetailModal('${escapeHtml(s.id)}')" class="hover:bg-emerald-50/50 transition cursor-pointer">
        <td class="p-2.5 text-center font-bold text-slate-400 tabular-nums">${toBnNum(s.serial)}</td>
        <td class="p-2.5">
          <div class="flex items-center gap-2">
            <span class="relative flex h-2.5 w-2.5 shrink-0">
              <span class="status-dot-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${sig.ping}"></span>
              <span class="relative inline-flex rounded-full h-2.5 w-2.5 ${sig.dot}"></span>
            </span>
            <div>
              <div class="font-bold text-slate-900 whitespace-nowrap">${escapeHtml(s.name)}${s.isAdmin ? ' <span class="text-[9px] text-amber-700">(ম্যা:)</span>' : ''}</div>
              ${s.phone ? `<div class="text-[10px] text-slate-500 tabular-nums">${escapeHtml(s.phone)}</div>` : ''}
            </div>
          </div>
        </td>
        <td class="p-2.5 text-center tabular-nums">
          <div class="font-extrabold text-[#0f3d2e]">${fmtMeal(s.meals)}</div>
          <div class="text-[9px] text-slate-500">দু:${fmtMeal(s.lunchMeals)} রা:${fmtMeal(s.dinnerMeals)}${s.guestMeals > 0 ? ` +মে:${s.guestMeals}` : ''}</div>
        </td>
        <td class="p-2.5 text-center tabular-nums">
          <div class="font-extrabold ${s.missedMeals > 0 ? 'text-rose-600' : 'text-slate-400'}">${fmtMeal(s.missedMeals)}</div>
          ${s.futureOffSlots > 0 ? `<div class="text-[9px] text-amber-700">আগামী:${fmtMeal(s.futureOffSlots)}</div>` : ''}
        </td>
        <td class="p-2.5 text-right tabular-nums">
          <div class="font-bold ${s.bazaarAmount > 0 ? 'text-amber-700' : 'text-slate-400'}">৳${fmtMoney(s.bazaarAmount)}</div>
          <div class="text-[9px] text-slate-500">${toBnNum(s.bazaarCount)} বার</div>
        </td>
        <td class="p-2.5 text-right tabular-nums">
          <div class="font-bold text-indigo-700">৳${fmtMoney(s.bibidhPaid || 0)}</div>
          <div class="text-[9px] ${(s.bibidhDue || 0) === 0 ? 'text-emerald-600' : 'text-rose-500'}">${(s.bibidhDue || 0) === 0 ? 'পূর্ণ ✓' : `বাকি: ৳${fmtMoney(s.bibidhDue || 0)}`}</div>
        </td>
        <td class="p-2.5 text-right text-emerald-700 font-bold tabular-nums">৳${fmtMoney(s.deposit)}</td>
        <td class="p-2.5 text-right text-slate-700 tabular-nums">৳${fmtMoney(s.cost)}</td>
        <td class="p-2.5 text-right">${balBadge}</td>
      </tr>
    `;
  }).join('');

  const tblBibEl = document.getElementById('adm-table-total-bibidh');
  if (tblBibEl) {
    tblBibEl.textContent = `মোট বিবিধ: ৳ ${fmtMoney(stats.totalBibExp)} (÷${toBnNum(stats.bibDiv)} = ৳${fmtMoney(stats.bibidhPerPerson)}/জন)`;
  }

  const netTot = stats.totalDeposit - stats.totalExpense;
  const totalBibPaid = memberList.reduce((a, c) => a + (c.bibidhPaid || 0), 0);
  tfoot.innerHTML = `
    <tr>
      <td class="p-2.5 text-center text-slate-500">—</td>
      <td class="p-2.5 text-slate-900">সর্বমোট (${toBnNum(memberList.length)} জন)</td>
      <td class="p-2.5 text-center text-[#0f3d2e] tabular-nums">${fmtMeal(stats.totalMeals)}</td>
      <td class="p-2.5 text-center text-rose-600 tabular-nums">${fmtMeal(stats.totalMissedMeals)}</td>
      <td class="p-2.5 text-right text-amber-700 tabular-nums">৳${fmtMoney(stats.totalExpense)}</td>
      <td class="p-2.5 text-right text-indigo-700 tabular-nums">
        <div>মোট: ৳${fmtMoney(stats.totalBibExp)}</div>
        <div class="text-[9px] text-slate-500 font-semibold">জমা: ৳${fmtMoney(totalBibPaid)}</div>
      </td>
      <td class="p-2.5 text-right text-emerald-700 tabular-nums">৳${fmtMoney(stats.totalDeposit)}</td>
      <td class="p-2.5 text-right text-slate-700 tabular-nums">৳${fmtMoney(stats.totalExpense)}</td>
      <td class="p-2.5 text-right tabular-nums ${netTot >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${netTot >= 0 ? '+' : '-'}৳${fmtMoney(Math.abs(netTot))}</td>
    </tr>
  `;
}

// ============================================================
// SUB-TAB 2: DEPOSIT LEDGER & RECENT DEPOSITS
// ============================================================
function renderAdminDepositLedger(stats) {
  const tbody = document.getElementById('adm-summary-tbody');
  if (tbody) {
    tbody.innerHTML = state.members.map((m, idx) => {
      const s = stats.memberStats[m.id] || { meals: 0, deposit: 0, cost: 0, balance: 0 };
      const fee = getMemberMonthlyFee(m);
      const sig = getDepositSignal(s.deposit, fee);
      const due = Math.max(0, fee - s.deposit);
      const dueBadge = due === 0
        ? `<span class="text-emerald-700 font-bold tabular-nums">পূর্ণ ✓</span>`
        : `<span class="${s.deposit < fee * 0.675 ? 'text-rose-600' : 'text-amber-700'} font-bold tabular-nums">৳${fmtMoney(due)}</span>`;
      const balBadge = s.balance >= 0
        ? `<span class="text-emerald-700 font-bold tabular-nums">+৳${fmtMoney(s.balance)}</span>`
        : `<span class="text-rose-600 font-bold tabular-nums">-৳${fmtMoney(Math.abs(s.balance))}</span>`;

      return `<tr onclick="openAdminDepositModal('${escapeHtml(m.id)}')" class="hover:bg-emerald-50/50 transition cursor-pointer">
        <td class="p-2.5 text-center font-bold text-slate-400">${toBnNum(idx + 1)}</td>
        <td class="p-2.5">
          <div class="flex items-center gap-2">
            <span class="relative flex h-2.5 w-2.5 shrink-0">
              <span class="status-dot-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${sig.ping}"></span>
              <span class="relative inline-flex rounded-full h-2.5 w-2.5 ${sig.dot}"></span>
            </span>
            <div>
              <div class="font-bold text-slate-900">${escapeHtml(m.name)}${m.isAdmin ? ' <span class="text-[9px] text-amber-700">(ম্যা:)</span>' : ''}</div>
              ${m.phone ? `<div class="text-[10px] text-slate-500">${escapeHtml(m.phone)}</div>` : ''}
            </div>
          </div>
        </td>
        <td class="p-2.5 text-right tabular-nums">
          <button type="button" onclick="event.stopPropagation(); admEditMemberFeePrompt('${escapeHtml(m.id)}')" title="নির্ধারিত কিস্তি পরিবর্তন করুন" class="inline-flex items-center gap-1 bg-violet-50 hover:bg-violet-100 border border-violet-200 text-violet-800 px-2 py-0.5 rounded-lg text-[11px] font-bold transition">
            <span>৳${fmtMoney(fee)}</span>
            <span class="text-[10px] text-violet-600">✎</span>
          </button>
        </td>
        <td class="p-2.5 text-right text-emerald-700 font-bold tabular-nums">৳${fmtMoney(s.deposit)}</td>
        <td class="p-2.5 text-right">${dueBadge}</td>
        <td class="p-2.5 text-center text-[#0f3d2e] font-bold tabular-nums">${fmtMeal(s.meals)}</td>
        <td class="p-2.5 text-right text-slate-700 tabular-nums">৳${fmtMoney(s.cost)}</td>
        <td class="p-2.5 text-right">${balBadge}</td>
      </tr>`;
    }).join('');
  }

  const recentBox = document.getElementById('adm-recent-deposits-list');
  const recentCnt = document.getElementById('adm-recent-dep-count');
  if (recentCnt) recentCnt.textContent = `${toBnNum(stats.monthDeposits.length)} টি`;
  if (recentBox) {
    if (stats.monthDeposits.length === 0) {
      recentBox.innerHTML = `<p class="text-slate-500 text-center py-3">এই মাসে এখনো কোনো কিস্তি জমা নেই।</p>`;
    } else {
      recentBox.innerHTML = stats.monthDeposits.slice(0, 25).map(d => {
        const mem = state.members.find(m => m.id === d.memberId);
        return `
          <div class="flex items-center justify-between p-2.5 card-soft rounded-xl">
            <div>
              <span class="font-bold text-slate-900">${escapeHtml(mem ? mem.name : 'অজানা')}</span>
              <span class="text-[10px] text-slate-500 ml-2 tabular-nums">${escapeHtml(d.date)}</span>
            </div>
            <div class="flex items-center gap-2">
              <span class="font-extrabold tabular-nums text-emerald-700">+ ৳ ${fmtMoney(d.amount)}</span>
              <button onclick="admDeleteDepositDirect('${escapeHtml(d.id)}')" class="text-slate-400 hover:text-rose-600 px-1.5">✕</button>
            </div>
          </div>
        `;
      }).join('');
    }
  }
}

function admDeleteDepositDirect(depositId) {
  if (!confirm('এই জমার এন্ট্রি মুছতে চান?')) return;
  state.deposits = state.deposits.filter(d => d.id !== depositId);
  saveState(); renderAll();
  showToast('জমার এন্ট্রি মুছে ফেলা হয়েছে');
}

// ============================================================
// SUB-TAB 3: MASTER KHATA & MATRIX
// ============================================================
function admBulkSetMeals(slot, val) {
  if (!isAdminUnlockedInSession) return showToast('অ্যাডমিন অ্যাক্সেস প্রয়োজন', 'error');
  const date = state.selectedDate || getTodayStr();
  if (state.members.length === 0) return;
  state.members.forEach(m => {
    const entry = getOrInitMealEntry(date, m.id);
    entry[slot] = val;
  });
  saveState(); renderAll();
  const slotName = slot === 'day' ? 'দুপুরের' : 'রাতের';
  showToast(`${date} তারিখের সবার ${slotName} মিল ${val === 1 ? 'চালু (১)' : 'বন্ধ (০)'} হয়েছে`);
}

function renderMasterMealRows() {
  const container = document.getElementById('adm-meal-member-rows');
  const date = state.selectedDate;
  if (!container) return;
  if (state.members.length === 0) {
    container.innerHTML = `<p class="text-xs text-slate-400 text-center py-2">কোনো সদস্য নেই</p>`;
    return;
  }
  container.innerHTML = state.members.map((m, idx) => {
    const meal = getEffectiveMeal(date, m);
    const total = roundMeal(meal.day + meal.night + meal.custom);
    const dCls = meal.day === 1 ? 'bg-emerald-50 border-emerald-300 text-emerald-800' : meal.day === 0.5 ? 'bg-amber-50 border-amber-300 text-amber-800' : 'bg-rose-50 border-rose-200 text-rose-700';
    const nCls = meal.night === 1 ? 'bg-emerald-50 border-emerald-300 text-emerald-800' : meal.night === 0.5 ? 'bg-amber-50 border-amber-300 text-amber-800' : 'bg-rose-50 border-rose-200 text-rose-700';
    return `<div class="flex flex-wrap items-center justify-between p-2.5 card-soft rounded-2xl gap-2">
      <div><span class="text-[11px] text-slate-400 mr-1">${toBnNum(idx + 1)}.</span><span class="text-xs font-bold text-slate-900">${escapeHtml(m.name)}</span><span class="text-[10px] text-emerald-700 font-bold ml-1.5 tabular-nums">(${fmtMeal(total)})</span></div>
      <div class="flex items-center gap-1.5">
        <button onclick="admToggleDay('${date}','${escapeHtml(m.id)}')" class="px-2.5 py-1 text-xs rounded-lg font-bold border transition ${dCls}">দুপুর: ${meal.day === 0 ? 'বন্ধ (চালু করুন)' : fmtMeal(meal.day)}</button>
        <button onclick="admToggleNight('${date}','${escapeHtml(m.id)}')" class="px-2.5 py-1 text-xs rounded-lg font-bold border transition ${nCls}">রাত: ${meal.night === 0 ? 'বন্ধ (চালু করুন)' : fmtMeal(meal.night)}</button>
        <input type="number" min="0" max="20" value="${meal.custom}" onchange="admSetCustom('${date}','${escapeHtml(m.id)}',this.value)" class="w-11 inp-clean text-center text-xs rounded-lg py-1">
      </div></div>`;
  }).join('');
}

function renderAdminKhataMatrix(stats) {
  const table = document.getElementById('adm-khata-matrix');
  if (!table) return;
  const dates = getMonthDates(stats.ym);
  const today = getTodayStr();
  if (state.members.length === 0) {
    table.innerHTML = `<tr><td class="p-3 text-slate-400">কোনো সদস্য নেই</td></tr>`;
    return;
  }

  let html = `<thead class="bg-[#f4f7f5] text-slate-600 border-b border-slate-200"><tr>
    <th class="sticky left-0 z-10 bg-[#f4f7f5] px-3 py-2 text-left border-r border-slate-200">সদস্য</th>`;
  dates.forEach(d => {
    const isToday = d === today;
    html += `<th onclick="admSelectMatrixDate('${d}')" class="px-1.5 py-2 cursor-pointer hover:text-slate-900 ${isToday ? 'text-[#0f3d2e] font-extrabold bg-emerald-100' : ''}">${d.slice(8, 10)}</th>`;
  });
  html += `<th class="px-2.5 py-2 text-emerald-700 border-l border-slate-200">নিছে</th><th class="px-2.5 py-2 text-rose-600">নেয় নাই</th></tr></thead><tbody class="divide-y divide-slate-100">`;

  const dayTotals = {};
  dates.forEach(d => { dayTotals[d] = 0; });

  state.members.forEach((m, idx) => {
    const ms = stats.memberStats[m.id] || { meals: 0, missedMeals: 0 };
    const startDate = m.joinedDate || today;
    html += `<tr><td class="sticky left-0 z-10 bg-white px-3 py-2 text-left font-bold text-slate-900 border-r border-slate-200 whitespace-nowrap">${toBnNum(idx + 1)}. ${escapeHtml(m.name)}</td>`;
    dates.forEach(d => {
      const isFuture = d > today;
      const hasExp = Boolean(state.meals[d]?.[m.id]);
      const isBefore = d < startDate && !hasExp;
      if (isBefore) {
        html += `<td class="px-1.5 py-2 text-slate-300">—</td>`;
      } else {
        const meal = getEffectiveMeal(d, m);
        const c = roundMeal(meal.day + meal.night + meal.custom);
        if (!isFuture || hasExp) dayTotals[d] = roundMeal(dayTotals[d] + c);
        const cls = isFuture ? 'text-slate-400' : c >= 2 ? 'text-emerald-700 font-bold' : c > 0 ? 'text-amber-600 font-bold' : 'text-rose-600 font-bold';
        html += `<td onclick="admSelectMatrixDate('${d}')" class="px-1.5 py-2 cursor-pointer hover:bg-emerald-50 ${cls}">${fmtMeal(c)}</td>`;
      }
    });
    html += `<td class="px-2.5 py-2 font-extrabold text-emerald-700 border-l border-slate-200 tabular-nums">${fmtMeal(ms.meals)}</td>
             <td class="px-2.5 py-2 font-extrabold text-rose-600 tabular-nums">${fmtMeal(ms.missedMeals)}</td></tr>`;
  });

  html += `</tbody><tfoot class="bg-[#f4f7f5] border-t border-slate-200 font-extrabold text-[10px]"><tr>
    <td class="sticky left-0 z-10 bg-[#f4f7f5] px-3 py-2 text-left text-slate-700 border-r border-slate-200">দৈনিক মোট</td>`;
  dates.forEach(d => {
    html += `<td class="px-1.5 py-2 text-[#0f3d2e] tabular-nums">${dayTotals[d] > 0 ? fmtMeal(dayTotals[d]) : '·'}</td>`;
  });
  html += `<td class="px-2.5 py-2 text-emerald-700 border-l border-slate-200 tabular-nums">${fmtMeal(stats.totalMeals)}</td>
           <td class="px-2.5 py-2 text-rose-600 tabular-nums">${fmtMeal(stats.totalMissedMeals)}</td></tr></tfoot>`;
  table.innerHTML = html;
}

function admSelectMatrixDate(date) {
  state.selectedDate = date;
  const picker = document.getElementById('adm-meal-date-picker');
  if (picker) picker.value = date;
  renderMasterMealRows();
  showToast(`${date} তারিখের মিল উপরে লোড হয়েছে`);
}

function admToggleDay(d, id) {
  const m = getOrInitMealEntry(d, id);
  m.day = cycleMealValue(m.day);
  saveState(); renderAll();
}
function admToggleNight(d, id) {
  const m = getOrInitMealEntry(d, id);
  m.night = cycleMealValue(m.night);
  saveState(); renderAll();
}
function admSetCustom(d, id, v) {
  const m = getOrInitMealEntry(d, id);
  m.custom = Math.max(0, parseInt(v, 10) || 0);
  saveState(); renderAll();
}

// ============================================================
// SUB-TAB 4: BAZAAR AUDIT ("কেমন বাজার")
// ============================================================
function renderAdminAllExpenses(stats) {
  const bzTotalEl = document.getElementById('adm-audit-bz-total');
  if (bzTotalEl) bzTotalEl.textContent = `মোট: ৳ ${fmtMoney(stats.totalExpense)}`;

  const todayBzEl = document.getElementById('adm-bz-today');
  const avgBzEl = document.getElementById('adm-bz-daily-avg');
  const cntBzEl = document.getElementById('adm-bz-count');
  const topBzEl = document.getElementById('adm-bz-top-buyer');
  if (todayBzEl) todayBzEl.textContent = `৳ ${fmtMoney(stats.todayBazaarTotal)}`;
  if (avgBzEl) avgBzEl.textContent = `৳ ${fmtMoney(stats.dailyAvgBazaar)}`;
  if (cntBzEl) cntBzEl.textContent = `${toBnNum(stats.monthExpenses.length)} বার`;

  const memberBz = state.members.map(m => {
    const s = stats.memberStats[m.id] || { bazaarAmount: 0, bazaarCount: 0 };
    return { id: m.id, name: m.name, amount: s.bazaarAmount, count: s.bazaarCount };
  }).sort((a, b) => b.amount - a.amount);

  if (topBzEl) {
    const top = memberBz[0];
    topBzEl.textContent = (top && top.amount > 0) ? `${top.name} (৳${fmtMoney(top.amount)})` : '—';
  }

  const buyerBox = document.getElementById('adm-buyer-summary');
  if (buyerBox) {
    const maxAmt = Math.max(1, ...memberBz.map(x => x.amount));
    buyerBox.innerHTML = memberBz.length === 0
      ? `<p class="text-slate-400 text-xs">কোনো সদস্য নেই।</p>`
      : memberBz.map(x => {
        const w = stats.totalExpense > 0 ? Math.round((x.amount / maxAmt) * 100) : 0;
        const pct = stats.totalExpense > 0 ? Math.round((x.amount / stats.totalExpense) * 100) : 0;
        return `
          <div class="card-soft rounded-xl p-2.5 space-y-1">
            <div class="flex items-center justify-between text-xs">
              <span class="font-bold text-slate-900">${escapeHtml(x.name)} <span class="text-[10px] text-slate-500">(${toBnNum(x.count)} বার)</span></span>
              <span class="tabular-nums font-extrabold ${x.amount > 0 ? 'text-amber-700' : 'text-slate-400'}">৳${fmtMoney(x.amount)} <span class="text-[10px] text-slate-500 font-normal">(${pct}%)</span></span>
            </div>
            <div class="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
              <div style="width:${w}%" class="h-full bg-[#0f3d2e] rounded-full"></div>
            </div>
          </div>
        `;
      }).join('');
  }

  // Filter dropdown preserve
  const filterSel = document.getElementById('adm-bz-filter-member');
  if (filterSel) {
    const prev = filterSel.value;
    filterSel.innerHTML = `<option value="">সব সদস্য</option>` + state.members.map(m =>
      `<option value="${escapeHtml(m.id)}">${escapeHtml(m.name)}</option>`
    ).join('');
    filterSel.value = (prev && state.members.some(m => m.id === prev)) ? prev : '';
  }

  const filterMember = filterSel?.value || '';
  const searchQuery = (document.getElementById('adm-bz-search')?.value || '').trim().toLowerCase();

  let filtered = stats.monthExpenses;
  if (filterMember) filtered = filtered.filter(e => e.memberId === filterMember);
  if (searchQuery) {
    filtered = filtered.filter(e => {
      const mem = state.members.find(m => m.id === e.memberId);
      const hay = `${e.date} ${e.desc} ${mem ? mem.name : ''}`.toLowerCase();
      return hay.includes(searchQuery);
    });
  }

  const container = document.getElementById('adm-all-expenses-list');
  if (filtered.length === 0) {
    container.innerHTML = `<p class="text-slate-400 text-center py-4">কোনো বাজার খরচ পাওয়া যায়নি।</p>`;
    return;
  }
  container.innerHTML = filtered.map((e, idx) => {
    const mem = state.members.find(m => m.id === e.memberId);
    return `<div class="flex items-start justify-between gap-2 p-3 card-soft rounded-2xl">
      <div class="min-w-0 flex-1">
        <div class="flex items-center gap-2 text-[11px] text-slate-500">
          <span class="font-bold text-slate-400">${toBnNum(idx + 1)}.</span>
          <span class="tabular-nums">${escapeHtml(e.date)}</span>
          <span>•</span>
          <span class="text-emerald-700 font-bold">${escapeHtml(mem ? mem.name : 'অজানা')}</span>
        </div>
        ${formatExpenseItemsHtml(e)}
      </div>
      <div class="flex items-center gap-2 shrink-0 pt-0.5">
        <span class="font-extrabold tabular-nums text-rose-600 text-xs sm:text-sm">৳ ${fmtMoney(e.amount)}</span>
        <button onclick="admDeleteExpense('${escapeHtml(e.id)}')" class="text-slate-400 hover:text-rose-600 text-xs px-1.5 py-1">✕</button>
      </div>
    </div>`;
  }).join('');
}

function admDeleteExpense(id) {
  if (!confirm('এই বাজার খরচ মুছতে চান?')) return;
  state.expenses = state.expenses.filter(e => e.id !== id);
  saveState(); renderAll();
  showToast('খরচ মুছে ফেলা হয়েছে');
}

// ============================================================
// SUB-TAB 5: BIBIDH
// ============================================================
function renderAdminBibidh(stats) {
  const div = stats.bibDiv;
  const totalBib = stats.totalBibExp;
  const perPerson = stats.bibidhPerPerson;

  const titleEl = document.getElementById('adm-bibidh-title');
  const badgeEl = document.getElementById('adm-bibidh-div-badge');
  const perLblEl = document.getElementById('bibidh-per-label');
  if (titleEl) titleEl.textContent = `বিবিধ হিসাব (${toBnNum(div)} জনে বিভক্ত)`;
  if (badgeEl) badgeEl.textContent = `÷ ${toBnNum(div)} জন`;
  if (perLblEl) perLblEl.textContent = `জনপ্রতি বিবিধ (÷${toBnNum(div)})`;

  const totEl = document.getElementById('bibidh-total-exp');
  const perEl = document.getElementById('bibidh-per-person');
  if (totEl) totEl.textContent = `৳ ${fmtMoney(totalBib)}`;
  if (perEl) perEl.textContent = `৳ ${fmtMoney(perPerson)}`;

  const expList = document.getElementById('adm-bibidh-exp-list');
  if (expList) {
    expList.innerHTML = stats.monthBibExp.length === 0
      ? `<p class="text-slate-500 text-center py-2">এই মাসে কোনো বিবিধ খরচ নেই।</p>`
      : stats.monthBibExp.map((b, i) => `
        <div class="flex items-center justify-between p-2.5 card-soft rounded-xl">
          <div><span class="text-slate-400 mr-1">${toBnNum(i + 1)}.</span><strong class="text-slate-900">${escapeHtml(b.desc)}</strong> <span class="text-[10px] text-slate-500">(${escapeHtml(b.date)})</span></div>
          <div class="flex items-center gap-2"><span class="font-extrabold tabular-nums text-rose-600">৳ ${fmtMoney(b.amount)}</span>
          <button onclick="admDeleteBibidhExp('${escapeHtml(b.id)}')" class="text-slate-400 hover:text-rose-600 px-1">✕</button></div>
        </div>`).join('');
  }

  const tbody = document.getElementById('adm-bibidh-tbody');
  if (tbody) {
    tbody.innerHTML = state.members.map((m, idx) => {
      const s = stats.memberStats[m.id] || { bibidhPaid: 0, bibidhDue: perPerson };
      const paid = s.bibidhPaid;
      const due = s.bibidhDue;
      const ratio = perPerson > 0 ? paid / perPerson : 1;
      const dotCls = ratio >= 0.85 ? 'bg-emerald-500' : ratio >= 0.65 ? 'bg-amber-400' : 'bg-rose-500';
      const dueTxt = due === 0
        ? `<span class="text-emerald-700 font-bold">পরিশোধ ✓</span>`
        : `<span class="${ratio < 0.65 ? 'text-rose-600' : 'text-amber-700'} font-bold tabular-nums">৳ ${fmtMoney(due)}</span>`;
      return `<tr>
        <td class="p-2.5 text-center font-bold text-slate-400">${toBnNum(idx + 1)}</td>
        <td class="p-2.5"><div class="flex items-center gap-2">
          <span class="relative flex h-2.5 w-2.5 shrink-0"><span class="status-dot-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${dotCls}"></span><span class="relative inline-flex rounded-full h-2.5 w-2.5 ${dotCls}"></span></span>
          <span class="font-bold text-slate-900">${escapeHtml(m.name)}</span>
        </div></td>
        <td class="p-2.5 text-right text-emerald-700 font-bold tabular-nums">৳ ${fmtMoney(paid)}</td>
        <td class="p-2.5 text-right">${dueTxt}</td>
      </tr>`;
    }).join('');
  }

  const depList = document.getElementById('adm-bibidh-dep-list');
  if (depList) {
    depList.innerHTML = stats.monthBibDep.length === 0
      ? ''
      : `<p class="text-[11px] text-slate-500 font-semibold pt-1">বিবিধ জমার তালিকা:</p>` + stats.monthBibDep.slice(0, 15).map(d => {
        const mem = state.members.find(m => m.id === d.memberId);
        return `
          <div class="flex items-center justify-between p-2 card-soft rounded-xl">
            <span class="text-slate-800 font-medium">${escapeHtml(mem ? mem.name : 'অজানা')} <span class="text-[10px] text-slate-500">(${escapeHtml(d.date)})</span></span>
            <div class="flex items-center gap-2">
              <span class="text-emerald-700 font-extrabold tabular-nums">+৳${fmtMoney(d.amount)}</span>
              <button onclick="admDeleteBibidhDep('${escapeHtml(d.id)}')" class="text-slate-400 hover:text-rose-600 px-1">✕</button>
            </div>
          </div>
        `;
      }).join('');
  }
}

function admDeleteBibidhExp(id) {
  if (!confirm('এই বিবিধ খরচ মুছতে চান?')) return;
  state.bibidhExpenses = state.bibidhExpenses.filter(b => b.id !== id);
  saveState(); renderAll();
  showToast('বিবিধ খরচ মুছে ফেলা হয়েছে');
}

function admDeleteBibidhDep(id) {
  if (!confirm('এই বিবিধ জমার এন্ট্রি মুছতে চান?')) return;
  state.bibidhDeposits = state.bibidhDeposits.filter(b => b.id !== id);
  saveState(); renderAll();
  showToast('বিবিধ জমার এন্ট্রি মুছে ফেলা হয়েছে');
}

// ============================================================
// SUB-TAB 6: MEMBER MANAGEMENT & SETTINGS
// ============================================================
function renderAdminMemberManager() {
  const list = document.getElementById('adm-members-manage-list');
  if (!list) return;
  if (state.members.length === 0) {
    list.innerHTML = `<p class="text-slate-400 text-center py-3">কোনো সদস্য নেই।</p>`;
    return;
  }
  list.innerHTML = state.members.map((m, idx) => `
    <div class="card-soft rounded-2xl p-3 space-y-2">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p class="font-bold text-slate-900">${toBnNum(idx + 1)}. ${escapeHtml(m.name)} ${m.isAdmin ? '<span class="text-[10px] bg-amber-100 text-amber-800 border border-amber-200 px-1.5 py-0.5 rounded ml-1">ম্যানেজার</span>' : ''}</p>
          <p class="text-[11px] text-slate-500 tabular-nums">${escapeHtml(m.phone || 'ফোন নেই')} • পিন: <strong class="text-slate-800">${escapeHtml(m.pin || '—')}</strong></p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <div class="flex items-center gap-1">
            <label class="text-[10px] text-violet-700 font-semibold">নির্ধারিত (৳):</label>
            <input type="number" min="0" step="100" value="${getMemberMonthlyFee(m)}" onchange="admUpdateMemberMonthlyFee('${escapeHtml(m.id)}', this.value)" class="w-20 inp-clean text-violet-800 font-bold rounded-lg px-2 py-1 text-[11px] text-right tabular-nums">
          </div>
          <div class="flex items-center gap-1">
            <label class="text-[10px] text-slate-500">জয়েন:</label>
            <input type="date" value="${escapeHtml(m.joinedDate || getTodayStr())}" onchange="admUpdateMemberJoinDate('${escapeHtml(m.id)}', this.value)" class="inp-clean rounded-lg px-2 py-1 text-[11px]">
          </div>
        </div>
      </div>
      <div class="flex flex-wrap gap-1.5 text-[11px]">
        <button type="button" onclick="admResetMemberPin('${escapeHtml(m.id)}')" class="bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 px-2.5 py-1 rounded-lg font-semibold">পিন পরিবর্তন</button>
        <button type="button" onclick="admUnlockMemberDevice('${escapeHtml(m.id)}')" class="bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 px-2.5 py-1 rounded-lg font-semibold">ডিভাইস আনলক</button>
        <button type="button" onclick="admToggleMemberRole('${escapeHtml(m.id)}')" class="bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 px-2.5 py-1 rounded-lg font-semibold">${m.isAdmin ? 'সদস্য বানান' : 'ম্যানেজার বানান'}</button>
        <button type="button" onclick="admRemoveMember('${escapeHtml(m.id)}')" class="bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 px-2.5 py-1 rounded-lg font-semibold ml-auto">মুছুন</button>
      </div>
    </div>
  `).join('');
}

function admUpdateMemberMonthlyFee(memberId, rawVal) {
  if (!isAdminUnlockedInSession) return showToast('অ্যাডমিন অ্যাক্সেস প্রয়োজন', 'error');
  const m = state.members.find(x => x.id === memberId);
  if (!m) return;
  const val = parseInt(rawVal, 10);
  if (isNaN(val) || val < 0) return showToast('সঠিক টাকার পরিমাণ দিন', 'error');
  m.monthlyFee = val;
  saveState(); renderAll();
  showToast(`${m.name}-এর মাসিক নির্ধারিত ৳${fmtMoney(val)} সেট হয়েছে`);
}

function admEditMemberFeePrompt(memberId) {
  if (!isAdminUnlockedInSession) return showToast('অ্যাডমিন অ্যাক্সেস প্রয়োজন', 'error');
  const m = state.members.find(x => x.id === memberId);
  if (!m) return;
  const curr = getMemberMonthlyFee(m);
  const entered = prompt(`${m.name}-এর মাসিক নির্ধারিত কিস্তি (৳) কত হবে?`, String(curr));
  if (entered === null) return;
  admUpdateMemberMonthlyFee(memberId, entered);
}

function admUpdateMemberJoinDate(memberId, newDate) {
  if (!newDate) return;
  const m = state.members.find(x => x.id === memberId);
  if (!m) return;
  m.joinedDate = newDate;
  saveState(); renderAll();
  showToast(`${m.name}-এর জয়েন তারিখ আপডেট হয়েছে`);
}

function admResetMemberPin(memberId) {
  const m = state.members.find(x => x.id === memberId);
  if (!m) return;
  const newPin = prompt(`${m.name}-এর নতুন ৪ সংখ্যার পিন দিন:`, m.pin || '1234');
  if (newPin === null) return;
  const trimmed = newPin.trim();
  if (trimmed.length < 4) return showToast('কমপক্ষে ৪ সংখ্যার পিন দিন', 'error');
  m.pin = trimmed;
  saveState(); renderAll();
  showToast(`${m.name}-এর পিন পরিবর্তন হয়েছে`);
}

function admUnlockMemberDevice(memberId) {
  const m = state.members.find(x => x.id === memberId);
  if (!m) return;
  m.deviceId = '';
  saveState(); renderAll();
  showToast(`${m.name}-এর ডিভাইস লক খোলা হয়েছে`);
}

function admToggleMemberRole(memberId) {
  const m = state.members.find(x => x.id === memberId);
  if (!m) return;
  m.isAdmin = !m.isAdmin;
  saveState(); renderAll();
  showToast(`${m.name} এখন ${m.isAdmin ? 'ম্যানেজার' : 'সাধারণ সদস্য'}`);
}

function admRemoveMember(memberId) {
  const m = state.members.find(x => x.id === memberId);
  if (!m) return;
  if (currentLoggedInUser && m.id === currentLoggedInUser.id) {
    return showToast('আপনি নিজেকে মুছতে পারবেন না', 'error');
  }
  if (!confirm(`"${m.name}" সদস্যকে তালিকা থেকে মুছতে চান?`)) return;
  state.members = state.members.filter(x => x.id !== memberId);
  saveState(); renderAll();
  showToast('সদস্য মুছে ফেলা হয়েছে');
}

function admExportBackup() {
  const str = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(state, null, 2));
  const a = document.createElement('a');
  a.setAttribute("href", str);
  a.setAttribute("download", `ideal_home_backup_${getTodayStr()}.json`);
  a.click();
  showToast('ব্যাকআপ ডাউনলোড হচ্ছে');
}

function admImportBackup(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = function(e) {
    try {
      const parsed = JSON.parse(e.target.result);
      if (!parsed || !Array.isArray(parsed.members)) {
        return showToast('সঠিক Ideal Home ব্যাকআপ ফাইল নয়', 'error');
      }
      if (!confirm(`এই ব্যাকআপ ফাইলটি (${parsed.members.length} জন সদস্য) রিস্টোর করতে চান? বর্তমান ডাটা পরিবর্তন হবে।`)) return;
      state.members = parsed.members || [];
      state.meals = parsed.meals || {};
      state.expenses = parsed.expenses || [];
      state.deposits = parsed.deposits || [];
      state.bibidhExpenses = parsed.bibidhExpenses || [];
      state.bibidhDeposits = parsed.bibidhDeposits || [];
      state.notifications = parsed.notifications || [];
      if (parsed.adminCode) state.adminCode = parsed.adminCode;
      if (parsed.settings) state.settings = { ...state.settings, ...parsed.settings };
      saveState(); renderAll();
      showToast('ব্যাকআপ রিস্টোর সম্পন্ন হয়েছে ✓');
    } catch (err) {
      showToast('ফাইল পড়তে সমস্যা হয়েছে', 'error');
    }
  };
  reader.readAsText(file);
  event.target.value = '';
}

function admResetSelectedMonth() {
  const ym = state.selectedMonth;
  if (!confirm(`সতর্কতা: শুধুমাত্র "${formatMonthBn(ym)}" মাসের মিল, বাজার, বিবিধ ও কিস্তি মুছে ফেলা হবে। সদস্য তালিকা ও অন্য মাস ঠিক থাকবে। নিশ্চিত?`)) return;
  Object.keys(state.meals).forEach(d => {
    if (d.startsWith(ym)) delete state.meals[d];
  });
  state.expenses = state.expenses.filter(e => !(e.date || '').startsWith(ym));
  state.deposits = state.deposits.filter(d => !(d.date || '').startsWith(ym));
  state.bibidhExpenses = state.bibidhExpenses.filter(b => !(b.date || '').startsWith(ym));
  state.bibidhDeposits = state.bibidhDeposits.filter(b => !(b.date || '').startsWith(ym));
  saveState(); renderAll();
  showToast(`${formatMonthBn(ym)} মাসের খাতা রিসেট হয়েছে`);
}

function admResetMonth() {
  if (confirm('সতর্কতা: এটি সকল মাসের মিল, বাজার খরচ, বিবিধ ও কিস্তি মুছে সম্পূর্ণ নতুন খাতা শুরু করবে। নিশ্চিত?')) {
    state.meals = {}; state.expenses = []; state.deposits = []; state.bibidhExpenses = []; state.bibidhDeposits = []; state.notifications = [];
    saveState(); renderAll();
    showToast('সম্পূর্ণ নতুন খাতা শুরু হয়েছে');
  }
}

// ============================================================
// MODALS: DEPOSIT HISTORY & MEMBER FULL DETAIL
// ============================================================
function openAdminDepositModal(memberId) {
  const member = state.members.find(m => m.id === memberId);
  if (!member) return;
  document.getElementById('adm-dep-modal-title').textContent = `${member.name}-এর কিস্তি জমার ইতিহাস`;
  const list = document.getElementById('adm-dep-modal-list');
  const memberDeposits = state.deposits.filter(d => d.memberId === memberId && (d.date || '').startsWith(state.selectedMonth));
  if (memberDeposits.length === 0) {
    list.innerHTML = `<p class="text-slate-500 text-center py-4">এই মাসে কোনো কিস্তি জমা নেই।</p>`;
  } else {
    list.innerHTML = memberDeposits.map(d => `
      <div class="flex items-center justify-between p-2.5 card-soft rounded-xl">
        <span class="text-slate-700 font-semibold">${escapeHtml(d.date)}</span>
        <div class="flex items-center gap-2"><span class="font-extrabold tabular-nums text-emerald-700">+ ৳ ${fmtMoney(d.amount)}</span>
        <button onclick="admDeleteDeposit('${escapeHtml(d.id)}','${escapeHtml(memberId)}')" class="text-slate-400 hover:text-rose-600 px-1.5">✕</button></div>
      </div>`).join('');
  }
  document.getElementById('adm-deposit-modal').classList.remove('hidden');
}

function closeAdminDepositModal() { document.getElementById('adm-deposit-modal').classList.add('hidden'); }

function admDeleteDeposit(depositId, memberId) {
  if (!confirm('এই জমার এন্ট্রি মুছতে চান?')) return;
  state.deposits = state.deposits.filter(d => d.id !== depositId);
  saveState(); renderAll(); openAdminDepositModal(memberId);
  showToast('জমার এন্ট্রি মুছে ফেলা হয়েছে');
}

function openMemberDetailModal(memberId) {
  const stats = calculateStats();
  const member = state.members.find(m => m.id === memberId);
  const s = stats.memberStats[memberId];
  if (!member || !s) return;

  document.getElementById('adm-detail-title').textContent = member.name;
  document.getElementById('adm-detail-sub').textContent = `${formatMonthBn(stats.ym)} • ${member.phone || 'ফোন নেই'}`;

  const memberDeps = stats.monthDeposits.filter(d => d.memberId === memberId);
  const memberExps = stats.monthExpenses.filter(e => e.memberId === memberId);
  const balTxt = s.balance >= 0 ? `+৳${fmtMoney(s.balance)} (পাবে)` : `-৳${fmtMoney(Math.abs(s.balance))} (দিবে)`;

  const body = document.getElementById('adm-detail-body');
  body.innerHTML = `
    <div class="grid grid-cols-2 gap-2.5 text-center">
      <div class="pastel-mint p-3 rounded-2xl">
        <p class="text-[10px] text-slate-600">মিল নিছে</p>
        <p class="text-base font-extrabold text-[#0f3d2e] tabular-nums">${fmtMeal(s.meals)} টি</p>
        <p class="text-[10px] text-slate-500">দু: ${fmtMeal(s.lunchMeals)} • রা: ${fmtMeal(s.dinnerMeals)} • মে: ${s.guestMeals}</p>
      </div>
      <div class="pastel-pink p-3 rounded-2xl">
        <p class="text-[10px] text-slate-600">মিল নেয় নাই (বন্ধ)</p>
        <p class="text-base font-extrabold text-rose-700 tabular-nums">${fmtMeal(s.missedMeals)} টি</p>
        <p class="text-[10px] text-slate-500">সম্ভাব্য: ${s.possibleMeals} বেলা</p>
      </div>
      <div class="pastel-peach p-3 rounded-2xl">
        <p class="text-[10px] text-slate-600">বাজার করেছে (${toBnNum(s.bazaarCount)} বার)</p>
        <p class="text-base font-extrabold text-amber-800 tabular-nums">৳ ${fmtMoney(s.bazaarAmount)}</p>
      </div>
      <div class="pastel-blue p-3 rounded-2xl">
        <p class="text-[10px] text-slate-600">জমা ও ব্যালেন্স</p>
        <p class="text-sm font-bold text-emerald-700 tabular-nums">জমা: ৳${fmtMoney(s.deposit)}</p>
        <p class="text-[11px] font-extrabold ${s.balance >= 0 ? 'text-emerald-700' : 'text-rose-600'} tabular-nums">${balTxt}</p>
      </div>
    </div>

    <div class="space-y-1.5">
      <p class="font-bold text-slate-900">কিস্তি জমার তালিকা (${toBnNum(memberDeps.length)})</p>
      ${memberDeps.length === 0 ? `<p class="text-slate-500">কোনো জমা নেই</p>` : memberDeps.map(d => `
        <div class="flex items-center justify-between p-2 card-soft rounded-xl">
          <span class="text-slate-700 tabular-nums">${escapeHtml(d.date)}</span>
          <span class="font-extrabold text-emerald-700 tabular-nums">+ ৳${fmtMoney(d.amount)}</span>
        </div>
      `).join('')}
    </div>

    <div class="space-y-1.5">
      <p class="font-bold text-slate-900">বাজার খরচের তালিকা (${toBnNum(memberExps.length)})</p>
      ${memberExps.length === 0 ? `<p class="text-slate-500">কোনো বাজার খরচ নেই</p>` : memberExps.map(e => `
        <div class="p-2 card-soft rounded-xl space-y-1">
          <div class="flex items-center justify-between">
            <span class="text-slate-500 tabular-nums">${escapeHtml(e.date)}</span>
            <span class="font-extrabold text-rose-600 tabular-nums">৳${fmtMoney(e.amount)}</span>
          </div>
          <p class="text-slate-800 font-medium">${escapeHtml(e.desc)}</p>
        </div>
      `).join('')}
    </div>
  `;

  document.getElementById('adm-member-detail-modal').classList.remove('hidden');
}

function closeMemberDetailModal() {
  document.getElementById('adm-member-detail-modal').classList.add('hidden');
}

document.addEventListener('DOMContentLoaded', initApp);
