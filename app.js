// ============================================================
// Ideal Home - Firebase Realtime Database & Monthly Khata App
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

function getTodayStr() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

let state = {
  members: [],
  meals: {},
  expenses: [],
  deposits: [],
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

const BN_DAYS = ['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহঃ', 'শুক্র', 'শনি'];
const BN_MONTHS = ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'];

function formatMonthBn(ym) {
  if (!ym || !ym.includes('-')) return ym;
  const [y, m] = ym.split('-');
  return `${BN_MONTHS[parseInt(m, 10) - 1] || m} ${y}`;
}

// Non-blocking Toast instead of repetitive browser alert() popups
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

// Initialize
async function initApp() {
  loadLocalState();
  syncMonthPickers();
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

function normalizePhone(phone) {
  return (phone || '').replace(/[\s\-()]/g, '').trim();
}

function getDeviceRegisteredMember() {
  const myDeviceId = getDeviceId();
  const savedRegId = localStorage.getItem('ih_registered_member_id');
  return state.members.find(m => (m.deviceId && m.deviceId === myDeviceId) || (savedRegId && m.id === savedRegId)) || null;
}

// Firebase Real-time Listener
function setupFirebaseListener() {
  dataRef.on('value', (snapshot) => {
    const data = snapshot.val();
    if (!data) {
      saveToFirebase();
      return;
    }

    firebaseConnected = true;
    document.getElementById('loading-screen').classList.add('hidden');

    state.members = Array.isArray(data.members) ? data.members.filter(m => m !== '__EMPTY__') : [];
    state.meals = (data.meals && typeof data.meals === 'object') ? data.meals : {};
    delete state.meals.init;
    state.expenses = Array.isArray(data.expenses) ? data.expenses.filter(e => e !== '__EMPTY__') : [];
    state.deposits = Array.isArray(data.deposits) ? data.deposits.filter(d => d !== '__EMPTY__') : [];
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

    saveLocalOnly();
    populateLoginSelect();
    if (currentLoggedInUser) renderAll();
    evaluateScreen();
  }, (error) => {
    console.error('Firebase error:', error);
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
  const savedUser = localStorage.getItem('ih_current_user');
  const savedAdminCode = localStorage.getItem('ih_admin_code');

  state.members = savedMembers ? JSON.parse(savedMembers) : [];
  state.meals = savedMeals ? JSON.parse(savedMeals) : {};
  state.expenses = savedExpenses ? JSON.parse(savedExpenses) : [];
  state.deposits = savedDeposits ? JSON.parse(savedDeposits) : [];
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
  localStorage.setItem('ih_admin_code', state.adminCode);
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
    if (devMember || state.members.length > 0) {
      switchAuthTab('login');
    } else {
      switchAuthTab('register');
    }
  }
}

function updateHeaderAndProfile() {
  if (!currentLoggedInUser) return;
  document.getElementById('topUserName').textContent = currentLoggedInUser.name;
  document.getElementById('topUserRole').textContent = currentLoggedInUser.isAdmin ? 'ম্যানেজার' : 'সদস্য';
  document.getElementById('topUserRole').className = currentLoggedInUser.isAdmin ? 'text-[10px] text-amber-400 font-semibold leading-tight' : 'text-[10px] text-emerald-400 leading-tight';
  document.getElementById('headerSubtitle').textContent = currentLoggedInUser.isAdmin ? 'ম্যানেজার মোড' : 'ব্যক্তিগত খাতা';

  const avatarEl = document.getElementById('topUserAvatar');
  if (currentLoggedInUser.photo) {
    avatarEl.innerHTML = `<img src="${currentLoggedInUser.photo}" class="w-full h-full object-cover">`;
  } else {
    avatarEl.textContent = currentLoggedInUser.name.charAt(0);
  }

  document.getElementById('my-profile-name').textContent = currentLoggedInUser.name;
  const phoneText = currentLoggedInUser.phone ? `${currentLoggedInUser.phone} • ` : '';
  document.getElementById('my-profile-meta').textContent = `${phoneText}বয়স: ${currentLoggedInUser.age || 22} • ${currentLoggedInUser.isAdmin ? 'মেস ম্যানেজার' : 'সদস্য'}`;
  const bigAvatar = document.getElementById('my-profile-big-avatar');
  if (currentLoggedInUser.photo) {
    bigAvatar.innerHTML = `<img src="${currentLoggedInUser.photo}" class="w-full h-full object-cover">`;
  } else {
    bigAvatar.textContent = currentLoggedInUser.name.charAt(0);
  }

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

// Auth Tabs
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
  select.innerHTML = state.members.map(m => `
    <option value="${m.id}">${m.name}${m.phone ? ' • ' + m.phone : ''} (${m.isAdmin ? 'ম্যানেজার' : 'সদস্য'})</option>
  `).join('');
  if (devMember) select.value = devMember.id;
}

// Photo Compression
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
      id: 'm_' + Date.now(),
      name,
      phone,
      age,
      pin,
      isAdmin,
      deviceId: getDeviceId(),
      joinedDate: getTodayStr(),
      photo: tempPhotoData || ''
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
      if (name || amt > 0) {
        if (!name || amt <= 0) return;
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

// Navigation
function switchTab(tabName) {
  ['dashboard', 'meals', 'expenses', 'admin', 'profile'].forEach(t => {
    document.getElementById(`view-${t}`)?.classList.toggle('hidden', t !== tabName);
    document.getElementById(`nav-${t}`)?.classList.toggle('active', t === tabName);
  });
  renderAll();
}

// Month Date Utilities
function getDaysInMonth(ym) {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}

function getMonthDates(ym) {
  const total = getDaysInMonth(ym);
  const arr = [];
  for (let d = 1; d <= total; d++) {
    arr.push(`${ym}-${String(d).padStart(2, '0')}`);
  }
  return arr;
}

function getEffectiveMeal(date, member) {
  const saved = state.meals[date]?.[member.id];
  if (saved) return { day: saved.day ? 1 : 0, night: saved.night ? 1 : 0, custom: parseInt(saved.custom) || 0, explicit: true };
  return { day: 1, night: 1, custom: 0, explicit: false };
}

function getOrInitMealEntry(date, memberId) {
  if (!state.meals[date]) state.meals[date] = {};
  if (!state.meals[date][memberId]) state.meals[date][memberId] = { day: 1, night: 1, custom: 0 };
  return state.meals[date][memberId];
}

// Monthly Financial & Attendance Stats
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
    if (d > today) return; // Only count up to today for accurate rate & balance
    state.members.forEach(m => {
      const startDate = m.joinedDate || today;
      const hasExplicit = Boolean(state.meals[d]?.[m.id]);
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

// Meal Rate Animation Zone Helper (35-45 Green | 45-55 Yellow | 55-60+ Red)
function getRateZone(rate) {
  if (!rate || rate <= 0) {
    return { cls: 'rate-anim-neutral', dot: 'bg-slate-500', ping: 'hidden', badgeCls: 'bg-slate-800 text-slate-300 border-slate-700', label: 'হিসাব শুরু হয়নি' };
  }
  if (rate <= 45) {
    return {
      cls: 'rate-anim-green',
      dot: 'bg-emerald-400',
      ping: 'status-dot-ping bg-emerald-400',
      badgeCls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
      label: rate >= 35 ? 'স্বাভাবিক রেট (৩৫–৪৫৳)' : 'সাশ্রয়ী রেট (<৩৫৳)'
    };
  }
  if (rate <= 55) {
    return {
      cls: 'rate-anim-yellow',
      dot: 'bg-amber-400',
      ping: 'status-dot-ping bg-amber-400',
      badgeCls: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
      label: 'মাঝারি রেট (৪৫–৫৫৳)'
    };
  }
  return {
    cls: 'rate-anim-red',
    dot: 'bg-rose-500',
    ping: 'status-dot-ping bg-rose-500',
    badgeCls: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
    label: rate <= 60 ? 'বেশি খরচ (৫৫–৬০৳)' : 'অতিরিক্ত খরচ (৬০৳+)'
  };
}

// Render All
function renderAll() {
  if (!currentLoggedInUser) return;
  const stats = calculateStats();
  renderPersonalDashboard(stats);
  renderMonthlyHajiraKhata();
  renderMyExpenses(stats);
  renderAdminSection(stats);
}

const MONTHLY_FEE = 4000;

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
      dueText: due === 0 ? '৳ ৪,০০০ পরিশোধিত ✓' : `আরও বাকি: ৳ ${due.toLocaleString()}`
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
      dueText: `আরও বাকি: ৳ ${due.toLocaleString()}`
    };
  }
  return {
    cls: 'rate-anim-red',
    dot: 'bg-rose-500',
    ping: 'status-dot-ping bg-rose-500',
    bar: 'bg-gradient-to-r from-rose-600 via-red-400 to-rose-600',
    badgeCls: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
    badgeText: 'লাল সিগন্যাল • টাকা অ্যাড করুন',
    dueText: `আরও অ্যাড করতে হবে: ৳ ${due.toLocaleString()}`
  };
}

function renderPersonalDashboard(stats) {
  const s = stats.memberStats[currentLoggedInUser.id] || { meals: 0, deposit: 0 };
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

  // Today's Quick Toggles
  const today = getTodayStr();
  document.getElementById('today-date-badge').textContent = `তারিখ: ${today}`;
  const todayMeal = getEffectiveMeal(today, currentLoggedInUser);

  applySwitchBtn('today-lunch-btn', 'today-lunch-sub', 'today-lunch-pill', todayMeal.day, 'চালু (১)', 'বন্ধ (০)');
  applySwitchBtn('today-dinner-btn', 'today-dinner-sub', 'today-dinner-pill', todayMeal.night, 'চালু (১)', 'বন্ধ (০)');
}

function applySwitchBtn(btnId, subId, pillId, isOn, onTxt, offTxt) {
  const btn = document.getElementById(btnId);
  const sub = document.getElementById(subId);
  const pill = document.getElementById(pillId);
  const knob = pill?.firstElementChild;
  if (!btn || !pill || !knob) return;

  if (isOn) {
    btn.className = 'flex items-center justify-between p-3.5 rounded-xl border bg-emerald-950/50 border-emerald-500/40 text-white transition';
    pill.className = 'w-10 h-6 rounded-full flex items-center px-1 bg-emerald-500 transition';
    knob.className = 'w-4 h-4 rounded-full bg-white shadow translate-x-4 transition-transform';
    sub.textContent = onTxt;
    sub.className = 'text-[11px] text-emerald-300';
  } else {
    btn.className = 'flex items-center justify-between p-3.5 rounded-xl border bg-slate-950 border-slate-800 text-slate-400 transition';
    pill.className = 'w-10 h-6 rounded-full flex items-center px-1 bg-slate-700 transition';
    knob.className = 'w-4 h-4 rounded-full bg-slate-300 shadow translate-x-0 transition-transform';
    sub.textContent = offTxt;
    sub.className = 'text-[11px] text-rose-400';
  }
}

function toggleTodayLunch() {
  const today = getTodayStr();
  const meal = getOrInitMealEntry(today, currentLoggedInUser.id);
  meal.day = meal.day ? 0 : 1;
  saveState(); renderAll();
  showToast(meal.day ? 'আজ দুপুরের মিল চালু করা হয়েছে' : 'আজ দুপুরের মিল বন্ধ করা হয়েছে');
}

function toggleTodayDinner() {
  const today = getTodayStr();
  const meal = getOrInitMealEntry(today, currentLoggedInUser.id);
  meal.night = meal.night ? 0 : 1;
  saveState(); renderAll();
  showToast(meal.night ? 'আজ রাতের মিল চালু করা হয়েছে' : 'আজ রাতের মিল বন্ধ করা হয়েছে');
}

// Monthly Attendance Register (হাজিরা খাতা)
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
      return `<tr class="opacity-45 bg-slate-950/30">
        <td class="py-2 px-3 font-medium text-slate-500">${dayNum} <span class="text-[10px]">(${dayName})</span></td>
        <td colspan="4" class="py-2 px-3 text-center text-[11px] text-slate-600">জয়েন করার আগে</td>
      </tr>`;
    }

    const meal = getEffectiveMeal(d, currentLoggedInUser);
    const dayTotal = meal.day + meal.night + meal.custom;

    if (!isFuture) {
      sumDay += meal.day;
      sumNight += meal.night;
      sumTotal += dayTotal;
      if (!meal.day) sumOff++;
      if (!meal.night) sumOff++;
    }

    const lunchBtn = `<button onclick="toggleKhataMeal('${d}','day')" class="px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${
      meal.day
        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
        : 'bg-rose-500/10 border-rose-500/30 text-rose-400'
    }">${meal.day ? '✓ খেয়েছি' : '✗ বন্ধ'}</button>`;

    const dinnerBtn = `<button onclick="toggleKhataMeal('${d}','night')" class="px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${
      meal.night
        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
        : 'bg-rose-500/10 border-rose-500/30 text-rose-400'
    }">${meal.night ? '✓ খেয়েছি' : '✗ বন্ধ'}</button>`;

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
      <td class="py-2 px-2 text-center">${lunchBtn}</td>
      <td class="py-2 px-2 text-center">${dinnerBtn}</td>
      <td class="py-2 px-2 text-center">${guestCtrl}</td>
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
  meal[slot] = meal[slot] ? 0 : 1;
  saveState(); renderAll();
}

function stepKhataCustom(date, delta) {
  const meal = getOrInitMealEntry(date, currentLoggedInUser.id);
  meal.custom = Math.max(0, Math.min(20, (parseInt(meal.custom) || 0) + delta));
  saveState(); renderAll();
}

// Serial Bazaar Rows (1, 2, 3, 4...)
const BN_NUMS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
function toBnNum(n) {
  return String(n).split('').map(c => BN_NUMS[c] || c).join('');
}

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
  document.querySelectorAll('#bazaar-serial-rows .bz-amt').forEach(inp => {
    sum += parseFloat(inp.value) || 0;
  });
  const el = document.getElementById('bazaar-live-total');
  if (el) el.textContent = `৳ ${sum.toLocaleString()}`;
}

