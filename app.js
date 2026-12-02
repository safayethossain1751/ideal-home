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

const MONTHLY_FEE = 4000;
const BN_DAYS = ['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহঃ', 'শুক্র', 'শনি'];
const BN_MONTHS = ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'];
const BN_NUMS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

function toBnNum(n) {
  return String(n).split('').map(c => BN_NUMS[c] !== undefined ? BN_NUMS[c] : c).join('');
}

function getTodayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatMonthBn(ym) {
  if (!ym || !ym.includes('-')) return ym;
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
  selectedDate: getTodayStr(),
  selectedMonth: getTodayStr().slice(0, 7)
};

let currentLoggedInUser = null;
let isAdminUnlockedInSession = false;
let tempPhotoData = '';
let tempEditPhotoData = '';
let deferredPrompt = null;
let firebaseConnected = false;
let toastTimer = null;
let lastNotifCount = -1;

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

// Firebase Listener
function setupFirebaseListener() {
  dataRef.on('value', (snapshot) => {
    const data = snapshot.val();
    if (!data) { saveToFirebase(); return; }

    firebaseConnected = true;
    document.getElementById('loading-screen').classList.add('hidden');

    state.members = Array.isArray(data.members) ? data.members.filter(m => m !== '__EMPTY__') : [];
    state.meals = (data.meals && typeof data.meals === 'object') ? data.meals : {};
    delete state.meals.init;
    state.expenses = Array.isArray(data.expenses) ? data.expenses.filter(e => e !== '__EMPTY__') : [];
    state.deposits = Array.isArray(data.deposits) ? data.deposits.filter(d => d !== '__EMPTY__') : [];
    state.bibidhExpenses = Array.isArray(data.bibidhExpenses) ? data.bibidhExpenses.filter(b => b !== '__EMPTY__') : [];
    state.bibidhDeposits = Array.isArray(data.bibidhDeposits) ? data.bibidhDeposits.filter(b => b !== '__EMPTY__') : [];
    state.notifications = Array.isArray(data.notifications) ? data.notifications.filter(n => n !== '__EMPTY__') : [];
    if (data.adminCode) state.adminCode = data.adminCode;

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
    document.getElementById('loading-screen').classList.add('hidden');
    evaluateScreen();
  });

  setTimeout(() => {
    document.getElementById('loading-screen').classList.add('hidden');
    if (!firebaseConnected) evaluateScreen();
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
    adminCode: state.adminCode
  }).catch(err => console.error('Save error:', err));
}

function saveState() {
  saveLocalOnly();
  saveToFirebase();
}