// My Expenses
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

// Admin Section
function renderAdminSection(stats) {
  const gate = document.getElementById('unified-admin-gate');
  const content = document.getElementById('unified-admin-content');
  if (!isAdminUnlockedInSession) { gate?.classList.remove('hidden'); content?.classList.add('hidden'); return; }

  gate?.classList.add('hidden');
  content?.classList.remove('hidden');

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

  const tbody = document.getElementById('adm-summary-tbody');
  tbody.innerHTML = state.members.map(m => {
    const s = stats.memberStats[m.id] || { meals: 0, deposit: 0, cost: 0, balance: 0 };
    const bal = s.balance >= 0
      ? `<span class="text-emerald-400 font-semibold tabular-nums">+৳${Math.abs(s.balance).toFixed(0)}</span>`
      : `<span class="text-rose-400 font-semibold tabular-nums">-৳${Math.abs(s.balance).toFixed(0)}</span>`;
    return `<tr onclick="openAdminDepositModal('${m.id}')" class="hover:bg-slate-800/50 transition cursor-pointer">
      <td class="p-2.5">
        <div class="font-medium text-white">${m.name}${m.isAdmin ? ' <span class="text-[9px] text-amber-300">(ম্যানেজার)</span>' : ''}</div>
        ${m.phone ? `<div class="text-[10px] text-slate-500">${m.phone}</div>` : ''}
      </td>
      <td class="p-2.5 text-center text-teal-300 font-semibold tabular-nums">${s.meals}</td>
      <td class="p-2.5 text-right text-emerald-400 tabular-nums">৳${s.deposit}</td>
      <td class="p-2.5 text-right text-slate-300 tabular-nums">৳${s.cost.toFixed(0)}</td>
      <td class="p-2.5 text-right">${bal}</td></tr>`;
  }).join('');

  renderMasterMealRows();
  renderAdminKhataMatrix(stats);
  renderAdminAllExpenses(stats);
}

function renderMasterMealRows() {
  const container = document.getElementById('adm-meal-member-rows');
  const date = state.selectedDate;
  if (state.members.length === 0) {
    container.innerHTML = `<p class="text-xs text-slate-400 text-center py-2">কোনো সদস্য নেই</p>`;
    return;
  }
  container.innerHTML = state.members.map(m => {
    const meal = getEffectiveMeal(date, m);
    const total = meal.day + meal.night + meal.custom;
    return `<div class="flex flex-wrap items-center justify-between p-2.5 bg-slate-950 rounded-xl border border-slate-800 gap-2">
      <div><span class="text-xs font-semibold text-white">${m.name}</span><span class="text-[10px] text-teal-400 ml-1.5">(${total} মিল)</span></div>
      <div class="flex items-center gap-1.5">
        <button onclick="admToggleDay('${date}','${m.id}')" class="px-2.5 py-1 text-xs rounded-lg font-medium border transition ${meal.day ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300' : 'bg-slate-900 border-slate-800 text-slate-500'}">দুপুর: ${meal.day}</button>
        <button onclick="admToggleNight('${date}','${m.id}')" class="px-2.5 py-1 text-xs rounded-lg font-medium border transition ${meal.night ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300' : 'bg-slate-900 border-slate-800 text-slate-500'}">রাত: ${meal.night}</button>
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

  state.members.forEach(m => {
    const mTotal = stats.memberStats[m.id]?.meals || 0;
    const startDate = m.joinedDate || today;
    html += `<tr><td class="sticky left-0 z-10 bg-slate-900 px-3 py-2 text-left font-medium text-white border-r border-slate-800 whitespace-nowrap">${m.name}</td>`;
    dates.forEach(d => {
      const isFuture = d > today;
      const isBefore = d < startDate && !state.meals[d]?.[m.id];
      if (isBefore) {
        html += `<td class="px-1.5 py-2 text-slate-700">—</td>`;
      } else {
        const meal = getEffectiveMeal(d, m);
        const c = meal.day + meal.night + meal.custom;
        const cls = isFuture
          ? 'text-slate-600'
          : c >= 2 ? 'text-emerald-400 font-semibold' : c === 1 ? 'text-amber-300 font-semibold' : 'text-rose-400';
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
  m.day = m.day ? 0 : 1;
  saveState(); renderAll();
}
function admToggleNight(d, id) {
  const m = getOrInitMealEntry(d, id);
  m.night = m.night ? 0 : 1;
  saveState(); renderAll();
}
function admSetCustom(d, id, v) {
  const m = getOrInitMealEntry(d, id);
  m.custom = Math.max(0, parseInt(v) || 0);
  saveState(); renderAll();
}

function renderAdminAllExpenses(stats) {
  const container = document.getElementById('adm-all-expenses-list');
  if (stats.monthExpenses.length === 0) {
    container.innerHTML = `<p class="text-slate-400 text-center py-3">এই মাসে কোনো বাজার খরচ নেই।</p>`;
    return;
  }
  container.innerHTML = stats.monthExpenses.map(e => {
    const mem = state.members.find(m => m.id === e.memberId);
    return `<div class="flex items-center justify-between p-2.5 bg-slate-950 rounded-xl border border-slate-800">
      <div><p class="font-semibold text-white text-xs">${e.desc}</p><p class="text-[10px] text-slate-400">${e.date} • ${mem ? mem.name : 'অজানা'}</p></div>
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
  if (confirm('সতর্কতা: এটি সকল মিল, বাজার খরচ ও কিস্তি মুছে নতুন খাতা শুরু করবে। নিশ্চিত?')) {
    state.meals = {}; state.expenses = []; state.deposits = [];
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