function loadLocalState() {
  const savedMembers = localStorage.getItem('ih_members');
  const savedMeals = localStorage.getItem('ih_meals');
  const savedExpenses = localStorage.getItem('ih_expenses');
  const savedDeposits = localStorage.getItem('ih_deposits');
  const savedBibExp = localStorage.getItem('ih_bibidh_exp');
  const savedBibDep = localStorage.getItem('ih_bibidh_dep');
  const savedNotifs = localStorage.getItem('ih_notifications');
  const savedUser = localStorage.getItem('ih_current_user');
  const savedAdminCode = localStorage.getItem('ih_admin_code');

  state.members = savedMembers ? JSON.parse(savedMembers) : [];
  state.meals = savedMeals ? JSON.parse(savedMeals) : {};
  state.expenses = savedExpenses ? JSON.parse(savedExpenses) : [];
  state.deposits = savedDeposits ? JSON.parse(savedDeposits) : [];
  state.bibidhExpenses = savedBibExp ? JSON.parse(savedBibExp) : [];
  state.bibidhDeposits = savedBibDep ? JSON.parse(savedBibDep) : [];
  state.notifications = savedNotifs ? JSON.parse(savedNotifs) : [];
  if (savedAdminCode) state.adminCode = savedAdminCode;

  if (savedUser) {
    try {
      currentLoggedInUser = JSON.parse(savedUser);
      if (currentLoggedInUser.isAdmin) isAdminUnlockedInSession = true;
    } catch (e) { currentLoggedInUser = null; }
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

// Screen Evaluator
function evaluateScreen() {
  const authScreen = document.getElementById('auth-screen');
  const mainApp = document.getElementById('main-app');
  if (currentLoggedInUser) {
    authScreen.classList.add('hidden');
    mainApp.classList.remove('hidden');
    updateHeaderAndProfile();
    renderAll();
  } else {
    authScreen.classList.remove('hidden');
    mainApp.classList.add('hidden');
    populateLoginSelect();
    const devMember = getDeviceRegisteredMember();
    if (devMember || state.members.length > 0) switchAuthTab('login');
    else switchAuthTab('register');
  }
}

function updateHeaderAndProfile() {
  if (!currentLoggedInUser) return;
  document.getElementById('topUserName').textContent = currentLoggedInUser.name;
  document.getElementById('topUserRole').textContent = currentLoggedInUser.isAdmin ? 'ম্যানেজার' : 'সদস্য';
  document.getElementById('topUserRole').className = currentLoggedInUser.isAdmin ? 'text-[10px] text-amber-400 font-semibold leading-tight' : 'text-[10px] text-emerald-400 leading-tight';
  document.getElementById('headerSubtitle').textContent = currentLoggedInUser.isAdmin ? 'ম্যানেজার মোড' : 'ব্যক্তিগত খাতা';

  const avatarEl = document.getElementById('topUserAvatar');
  avatarEl.innerHTML = currentLoggedInUser.photo ? `<img src="${currentLoggedInUser.photo}" class="w-full h-full object-cover">` : currentLoggedInUser.name.charAt(0);

  document.getElementById('my-profile-name').textContent = currentLoggedInUser.name;
  const phoneText = currentLoggedInUser.phone ? `${currentLoggedInUser.phone} • ` : '';
  document.getElementById('my-profile-meta').textContent = `${phoneText}বয়স: ${currentLoggedInUser.age || 22} • ${currentLoggedInUser.isAdmin ? 'মেস ম্যানেজার' : 'সদস্য'}`;
  const bigAvatar = document.getElementById('my-profile-big-avatar');
  bigAvatar.innerHTML = currentLoggedInUser.photo ? `<img src="${currentLoggedInUser.photo}" class="w-full h-full object-cover">` : currentLoggedInUser.name.charAt(0);

  const editName = document.getElementById('edit-prof-name');
  const editPhone = document.getElementById('edit-prof-phone');
  const editAge = document.getElementById('edit-prof-age');
  if (editName) editName.value = currentLoggedInUser.name;
  if (editPhone) editPhone.value = currentLoggedInUser.phone || '';
  if (editAge) editAge.value = currentLoggedInUser.age || 22;

  const expLoggedName = document.getElementById('expense-logged-name');
  if (expLoggedName) expLoggedName.textContent = currentLoggedInUser.name;
  if (currentLoggedInUser.isAdmin) isAdminUnlockedInSession = true;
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
    regBtn.className = 'py-2 rounded-lg bg-emerald-600 text-white transition';
    logBtn.className = 'py-2 rounded-lg text-slate-400 hover:text-white transition';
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
    logBtn.className = 'py-2 rounded-lg bg-emerald-600 text-white transition';
    regBtn.className = 'py-2 rounded-lg text-slate-400 hover:text-white transition';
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
  select.innerHTML = state.members.map(m => `<option value="${m.id}">${m.name}${m.phone ? ' • ' + m.phone : ''} (${m.isAdmin ? 'ম্যানেজার' : 'সদস্য'})</option>`).join('');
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
    const age = parseInt(document.getElementById('screen-reg-age').value) || 22;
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
      showToast('ম্যানেজার কন্ট্রোল রুম আনলক হয়েছে');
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
    showToast(`বিবিধ খরচ যোগ হয়েছে (÷৭ = ৳${Math.ceil(amount / 7)}/জন)`);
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
    const newAge = parseInt(document.getElementById('edit-prof-age').value) || 22;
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
  ['ledger', 'deposit', 'khata', 'bibidh', 'audit'].forEach(s => {
    document.getElementById(`adm-sub-${s}`)?.classList.toggle('hidden', s !== sub);
    const btn = document.getElementById(`adm-sub-btn-${s}`);
    if (btn) {
      btn.className = s === sub
        ? 'px-3 py-2 rounded-xl bg-emerald-600 text-white whitespace-nowrap transition'
        : 'px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 whitespace-nowrap transition';
    }
  });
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
      custom: parseInt(saved.custom) || 0,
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

// Monthly Stats
function calculateStats() {
  const ym = state.selectedMonth;
  const today = getTodayStr();
  const dates = getMonthDates(ym);
  const monthExpenses = state.expenses.filter(e => (e.date || '').startsWith(ym));
  const monthDeposits = state.deposits.filter(d => (d.date || '').startsWith(ym));

  const totalExpense = monthExpenses.reduce((a, c) => a + c.amount, 0);
  const totalDeposit = monthDeposits.reduce((a, c) => a + c.amount, 0);

  const memberStats = {};
  state.members.forEach(m => {
    memberStats[m.id] = { name: m.name, phone: m.phone || '', age: m.age || 22, isAdmin: m.isAdmin, meals: 0, deposit: 0, cost: 0, balance: 0 };
  });

  let totalMeals = 0;
  dates.forEach(d => {
    state.members.forEach(m => {
      const startDate = m.joinedDate || today;
      const hasExplicit = Boolean(state.meals[d]?.[m.id]);
      if (d > today && !hasExplicit) return;
      if (d < startDate && !hasExplicit) return;
      const meal = getEffectiveMeal(d, m);
      const count = meal.day + meal.night + meal.custom;
      memberStats[m.id].meals += count;
      totalMeals += count;
    });
  });

  monthDeposits.forEach(d => { if (memberStats[d.memberId]) memberStats[d.memberId].deposit += d.amount; });
  const mealRate = totalMeals > 0 ? (totalExpense / totalMeals) : 0;
  state.members.forEach(m => {
    const s = memberStats[m.id];
    s.cost = s.meals * mealRate;
    s.balance = s.deposit - s.cost;
  });

  return { ym, totalExpense, totalDeposit, totalMeals, mealRate, memberStats, monthExpenses, monthDeposits };
}

function getRateZone(rate) {
  if (!rate || rate <= 0) return { cls: 'rate-anim-neutral' };
  if (rate <= 45) return { cls: 'rate-anim-green' };
  if (rate <= 55) return { cls: 'rate-anim-yellow' };
  return { cls: 'rate-anim-red' };
}

function getDepositSignal(deposit) {
  const due = Math.max(0, MONTHLY_FEE - deposit);
  if (deposit >= 3500) {
    return {
      cls: 'rate-anim-green',
      dot: 'bg-emerald-400',
      ping: 'status-dot-ping bg-emerald-400',
      bar: 'bg-gradient-to-r from-emerald-500 via-teal-400 to-emerald-500',
      badgeCls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
      badgeText: due === 0 ? 'সবুজ বাতি • পরিশোধিত' : 'সবুজ বাতি • ভালো জমা',
      dueText: due === 0 ? '৳ ৪,০০০ পরিশোধিত ✓' : `আরও বাকি: ৳ ${due.toLocaleString()}`,
      shortLabel: 'সবুজ'
    };
  }
  if (deposit >= 2700) {
    return {
      cls: 'rate-anim-yellow',
      dot: 'bg-amber-400',
      ping: 'status-dot-ping bg-amber-400',
      bar: 'bg-gradient-to-r from-amber-500 via-yellow-400 to-amber-500',
      badgeCls: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
      badgeText: 'হলুদ বাতি • আরও জমা দিন',
      dueText: `আরও বাকি: ৳ ${due.toLocaleString()}`,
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
    dueText: `আরও অ্যাড করতে হবে: ৳ ${due.toLocaleString()}`,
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
  const s = stats.memberStats[currentLoggedInUser.id] || { meals: 0, deposit: 0 };
  const myBazaarTotal = stats.monthExpenses.filter(e => e.memberId === currentLoggedInUser.id).reduce((a, c) => a + c.amount, 0);
  const myBzEl = document.getElementById('dash-my-bazaar');
  const messBzEl = document.getElementById('dash-mess-bazaar');
  if (myBzEl) myBzEl.textContent = `আমার বাজার: ৳ ${myBazaarTotal.toLocaleString()}`;
  if (messBzEl) messBzEl.textContent = `মেস বাজার: ৳ ${stats.totalExpense.toLocaleString()}`;

  document.getElementById('personalWelcomeTitle').textContent = currentLoggedInUser.name;
  document.getElementById('dash-month-badge').textContent = formatMonthBn(stats.ym);
  document.getElementById('my-stat-deposit').textContent = `৳ ${s.deposit.toLocaleString()}`;
  document.getElementById('my-stat-meals').textContent = `${s.meals} টি`;

  const sig = getDepositSignal(s.deposit);
  const pct = Math.min(100, Math.round((s.deposit / MONTHLY_FEE) * 100));

  document.getElementById('dash-deposit-signal-card').className = `${sig.cls} rounded-xl p-4 space-y-3 transition-all`;
  document.getElementById('dash-signal-dot').className = `relative inline-flex rounded-full h-4 w-4 ${sig.dot}`;
  document.getElementById('dash-signal-ping').className = `absolute inline-flex h-full w-full rounded-full opacity-75 ${sig.ping}`;
  document.getElementById('my-stat-due').textContent = sig.dueText;

  const badge = document.getElementById('dash-signal-badge');
  badge.textContent = sig.badgeText;
  badge.className = `text-[11px] font-semibold px-2.5 py-1 rounded-lg border shrink-0 ${sig.badgeCls}`;

  const bar = document.getElementById('dash-deposit-progress');
  bar.className = `h-full rounded-full transition-all duration-500 progress-shimmer ${sig.bar}`;
  bar.style.width = `${pct}%`;
  document.getElementById('dash-deposit-submsg').textContent = `মোট জমা: ৳ ${s.deposit.toLocaleString()} / ৳ ৪,০০০`;
  document.getElementById('dash-deposit-pct').textContent = `${pct}%`;

  const today = getTodayStr();
  document.getElementById('today-date-badge').textContent = `তারিখ: ${today}`;
  const todayMeal = getEffectiveMeal(today, currentLoggedInUser);

  applySwitchBtn('today-lunch-btn', 'today-lunch-sub', 'today-lunch-pill', todayMeal.day > 0, todayMeal.day === 0.5 ? 'হাফ (০.৫)' : 'চালু (১)', 'বন্ধ (০)');
  applySwitchBtn('today-dinner-btn', 'today-dinner-sub', 'today-dinner-pill', todayMeal.night > 0, todayMeal.night === 0.5 ? 'হাফ (০.৫)' : 'চালু (১)', 'বন্ধ (০)');
}

function applySwitchBtn(btnId, subId, pillId, isOn, onTxt, offTxt) {
  const btn = document.getElementById(btnId);
  const sub = document.getElementById(subId);
  const pill = document.getElementById(pillId);
  const knob = pill?.firstElementChild;
  if (!btn || !pill || !knob) return;
  if (isOn) {
    btn.className = 'flex items-center justify-between p-3.5 rounded-xl border bg-emerald-950/50 border-emerald-500/40 text-white transition active:scale-[0.98]';
    pill.className = 'w-10 h-6 rounded-full flex items-center px-1 bg-emerald-500 transition';
    knob.className = 'w-4 h-4 rounded-full bg-white shadow translate-x-4 transition-transform';
    sub.textContent = onTxt;
    sub.className = 'text-[11px] text-emerald-300';
  } else {
    btn.className = 'flex items-center justify-between p-3.5 rounded-xl border bg-slate-950 border-slate-800 text-slate-400 transition active:scale-[0.98]';
    pill.className = 'w-10 h-6 rounded-full flex items-center px-1 bg-slate-700 transition';
    knob.className = 'w-4 h-4 rounded-full bg-slate-300 shadow translate-x-0 transition-transform';
    sub.textContent = offTxt;
    sub.className = 'text-[11px] text-rose-400';
  }
}

function toggleTodayLunch() {
  const today = getTodayStr();
  const meal = getOrInitMealEntry(today, currentLoggedInUser.id);
  meal.day = parseMealVal(meal.day) > 0 ? 0 : 1;
  if (meal.day === 0) pushManagerNotification(`${currentLoggedInUser.name} আজ (${today}) দুপুরের মিল বন্ধ করেছেন`);
  saveState(); renderAll();
  showToast(meal.day ? 'আজ দুপুরের মিল চালু হয়েছে' : 'আজ দুপুরের মিল বন্ধ (ম্যানেজারকে জানানো হয়েছে)');
}

function toggleTodayDinner() {
  const today = getTodayStr();
  const meal = getOrInitMealEntry(today, currentLoggedInUser.id);
  meal.night = parseMealVal(meal.night) > 0 ? 0 : 1;
  if (meal.night === 0) pushManagerNotification(`${currentLoggedInUser.name} আজ (${today}) রাতের মিল বন্ধ করেছেন`);
  saveState(); renderAll();
  showToast(meal.night ? 'আজ রাতের মিল চালু হয়েছে' : 'আজ রাতের মিল বন্ধ (ম্যানেজারকে জানানো হয়েছে)');
}

// 1-Click Date Range Meal Off/On (e.g. 15th to 30th)
function applyMealRange(targetVal) {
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

// Monthly Hajira Khata (supports Full 1, Half 0.5, Off 0)
function mealBtnStyle(val) {
  if (val === 1) return { cls: 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300', txt: '✓ পূর্ণ (১)' };
  if (val === 0.5) return { cls: 'bg-amber-500/15 border-amber-500/40 text-amber-300', txt: '◐ হাফ (০.৫)' };
  return { cls: 'bg-rose-500/10 border-rose-500/30 text-rose-400', txt: '✗ বন্ধ (০)' };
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
      return `<tr class="opacity-40 bg-slate-950/30">
        <td class="py-2 px-3 font-medium text-slate-500">${dayNum} <span class="text-[10px]">(${dayName})</span></td>
        <td colspan="4" class="py-2 px-3 text-center text-[11px] text-slate-600">জয়েন করার আগে</td>
      </tr>`;
    }

    const meal = getEffectiveMeal(d, currentLoggedInUser);
    const dayTotal = meal.day + meal.night + meal.custom;

    if (!isFuture || meal.explicit) {
      sumDay += meal.day;
      sumNight += meal.night;
      sumTotal += dayTotal;
      if (meal.day === 0) sumOff++;
      if (meal.night === 0) sumOff++;
    }

    const dStyle = mealBtnStyle(meal.day);
    const nStyle = mealBtnStyle(meal.night);

    const lunchBtn = `<button onclick="toggleKhataMeal('${d}','day')" class="px-2 py-1 rounded-lg text-[11px] font-semibold border transition active:scale-95 ${dStyle.cls}">${dStyle.txt}</button>`;
    const dinnerBtn = `<button onclick="toggleKhataMeal('${d}','night')" class="px-2 py-1 rounded-lg text-[11px] font-semibold border transition active:scale-95 ${nStyle.cls}">${nStyle.txt}</button>`;

    const guestCtrl = `<div class="inline-flex items-center gap-1 bg-slate-950 border border-slate-800 rounded-lg px-1 py-0.5">
      <button onclick="stepKhataCustom('${d}',-1)" class="w-5 h-5 text-slate-400 hover:text-white">-</button>
      <span class="w-4 text-center tabular-nums text-white">${meal.custom}</span>
      <button onclick="stepKhataCustom('${d}',1)" class="w-5 h-5 text-slate-400 hover:text-white">+</button>
    </div>`;

    return `<tr class="${isToday ? 'bg-emerald-950/35 border-l-2 border-l-emerald-500' : isFuture ? 'opacity-65' : ''}">
      <td class="py-2 px-3">
        <div class="flex items-center gap-1.5">
          <span class="font-semibold tabular-nums ${isToday ? 'text-emerald-300' : 'text-white'}">${dayNum}</span>
          <span class="text-[11px] text-slate-400">${dayName}</span>
          ${isToday ? '<span class="text-[9px] bg-emerald-600 text-white px-1.5 py-0.5 rounded">আজ</span>' : ''}
          ${isFuture ? '<span class="text-[9px] bg-slate-800 text-slate-400 px-1.5 py-0.5 rounded">আগামী</span>' : ''}
        </div>
      </td>
      <td class="py-2 px-1.5 text-center">${lunchBtn}</td>
      <td class="py-2 px-1.5 text-center">${dinnerBtn}</td>
      <td class="py-2 px-1.5 text-center">${guestCtrl}</td>
      <td class="py-2 px-3 text-right font-bold tabular-nums ${dayTotal === 0 ? 'text-rose-400' : 'text-emerald-400'}">${dayTotal}</td>
    </tr>`;
  }).join('');

  document.getElementById('khata-sum-total').textContent = sumTotal;
  document.getElementById('khata-sum-day').textContent = sumDay;
  document.getElementById('khata-sum-night').textContent = sumNight;
  document.getElementById('khata-sum-off').textContent = sumOff;
  document.getElementById('khata-tbody').innerHTML = rowsHtml;
}

function toggleKhataMeal(date, slot) {
  const meal = getOrInitMealEntry(date, currentLoggedInUser.id);
  const next = cycleMealValue(meal[slot]);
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
  meal.custom = Math.max(0, Math.min(20, (parseInt(meal.custom) || 0) + delta));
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
    <div class="col-span-1 text-center text-xs font-bold text-slate-400 bz-idx">${toBnNum(idx)}</div>
    <input type="text" placeholder="যেমন: চাল / মাছ" class="bz-name col-span-5 bg-slate-950 border border-slate-700 text-white rounded-lg px-2.5 py-2 text-xs focus:outline-none focus:border-emerald-500">
    <input type="text" placeholder="২ কেজি / ৮০৳" class="bz-rate col-span-3 bg-slate-950 border border-slate-700 text-slate-200 rounded-lg px-2 py-2 text-xs focus:outline-none focus:border-emerald-500">
    <div class="col-span-3 flex items-center gap-1">
      <input type="number" min="0" placeholder="৳" oninput="updateBazaarLiveTotal()" class="bz-amt w-full bg-slate-950 border border-slate-700 text-white rounded-lg px-2 py-2 text-xs text-right tabular-nums focus:outline-none focus:border-emerald-500">
      <button type="button" onclick="removeBazaarRow(this)" class="text-slate-500 hover:text-rose-400 text-xs px-1">✕</button>
    </div>
  `;
  container.appendChild(row);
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
  if (el) el.textContent = `৳ ${sum.toLocaleString()}`;
}

function renderMyExpenses(stats) {
  const container = document.getElementById('my-expenses-list');
  const myExp = stats.monthExpenses.filter(e => e.memberId === currentLoggedInUser.id);
  const mySum = myExp.reduce((a, c) => a + c.amount, 0);
  document.getElementById('my-expenses-total').textContent = `মোট ৳ ${mySum.toLocaleString()}`;

  if (myExp.length === 0) {
    container.innerHTML = `<p class="text-xs text-slate-400 py-4 text-center">এই মাসে আপনার কোনো বাজার খরচ নেই।</p>`;
    return;
  }
  container.innerHTML = myExp.map(e => `
    <div class="flex items-center justify-between p-3 bg-slate-950 rounded-xl border border-slate-800">
      <div><p class="font-semibold text-white text-xs sm:text-sm">${e.desc}</p><p class="text-[11px] text-slate-400">${e.date}</p></div>
      <div class="flex items-center gap-2"><span class="font-bold tabular-nums text-rose-400 text-sm">৳ ${e.amount}</span>
      <button onclick="deleteMyExpense('${e.id}')" class="text-slate-500 hover:text-rose-400 text-xs px-2 py-1">মুছুন</button></div>
    </div>`).join('');
}

function deleteMyExpense(id) {
  if (!confirm('এই বাজার খরচটি মুছতে চান?')) return;
  state.expenses = state.expenses.filter(e => e.id !== id);
  saveState(); renderAll();
  showToast('খরচ মুছে ফেলা হয়েছে');
}

// Manager Section
function renderAdminNotifications() {
  updatePhoneNotifButton();
  const unreadCount = state.notifications.filter(n => !n.read).length;
  const navDot = document.getElementById('nav-admin-badge');
  if (navDot) navDot.classList.toggle('hidden', unreadCount === 0);

  const badge = document.getElementById('adm-notif-badge');
  const ping = document.getElementById('adm-notif-ping');
  const list = document.getElementById('adm-notif-list');
  if (!list || !badge) return;

  badge.textContent = unreadCount;
  if (ping) ping.classList.toggle('hidden', unreadCount === 0);

  if (state.notifications.length === 0) {
    list.innerHTML = `<p class="text-slate-400 py-2 text-center">এখনো কোনো মিল বন্ধের নোটিফিকেশন নেই।</p>`;
    return;
  }

  list.innerHTML = state.notifications.slice(0, 15).map(n => `
    <div class="flex items-start justify-between gap-2 p-2.5 rounded-xl border ${n.read ? 'bg-slate-950/60 border-slate-800/70 text-slate-400' : 'bg-amber-950/30 border-amber-500/40 text-white'}">
      <div class="flex-1">
        <p class="font-medium">${n.message}</p>
        <p class="text-[10px] text-slate-400 mt-0.5">${n.time || ''}</p>
      </div>
      <div class="flex items-center gap-1.5 shrink-0">
        <a href="sms:01805209334?body=${encodeURIComponent(n.message)}" class="text-[10px] bg-slate-800 hover:bg-slate-700 text-emerald-300 px-2 py-1 rounded-lg border border-slate-700">SMS</a>
        ${!n.read ? '<span class="w-2 h-2 rounded-full bg-amber-400"></span>' : ''}
      </div>
    </div>
  `).join('');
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

  document.getElementById('adm-month-label').textContent = formatMonthBn(stats.ym);
  document.getElementById('adm-total-dep').textContent = `৳ ${stats.totalDeposit.toLocaleString()}`;
  document.getElementById('adm-total-exp').textContent = `৳ ${stats.totalExpense.toLocaleString()}`;
  document.getElementById('adm-total-meals').textContent = `${stats.totalMeals}`;
  document.getElementById('adm-meal-rate').textContent = `৳ ${stats.mealRate.toFixed(2)}`;
  document.getElementById('adm-member-count').textContent = `${state.members.length} জন`;

  const zone = getRateZone(stats.mealRate);
  document.getElementById('adm-rate-card').className = `${zone.cls} p-3 rounded-xl transition-all`;

  const depSelect = document.getElementById('adm-dep-member-select');
  if (depSelect) {
    const prev = depSelect.value;
    depSelect.innerHTML = state.members.map(m => `<option value="${m.id}">${m.name}${m.phone ? ' (' + m.phone + ')' : ''}</option>`).join('');
    if (prev && state.members.some(m => m.id === prev)) depSelect.value = prev;
  }

  // Serial Member Ledger with Red/Yellow/Green Traffic Lights + Meal Cost Calculation
  const tbody = document.getElementById('adm-summary-tbody');
  tbody.innerHTML = state.members.map((m, idx) => {
    const s = stats.memberStats[m.id] || { meals: 0, deposit: 0, cost: 0, balance: 0 };
    const sig = getDepositSignal(s.deposit);
    const due = Math.max(0, MONTHLY_FEE - s.deposit);
    const dueBadge = due === 0
      ? `<span class="text-emerald-400 font-semibold tabular-nums">পূর্ণ ✓</span>`
      : `<span class="${s.deposit < 2700 ? 'text-rose-400' : 'text-amber-300'} font-semibold tabular-nums">৳${due.toLocaleString()}</span>`;
    const balBadge = s.balance >= 0
      ? `<span class="text-emerald-400 font-semibold tabular-nums">+৳${Math.abs(s.balance).toFixed(0)}</span>`
      : `<span class="text-rose-400 font-semibold tabular-nums">-৳${Math.abs(s.balance).toFixed(0)}</span>`;

    return `<tr onclick="openAdminDepositModal('${m.id}')" class="hover:bg-slate-800/50 transition cursor-pointer">
      <td class="p-2.5 text-center font-bold text-slate-400">${toBnNum(idx + 1)}</td>
      <td class="p-2.5">
        <div class="flex items-center gap-2">
          <span class="relative flex h-2.5 w-2.5 shrink-0">
            <span class="status-dot-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${sig.ping}"></span>
            <span class="relative inline-flex rounded-full h-2.5 w-2.5 ${sig.dot}"></span>
          </span>
          <div>
            <div class="font-semibold text-white">${m.name}${m.isAdmin ? ' <span class="text-[9px] text-amber-300">(ম্যানেজার)</span>' : ''}</div>
            ${m.phone ? `<div class="text-[10px] text-slate-500">${m.phone}</div>` : ''}
          </div>
        </div>
      </td>
      <td class="p-2.5 text-right text-emerald-400 font-semibold tabular-nums">৳${s.deposit.toLocaleString()}</td>
      <td class="p-2.5 text-right">${dueBadge}</td>
      <td class="p-2.5 text-center text-teal-300 font-semibold tabular-nums">${s.meals}</td>
      <td class="p-2.5 text-right text-slate-300 tabular-nums">৳${s.cost.toFixed(0)}</td>
      <td class="p-2.5 text-right">${balBadge}</td>
    </tr>`;
  }).join('');

  renderMasterMealRows();
  renderAdminKhataMatrix(stats);
  renderAdminBibidh(stats);
  renderAdminAllExpenses(stats);
}

// Bibidh (Total / 7 + Red/Yellow/Green Traffic Light)
function renderAdminBibidh(stats) {
  const ym = stats.ym;
  const monthBibExp = state.bibidhExpenses.filter(b => (b.date || '').startsWith(ym));
  const monthBibDep = state.bibidhDeposits.filter(b => (b.date || '').startsWith(ym));

  const totalBib = monthBibExp.reduce((a, c) => a + c.amount, 0);
  const perPerson = Math.ceil(totalBib / 7);

  const totEl = document.getElementById('bibidh-total-exp');
  const perEl = document.getElementById('bibidh-per-person');
  if (totEl) totEl.textContent = `৳ ${totalBib.toLocaleString()}`;
  if (perEl) perEl.textContent = `৳ ${perPerson.toLocaleString()}`;

  const sel = document.getElementById('bibidh-dep-member-select');
  if (sel) {
    const prev = sel.value;
    sel.innerHTML = state.members.map(m => `<option value="${m.id}">${m.name}</option>`).join('');
    if (prev && state.members.some(m => m.id === prev)) sel.value = prev;
  }

  const expList = document.getElementById('adm-bibidh-exp-list');
  if (expList) {
    expList.innerHTML = monthBibExp.length === 0
      ? `<p class="text-slate-400 text-center py-2">এই মাসে কোনো বিবিধ খরচ নেই।</p>`
      : monthBibExp.map((b, i) => `
        <div class="flex items-center justify-between p-2.5 bg-slate-950 rounded-xl border border-slate-800">
          <div><span class="text-slate-500 mr-1">${toBnNum(i + 1)}.</span><strong class="text-white">${b.desc}</strong> <span class="text-[10px] text-slate-400">(${b.date})</span></div>
          <div class="flex items-center gap-2"><span class="font-bold tabular-nums text-rose-400">৳ ${b.amount}</span>
          <button onclick="admDeleteBibidhExp('${b.id}')" class="text-slate-500 hover:text-rose-400 px-1">✕</button></div>
        </div>`).join('');
  }

  const tbody = document.getElementById('adm-bibidh-tbody');
  if (tbody) {
    tbody.innerHTML = state.members.map((m, idx) => {
      const paid = monthBibDep.filter(d => d.memberId === m.id).reduce((a, c) => a + c.amount, 0);
      const due = Math.max(0, perPerson - paid);
      const ratio = perPerson > 0 ? paid / perPerson : 1;
      const dotCls = ratio >= 0.85 ? 'bg-emerald-400' : ratio >= 0.65 ? 'bg-amber-400' : 'bg-rose-500';
      const pingCls = ratio >= 0.85 ? 'bg-emerald-400' : ratio >= 0.65 ? 'bg-amber-400' : 'bg-rose-500';
      const dueTxt = due === 0
        ? `<span class="text-emerald-400 font-semibold">পরিশোধ ✓</span>`
        : `<span class="${ratio < 0.65 ? 'text-rose-400' : 'text-amber-300'} font-semibold tabular-nums">৳ ${due.toLocaleString()}</span>`;
      return `<tr>
        <td class="p-2.5 text-center font-bold text-slate-400">${toBnNum(idx + 1)}</td>
        <td class="p-2.5"><div class="flex items-center gap-2">
          <span class="relative flex h-2.5 w-2.5 shrink-0"><span class="status-dot-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${pingCls}"></span><span class="relative inline-flex rounded-full h-2.5 w-2.5 ${dotCls}"></span></span>
          <span class="font-semibold text-white">${m.name}</span>
        </div></td>
        <td class="p-2.5 text-right text-emerald-400 font-semibold tabular-nums">৳ ${paid.toLocaleString()}</td>
        <td class="p-2.5 text-right">${dueTxt}</td>
      </tr>`;
    }).join('');
  }
}

function admDeleteBibidhExp(id) {
  if (!confirm('এই বিবিধ খরচ মুছতে চান?')) return;
  state.bibidhExpenses = state.bibidhExpenses.filter(b => b.id !== id);
  saveState(); renderAll();
  showToast('বিবিধ খরচ মুছে ফেলা হয়েছে');
}

function renderMasterMealRows() {
  const container = document.getElementById('adm-meal-member-rows');
  const date = state.selectedDate;
  if (state.members.length === 0) {
    container.innerHTML = `<p class="text-xs text-slate-400 text-center py-2">কোনো সদস্য নেই</p>`;
    return;
  }
  container.innerHTML = state.members.map((m, idx) => {
    const meal = getEffectiveMeal(date, m);
    const total = meal.day + meal.night + meal.custom;
    const dCls = meal.day === 1 ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300' : meal.day === 0.5 ? 'bg-amber-500/15 border-amber-500/40 text-amber-300' : 'bg-slate-900 border-slate-800 text-slate-500';
    const nCls = meal.night === 1 ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300' : meal.night === 0.5 ? 'bg-amber-500/15 border-amber-500/40 text-amber-300' : 'bg-slate-900 border-slate-800 text-slate-500';
    return `<div class="flex flex-wrap items-center justify-between p-2.5 bg-slate-950 rounded-xl border border-slate-800 gap-2">
      <div><span class="text-[11px] text-slate-500 mr-1">${toBnNum(idx + 1)}.</span><span class="text-xs font-semibold text-white">${m.name}</span><span class="text-[10px] text-teal-400 ml-1.5">(${total})</span></div>
      <div class="flex items-center gap-1.5">
        <button onclick="admToggleDay('${date}','${m.id}')" class="px-2.5 py-1 text-xs rounded-lg font-medium border transition ${dCls}">দুপুর: ${meal.day}</button>
        <button onclick="admToggleNight('${date}','${m.id}')" class="px-2.5 py-1 text-xs rounded-lg font-medium border transition ${nCls}">রাত: ${meal.night}</button>
        <input type="number" min="0" max="20" value="${meal.custom}" onchange="admSetCustom('${date}','${m.id}',this.value)" class="w-11 bg-slate-900 border border-slate-700 text-center text-xs text-white rounded-lg py-1">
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

  let html = `<thead class="bg-slate-950 text-slate-400 border-b border-slate-800"><tr>
    <th class="sticky left-0 z-10 bg-slate-950 px-3 py-2 text-left border-r border-slate-800">সদস্য</th>`;
  dates.forEach(d => {
    const isToday = d === today;
    html += `<th onclick="admSelectMatrixDate('${d}')" class="px-1.5 py-2 cursor-pointer hover:text-white ${isToday ? 'text-emerald-400 font-bold bg-emerald-950/40' : ''}">${d.slice(8, 10)}</th>`;
  });
  html += `<th class="px-2.5 py-2 text-emerald-400 border-l border-slate-800">মোট</th></tr></thead><tbody class="divide-y divide-slate-800/70">`;

  state.members.forEach((m, idx) => {
    const mTotal = stats.memberStats[m.id]?.meals || 0;
    const startDate = m.joinedDate || today;
    html += `<tr><td class="sticky left-0 z-10 bg-slate-900 px-3 py-2 text-left font-medium text-white border-r border-slate-800 whitespace-nowrap">${toBnNum(idx + 1)}. ${m.name}</td>`;
    dates.forEach(d => {
      const isFuture = d > today;
      const isBefore = d < startDate && !state.meals[d]?.[m.id];
      if (isBefore) {
        html += `<td class="px-1.5 py-2 text-slate-700">—</td>`;
      } else {
        const meal = getEffectiveMeal(d, m);
        const c = meal.day + meal.night + meal.custom;
        const cls = isFuture ? 'text-slate-600' : c >= 2 ? 'text-emerald-400 font-semibold' : c > 0 ? 'text-amber-300 font-semibold' : 'text-rose-400';
        html += `<td onclick="admSelectMatrixDate('${d}')" class="px-1.5 py-2 cursor-pointer hover:bg-slate-800 ${cls}">${c}</td>`;
      }
    });
    html += `<td class="px-2.5 py-2 font-bold text-emerald-400 border-l border-slate-800 tabular-nums">${mTotal}</td></tr>`;
  });
  html += `</tbody>`;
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
  m.custom = Math.max(0, parseInt(v) || 0);
  saveState(); renderAll();
}

function renderAdminAllExpenses(stats) {
  const bzTotalEl = document.getElementById('adm-audit-bz-total');
  if (bzTotalEl) bzTotalEl.textContent = `মোট: ৳ ${stats.totalExpense.toLocaleString()}`;

  const buyerBox = document.getElementById('adm-buyer-summary');
  if (buyerBox) {
    const byMember = {};
    stats.monthExpenses.forEach(e => { byMember[e.memberId] = (byMember[e.memberId] || 0) + e.amount; });
    buyerBox.innerHTML = Object.entries(byMember).map(([mid, amt]) => {
      const mem = state.members.find(m => m.id === mid);
      return `<span class="bg-slate-950 border border-slate-800 px-2.5 py-1 rounded-lg text-slate-300">${mem ? mem.name : 'অজানা'}: <strong class="text-emerald-400 tabular-nums">৳${amt.toLocaleString()}</strong></span>`;
    }).join('');
  }

  const container = document.getElementById('adm-all-expenses-list');
  if (stats.monthExpenses.length === 0) {
    container.innerHTML = `<p class="text-slate-400 text-center py-3">এই মাসে কোনো বাজার খরচ নেই।</p>`;
    return;
  }
  container.innerHTML = stats.monthExpenses.map((e, idx) => {
    const mem = state.members.find(m => m.id === e.memberId);
    return `<div class="flex items-center justify-between p-2.5 bg-slate-950 rounded-xl border border-slate-800">
      <div><p class="font-semibold text-white text-xs">${toBnNum(idx + 1)}. ${e.desc}</p><p class="text-[10px] text-slate-400">${e.date} • ${mem ? mem.name : 'অজানা'}</p></div>
      <div class="flex items-center gap-2"><span class="font-bold tabular-nums text-rose-400 text-xs">৳ ${e.amount}</span>
      <button onclick="admDeleteExpense('${e.id}')" class="text-slate-500 hover:text-rose-400 text-xs px-2 py-1">মুছুন</button></div>
    </div>`;
  }).join('');
}

function admDeleteExpense(id) {
  if (!confirm('এই বাজার খরচ মুছতে চান?')) return;
  state.expenses = state.expenses.filter(e => e.id !== id);
  saveState(); renderAll();
  showToast('খরচ মুছে ফেলা হয়েছে');
}

function admExportBackup() {
  const str = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(state, null, 2));
  const a = document.createElement('a');
  a.setAttribute("href", str);
  a.setAttribute("download", `ideal_home_backup_${getTodayStr()}.json`);
  a.click();
  showToast('ব্যাকআপ ডাউনলোড হচ্ছে');
}

function admResetMonth() {
  if (confirm('সতর্কতা: এটি সকল মিল, বাজার খরচ, বিবিধ ও কিস্তি মুছে নতুন খাতা শুরু করবে। নিশ্চিত?')) {
    state.meals = {}; state.expenses = []; state.deposits = []; state.bibidhExpenses = []; state.bibidhDeposits = []; state.notifications = [];
    saveState(); renderAll();
    showToast('নতুন মাসের খাতা শুরু হয়েছে');
  }
}

function openAdminDepositModal(memberId) {
  const member = state.members.find(m => m.id === memberId);
  if (!member) return;
  document.getElementById('adm-dep-modal-title').textContent = `${member.name}-এর কিস্তি জমার ইতিহাস`;
  const list = document.getElementById('adm-dep-modal-list');
  const memberDeposits = state.deposits.filter(d => d.memberId === memberId && (d.date || '').startsWith(state.selectedMonth));
  if (memberDeposits.length === 0) {
    list.innerHTML = `<p class="text-slate-400 text-center py-4">এই মাসে কোনো কিস্তি জমা নেই।</p>`;
  } else {
    list.innerHTML = memberDeposits.map(d => `
      <div class="flex items-center justify-between p-2.5 bg-slate-950 rounded-xl border border-slate-800">
        <span class="text-slate-300 font-medium">${d.date}</span>
        <div class="flex items-center gap-2"><span class="font-bold tabular-nums text-emerald-400">+ ৳ ${d.amount}</span>
        <button onclick="admDeleteDeposit('${d.id}','${memberId}')" class="text-slate-500 hover:text-rose-400 px-1.5">✕</button></div>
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

document.addEventListener('DOMContentLoaded', initApp);
