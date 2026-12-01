// ============================================================
// Ideal Home - Firebase Realtime Database Version
// ============================================================

// --- REAL FIREBASE CONFIG (Connected to your Google Account) ---
const FIREBASE_CONFIG = {
  apiKey: "AIzaSyDULPuKrGYLa7YeR_OcZvefLZ0uFPoUeSQ",
  authDomain: "ideal-home-c884e.firebaseapp.com",
  databaseURL: "https://ideal-home-c884e-default-rtdb.firebaseio.com",
  projectId: "ideal-home-c884e",
  storageBucket: "ideal-home-c884e.firebasestorage.app",
  messagingSenderId: "1028678303516",
  appId: "1:1028678303516:web:7e39a9579e8ff9320044d9"
};

// Initialize Firebase
firebase.initializeApp(FIREBASE_CONFIG);
const db = firebase.database();
const dataRef = db.ref('messData');

let state = {
  members: [],
  meals: {},
  expenses: [],
  deposits: [],
  adminCode: '1751',
  selectedDate: new Date().toISOString().split('T')[0]
};

let currentLoggedInUser = null;
let isAdminUnlockedInSession = false;
let tempPhotoData = '';
let tempEditPhotoData = '';
let deferredPrompt = null;
let firebaseConnected = false;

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
    alert('Ideal Home অ্যাপটি ফোনে ইনস্টল করতে:\n\n📱 অ্যান্ড্রয়েড (Chrome): উপরে ডানদিকের ৩টি ডটে (⋮) চাপ দিয়ে "Install app" বা "Add to Home screen" চাপুন।\n\n🍏 আইফোন (Safari): নিচে Share আইকনে ট্যাপ করে "Add to Home Screen" দিন।');
  }
}

// Initialize
async function initApp() {
  loadLocalState();
  setupEventListeners();
  setupFirebaseListener();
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

// Firebase Real-time Listener (auto-sync!)
function setupFirebaseListener() {
  dataRef.on('value', (snapshot) => {
    const data = snapshot.val();
    if (!data) {
      saveToFirebase();
      return;
    }

    firebaseConnected = true;
    document.getElementById('loading-screen').classList.add('hidden');

    // Filter out internal empty markers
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
      // Auto-login if this phone already registered/logged in previously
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

// Save to Firebase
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

// Local Storage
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
  document.getElementById('topUserRole').textContent = currentLoggedInUser.isAdmin ? '★ অ্যাডমিন' : 'মেম্বার';
  document.getElementById('topUserRole').className = currentLoggedInUser.isAdmin ? 'text-[9px] text-amber-400 font-bold' : 'text-[9px] text-emerald-400 font-semibold';
  document.getElementById('headerSubtitle').textContent = currentLoggedInUser.isAdmin ? 'ম্যানেজার মোড' : 'ব্যক্তিগত খাতা';

  const avatarEl = document.getElementById('topUserAvatar');
  if (currentLoggedInUser.photo) {
    avatarEl.innerHTML = `<img src="${currentLoggedInUser.photo}" class="w-full h-full object-cover">`;
  } else {
    avatarEl.textContent = currentLoggedInUser.name.charAt(0);
  }

  document.getElementById('my-profile-name').textContent = currentLoggedInUser.name;
  const phoneText = currentLoggedInUser.phone ? `📞 ${currentLoggedInUser.phone} • ` : '';
  document.getElementById('my-profile-meta').textContent = `${phoneText}বয়স: ${currentLoggedInUser.age || 22} বছর • ${currentLoggedInUser.isAdmin ? 'মেস অ্যাডমিন' : 'সাধারণ সদস্য'}`;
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
    regBtn.className = 'flex-1 py-2 rounded-xl bg-emerald-600 text-white transition';
    logBtn.className = 'flex-1 py-2 rounded-xl text-slate-400 hover:text-white transition';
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
    logBtn.className = 'flex-1 py-2 rounded-xl bg-emerald-600 text-white transition';
    regBtn.className = 'flex-1 py-2 rounded-xl text-slate-400 hover:text-white transition';
    logForm.classList.remove('hidden');
    regForm.classList.add('hidden');
    lockedBox?.classList.add('hidden');
    populateLoginSelect();
  }
}

function toggleAdminKeyInput() {
  const chk = document.getElementById('screen-reg-admin-chk');
  const box = document.getElementById('admin-key-container');
  box.classList.toggle('hidden', !chk.checked);
}

function populateLoginSelect() {
  const select = document.getElementById('screen-login-member-select');
  if (!select) return;
  const devMember = getDeviceRegisteredMember();
  select.innerHTML = state.members.map(m => `
    <option value="${m.id}">${m.name}${m.phone ? ' • ' + m.phone : ''} (${m.isAdmin ? 'অ্যাডমিন' : 'সদস্য'})</option>
  `).join('');
  if (devMember) select.value = devMember.id;
}

// Photo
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
  // Register
  document.getElementById('screen-reg-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const existingDeviceMember = getDeviceRegisteredMember();
    if (existingDeviceMember) {
      alert(`🔒 এই ফোন থেকে ইতিমধ্যেই "${existingDeviceMember.name}" নামে রেজিস্ট্রেশন করা আছে। একটি ফোন থেকে একবারই রেজিস্ট্রেশন করা যাবে!`);
      switchAuthTab('login');
      return;
    }

    const name = document.getElementById('screen-reg-name').value.trim();
    const phone = normalizePhone(document.getElementById('screen-reg-phone').value);
    const age = parseInt(document.getElementById('screen-reg-age').value) || 22;
    const pin = document.getElementById('screen-reg-pin').value.trim();
    const wantsAdmin = document.getElementById('screen-reg-admin-chk').checked;
    const adminKey = document.getElementById('screen-reg-admin-key')?.value.trim();

    if (!name || pin.length < 4) return alert('সঠিক নাম ও ৪ সংখ্যার গোপন পিন দিন।');
    if (!/^\+?\d{10,15}$/.test(phone)) return alert('সঠিক মোবাইল / ফোন নম্বর দিন (যেমন: 017XXXXXXXX)।');
    if (state.members.some(m => normalizePhone(m.phone) === phone)) {
      return alert('⚠️ এই ফোন নম্বর দিয়ে ইতিমধ্যেই একটি অ্যাকাউন্ট খোলা আছে! অনুগ্রহ করে লগইন করুন।');
    }

    let isAdmin = false;
    if (wantsAdmin) {
      if (adminKey !== (state.adminCode || '1751')) return alert('ভুল অ্যাডমিন কোড!');
      isAdmin = true;
      isAdminUnlockedInSession = true;
    }

    const deviceId = getDeviceId();
    const newMember = { id: 'm_' + Date.now(), name, phone, age, pin, isAdmin, deviceId, photo: tempPhotoData || '' };
    state.members.push(newMember);
    currentLoggedInUser = newMember;
    localStorage.setItem('ih_current_user', JSON.stringify(currentLoggedInUser));
    localStorage.setItem('ih_registered_member_id', newMember.id);
    localStorage.removeItem('ih_manual_logout');

    saveState();
    document.getElementById('screen-reg-form').reset();
    tempPhotoData = '';
    document.getElementById('screen-photo-preview').innerHTML = '📷';
    evaluateScreen();
    alert(`🎉 স্বাগতম ${name}! আপনার Ideal Home প্রোফাইল তৈরি হয়েছে। পরের বার থেকে অটোমেটিক লগইন থাকবে।`);
  });

  // Login
  document.getElementById('screen-login-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const memberId = document.getElementById('screen-login-member-select').value;
    const pin = document.getElementById('screen-login-pin').value.trim();
    const member = state.members.find(m => m.id === memberId);

    if (!member) return;
    if (member.pin && member.pin !== pin) return alert('ভুল পিন কোড!');

    currentLoggedInUser = member;
    if (member.isAdmin) isAdminUnlockedInSession = true;
    localStorage.setItem('ih_current_user', JSON.stringify(currentLoggedInUser));
    localStorage.removeItem('ih_manual_logout');
    document.getElementById('screen-login-form').reset();
    evaluateScreen();
    alert(`✅ স্বাগতম ${member.name}!`);
  });

  // Date pickers
  const datePicker = document.getElementById('meal-date-picker');
  datePicker.value = state.selectedDate;
  datePicker.addEventListener('change', (e) => { state.selectedDate = e.target.value; renderSelectedDateMeal(); });

  // Expense form
  const expForm = document.getElementById('expense-form');
  const expDate = document.getElementById('exp-date');
  expDate.value = state.selectedDate;
  expForm.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!currentLoggedInUser) return;
    const date = expDate.value;
    const desc = document.getElementById('exp-desc').value.trim();
    const amount = parseFloat(document.getElementById('exp-amount').value) || 0;
    if (amount <= 0) return alert('টাকার সঠিক পরিমাণ দিন');

    state.expenses.unshift({ id: Date.now().toString(), date, memberId: currentLoggedInUser.id, desc, amount });
    saveState();
    expForm.reset();
    expDate.value = state.selectedDate;
    renderAll();
    alert('✅ বাজার খরচ সংরক্ষিত!');
  });

  // Admin PIN gate
  document.getElementById('unified-admin-gate-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const entered = document.getElementById('unified-admin-pin').value.trim();
    if (entered === (state.adminCode || '1751')) {
      isAdminUnlockedInSession = true;
      document.getElementById('unified-admin-pin').value = '';
      renderAdminSection(calculateStats());
      alert('👑 অ্যাডমিন মোড আনলক!');
    } else {
      alert('ভুল পাসকোড!');
    }
  });

  // Admin meal date
  const admMealDatePicker = document.getElementById('adm-meal-date-picker');
  admMealDatePicker.value = state.selectedDate;
  admMealDatePicker.addEventListener('change', (e) => { state.selectedDate = e.target.value; renderMasterMealRows(); });

  // Admin deposit
  const admDepForm = document.getElementById('adm-dep-form');
  const admDepDate = document.getElementById('adm-dep-date');
  admDepDate.value = state.selectedDate;
  admDepForm.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!isAdminUnlockedInSession) return alert('অ্যাডমিন অ্যাক্সেস প্রয়োজন।');
    const date = admDepDate.value;
    const memberId = document.getElementById('adm-dep-member-select').value;
    const amount = parseFloat(document.getElementById('adm-dep-amount').value) || 0;
    if (amount <= 0) return alert('সঠিক টাকার পরিমাণ দিন');

    state.deposits.unshift({ id: Date.now().toString(), date, memberId, amount });
    saveState();
    admDepForm.reset();
    admDepDate.value = state.selectedDate;
    renderAll();
    alert('✅ কিস্তি রেকর্ড হয়েছে!');
  });

  // Admin change code
  document.getElementById('adm-change-code-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const newCode = document.getElementById('adm-new-passcode').value.trim();
    if (!newCode || newCode.length < 4) return alert('কমপক্ষে ৪ সংখ্যার পাসকোড দিন।');
    state.adminCode = newCode;
    saveState();
    document.getElementById('adm-change-code-form').reset();
    alert(`🎉 পাসকোড পরিবর্তন হয়েছে!`);
  });

  // Edit profile
  document.getElementById('edit-profile-form').addEventListener('submit', (e) => {
    e.preventDefault();
    if (!currentLoggedInUser) return;
    const newName = document.getElementById('edit-prof-name').value.trim();
    const newPhone = normalizePhone(document.getElementById('edit-prof-phone')?.value);
    const newAge = parseInt(document.getElementById('edit-prof-age').value) || 22;
    const newPin = document.getElementById('edit-prof-pin').value.trim();

    if (newPhone && !/^\+?\d{10,15}$/.test(newPhone)) {
      return alert('সঠিক মোবাইল / ফোন নম্বর দিন।');
    }
    if (newPhone && state.members.some(m => m.id !== currentLoggedInUser.id && normalizePhone(m.phone) === newPhone)) {
      return alert('এই ফোন নম্বরটি অন্য একজন সদস্য ব্যবহার করছেন!');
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
      alert('✅ প্রোফাইল আপডেট হয়েছে!');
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

// Calculations
function calculateStats() {
  const totalExpense = state.expenses.reduce((a, c) => a + c.amount, 0);
  const totalDeposit = state.deposits.reduce((a, c) => a + c.amount, 0);
  const memberStats = {};
  state.members.forEach(m => { memberStats[m.id] = { name: m.name, age: m.age || 22, isAdmin: m.isAdmin, photo: m.photo || '', meals: 0, deposit: 0, cost: 0, balance: 0 }; });

  let totalMeals = 0;
  Object.entries(state.meals).forEach(([date, dayObj]) => {
    state.members.forEach(m => {
      const meal = dayObj[m.id] || { day: 1, night: 1, custom: 0 };
      const count = (meal.day ? 1 : 0) + (meal.night ? 1 : 0) + (parseInt(meal.custom) || 0);
      if (memberStats[m.id]) { memberStats[m.id].meals += count; totalMeals += count; }
    });
  });

  state.deposits.forEach(d => { if (memberStats[d.memberId]) memberStats[d.memberId].deposit += d.amount; });

  const mealRate = totalMeals > 0 ? (totalExpense / totalMeals) : 0;
  state.members.forEach(m => { const s = memberStats[m.id]; s.cost = s.meals * mealRate; s.balance = s.deposit - s.cost; });

  return { totalExpense, totalDeposit, totalMeals, mealRate, memberStats };
}

// Render
function renderAll() {
  if (!currentLoggedInUser) return;
  const stats = calculateStats();
  renderPersonalDashboard(stats);
  renderSelectedDateMeal();
  renderPersonalRecentMeals();
  renderMyExpenses();
  renderAdminSection(stats);
}

function renderPersonalDashboard(stats) {
  const s = stats.memberStats[currentLoggedInUser.id] || { meals: 0, deposit: 0, cost: 0, balance: 0 };
  document.getElementById('personalWelcomeTitle').textContent = `স্বাগতম, ${currentLoggedInUser.name}!`;
  document.getElementById('my-stat-deposit').textContent = `৳ ${s.deposit.toLocaleString()}`;
  document.getElementById('my-stat-meals').textContent = `${s.meals} টি`;
  document.getElementById('my-stat-cost').textContent = `৳ ${s.cost.toFixed(1)}`;

  const balEl = document.getElementById('my-stat-balance');
  const statusBadge = document.getElementById('my-balance-status-badge');
  if (s.balance >= 0) {
    balEl.textContent = `+ ৳ ${Math.abs(s.balance).toFixed(1)}`;
    balEl.className = 'text-xl sm:text-2xl font-bold text-emerald-400 mt-1';
    statusBadge.textContent = `মেস থেকে পাবেন ৳ ${Math.abs(s.balance).toFixed(1)}`;
    statusBadge.className = 'font-bold text-sm text-emerald-400';
  } else {
    balEl.textContent = `- ৳ ${Math.abs(s.balance).toFixed(1)}`;
    balEl.className = 'text-xl sm:text-2xl font-bold text-rose-400 mt-1';
    statusBadge.textContent = `মেসকে পরিশোধ করতে হবে ৳ ${Math.abs(s.balance).toFixed(1)}`;
    statusBadge.className = 'font-bold text-sm text-rose-400';
  }
  document.getElementById('general-meal-rate').textContent = `৳ ${stats.mealRate.toFixed(2)} / মিল`;

  const today = new Date().toISOString().split('T')[0];
  document.getElementById('today-date-badge').textContent = today;
  const todayMeal = getMemberMeal(today, currentLoggedInUser.id);
  const lunchBtn = document.getElementById('today-lunch-btn');
  const dinnerBtn = document.getElementById('today-dinner-btn');
  lunchBtn.className = todayMeal.day ? 'block mx-auto px-4 py-2 rounded-xl text-xs font-bold transition bg-emerald-600 hover:bg-emerald-500 text-white shadow' : 'block mx-auto px-4 py-2 rounded-xl text-xs font-bold transition bg-slate-800 text-slate-400 hover:bg-slate-700';
  lunchBtn.textContent = todayMeal.day ? '☀️ দুপুর: চালু (১)' : '☀️ দুপুর: বন্ধ (০)';
  dinnerBtn.className = todayMeal.night ? 'block mx-auto px-4 py-2 rounded-xl text-xs font-bold transition bg-indigo-600 hover:bg-indigo-500 text-white shadow' : 'block mx-auto px-4 py-2 rounded-xl text-xs font-bold transition bg-slate-800 text-slate-400 hover:bg-slate-700';
  dinnerBtn.textContent = todayMeal.night ? '🌙 রাত: চালু (১)' : '🌙 রাত: বন্ধ (০)';
}

function getMemberMeal(date, memberId) {
  if (!state.meals[date]) state.meals[date] = {};
  if (!state.meals[date][memberId]) state.meals[date][memberId] = { day: 1, night: 1, custom: 0 };
  return state.meals[date][memberId];
}

function toggleTodayLunch() {
  const today = new Date().toISOString().split('T')[0];
  const meal = getMemberMeal(today, currentLoggedInUser.id);
  meal.day = meal.day ? 0 : 1;
  saveState(); renderAll();
}

function toggleTodayDinner() {
  const today = new Date().toISOString().split('T')[0];
  const meal = getMemberMeal(today, currentLoggedInUser.id);
  meal.night = meal.night ? 0 : 1;
  saveState(); renderAll();
}

function renderSelectedDateMeal() {
  const date = state.selectedDate;
  document.getElementById('selected-date-display').textContent = date;
  const meal = getMemberMeal(date, currentLoggedInUser.id);
  const total = (meal.day ? 1 : 0) + (meal.night ? 1 : 0) + (parseInt(meal.custom) || 0);
  document.getElementById('selected-date-total-badge').textContent = `${total} টি মিল`;

  const lunchBtn = document.getElementById('sel-lunch-btn');
  const dinnerBtn = document.getElementById('sel-dinner-btn');
  lunchBtn.className = meal.day ? 'px-4 py-2 rounded-xl text-xs font-bold transition bg-emerald-600 text-white shadow' : 'px-4 py-2 rounded-xl text-xs font-bold transition bg-slate-800 text-slate-400 hover:bg-slate-700';
  lunchBtn.textContent = meal.day ? '☀️ দুপুর: চালু (১)' : '☀️ দুপুর: বন্ধ (০)';
  dinnerBtn.className = meal.night ? 'px-4 py-2 rounded-xl text-xs font-bold transition bg-indigo-600 text-white shadow' : 'px-4 py-2 rounded-xl text-xs font-bold transition bg-slate-800 text-slate-400 hover:bg-slate-700';
  dinnerBtn.textContent = meal.night ? '🌙 রাত: চালু (১)' : '🌙 রাত: বন্ধ (০)';
  document.getElementById('sel-custom-input').value = meal.custom || 0;
}

function toggleSelectedDateLunch() {
  const meal = getMemberMeal(state.selectedDate, currentLoggedInUser.id);
  meal.day = meal.day ? 0 : 1;
  saveState(); renderAll();
}

function toggleSelectedDateDinner() {
  const meal = getMemberMeal(state.selectedDate, currentLoggedInUser.id);
  meal.night = meal.night ? 0 : 1;
  saveState(); renderAll();
}

function updateSelectedDateCustom(val) {
  const meal = getMemberMeal(state.selectedDate, currentLoggedInUser.id);
  meal.custom = Math.max(0, parseInt(val) || 0);
  saveState(); renderAll();
}

function renderPersonalRecentMeals() {
  const container = document.getElementById('personal-recent-meals');
  const dates = [];
  const curr = new Date();
  for (let i = 0; i < 7; i++) { const d = new Date(curr); d.setDate(d.getDate() - i); dates.push(d.toISOString().split('T')[0]); }

  container.innerHTML = dates.map(d => {
    const meal = getMemberMeal(d, currentLoggedInUser.id);
    const count = (meal.day ? 1 : 0) + (meal.night ? 1 : 0) + (parseInt(meal.custom) || 0);
    return `<div class="flex items-center justify-between p-2.5 bg-slate-950 rounded-xl border border-slate-800/80">
      <span class="text-slate-300 font-medium">${d}</span>
      <div class="flex items-center space-x-2 text-[11px]">
        <span class="${meal.day ? 'text-amber-400' : 'text-slate-600'}">দুপুর: ${meal.day ? '১' : '০'}</span><span>•</span>
        <span class="${meal.night ? 'text-indigo-400' : 'text-slate-600'}">রাত: ${meal.night ? '১' : '০'}</span><span>•</span>
        <span class="font-bold text-emerald-400 bg-slate-900 px-2 py-0.5 rounded">মোট: ${count} টি</span>
      </div></div>`;
  }).join('');
}

function renderMyExpenses() {
  const container = document.getElementById('my-expenses-list');
  const myExp = state.expenses.filter(e => e.memberId === currentLoggedInUser.id);
  if (myExp.length === 0) { container.innerHTML = `<p class="text-xs text-slate-400 py-3 text-center">আপনি এখনো কোনো বাজার খরচ যোগ করেননি।</p>`; return; }
  container.innerHTML = myExp.map(e => `
    <div class="flex items-center justify-between p-3 bg-slate-950 rounded-xl border border-slate-800">
      <div><p class="font-bold text-white text-xs sm:text-sm">${e.desc}</p><p class="text-[11px] text-slate-400">${e.date}</p></div>
      <div class="flex items-center space-x-2"><span class="font-bold text-rose-400 text-sm">৳ ${e.amount}</span>
      <button onclick="deleteMyExpense('${e.id}')" class="text-slate-500 hover:text-rose-400 text-xs px-2 py-1">✕</button></div>
    </div>`).join('');
}

function deleteMyExpense(id) {
  if (!confirm('এই খরচ মুছতে চান?')) return;
  state.expenses = state.expenses.filter(e => e.id !== id);
  saveState(); renderAll();
}

// Admin
function renderAdminSection(stats) {
  const gate = document.getElementById('unified-admin-gate');
  const content = document.getElementById('unified-admin-content');
  if (!isAdminUnlockedInSession) { gate?.classList.remove('hidden'); content?.classList.add('hidden'); return; }

  gate?.classList.add('hidden');
  content?.classList.remove('hidden');

  document.getElementById('adm-total-dep').textContent = `৳ ${stats.totalDeposit.toLocaleString()}`;
  document.getElementById('adm-total-exp').textContent = `৳ ${stats.totalExpense.toLocaleString()}`;
  document.getElementById('adm-total-meals').textContent = `${stats.totalMeals} টি`;
  document.getElementById('adm-meal-rate').textContent = `৳ ${stats.mealRate.toFixed(2)}`;
  document.getElementById('adm-member-count').textContent = `${state.members.length} জন সদস্য`;

  const depSelect = document.getElementById('adm-dep-member-select');
  if (depSelect) depSelect.innerHTML = state.members.map(m => `<option value="${m.id}">${m.name} (${m.isAdmin ? 'অ্যাডমিন' : 'সদস্য'})</option>`).join('');

  const tbody = document.getElementById('adm-summary-tbody');
  tbody.innerHTML = state.members.map(m => {
    const s = stats.memberStats[m.id] || { meals: 0, deposit: 0, cost: 0, balance: 0 };
    const bal = s.balance >= 0
      ? `<span class="text-emerald-400 font-bold">+ ৳ ${Math.abs(s.balance).toFixed(1)} (পাবে)</span>`
      : `<span class="text-rose-400 font-bold">- ৳ ${Math.abs(s.balance).toFixed(1)} (দিবে)</span>`;
    return `<tr onclick="openAdminDepositModal('${m.id}')" class="hover:bg-slate-800/60 transition cursor-pointer" title="জমার ইতিহাস দেখুন">
      <td class="p-2.5"><span class="text-white font-medium underline decoration-slate-700">${m.name}</span>${m.isAdmin ? '<span class="text-[9px] bg-amber-500/20 text-amber-300 border border-amber-500/30 px-1 rounded ml-1">অ্যাডমিন</span>' : ''}</td>
      <td class="p-2.5 text-center text-teal-300 font-bold">${s.meals}</td>
      <td class="p-2.5 text-right text-emerald-400">৳ ${s.deposit}</td>
      <td class="p-2.5 text-right text-slate-300">৳ ${s.cost.toFixed(1)}</td>
      <td class="p-2.5 text-right">${bal}</td></tr>`;
  }).join('');

  renderMasterMealRows();
  renderAdminAllExpenses();
}

function renderMasterMealRows() {
  const container = document.getElementById('adm-meal-member-rows');
  const date = state.selectedDate;
  container.innerHTML = state.members.map(m => {
    if (!state.meals[date]) state.meals[date] = {};
    if (!state.meals[date][m.id]) state.meals[date][m.id] = { day: 1, night: 1, custom: 0 };
    const meal = state.meals[date][m.id];
    const total = (meal.day ? 1 : 0) + (meal.night ? 1 : 0) + (parseInt(meal.custom) || 0);
    return `<div class="flex flex-wrap items-center justify-between p-2.5 bg-slate-950 rounded-xl border border-slate-800 gap-2">
      <div><span class="text-xs font-bold text-white">${m.name}</span><span class="text-[10px] text-teal-400 ml-1">(${total} মিল)</span></div>
      <div class="flex items-center space-x-2">
        <button onclick="admToggleDay('${date}','${m.id}')" class="px-2.5 py-1 text-xs rounded-lg font-bold transition ${meal.day ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-500'}">দুপুর: ${meal.day ? '১' : '০'}</button>
        <button onclick="admToggleNight('${date}','${m.id}')" class="px-2.5 py-1 text-xs rounded-lg font-bold transition ${meal.night ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-500'}">রাত: ${meal.night ? '১' : '০'}</button>
        <input type="number" min="0" max="30" value="${meal.custom||0}" onchange="admSetCustom('${date}','${m.id}',this.value)" class="w-12 bg-slate-800 border border-slate-700 text-center text-xs text-white rounded-lg py-0.5">
      </div></div>`;
  }).join('');
}

function admToggleDay(d, id) { state.meals[d][id].day = state.meals[d][id].day ? 0 : 1; saveState(); renderAll(); }
function admToggleNight(d, id) { state.meals[d][id].night = state.meals[d][id].night ? 0 : 1; saveState(); renderAll(); }
function admSetCustom(d, id, v) { state.meals[d][id].custom = Math.max(0, parseInt(v) || 0); saveState(); renderAll(); }

function renderAdminAllExpenses() {
  const container = document.getElementById('adm-all-expenses-list');
  if (state.expenses.length === 0) { container.innerHTML = `<p class="text-slate-400 text-center py-2">কোনো বাজার খরচ নেই।</p>`; return; }
  container.innerHTML = state.expenses.map(e => {
    const mem = state.members.find(m => m.id === e.memberId);
    return `<div class="flex items-center justify-between p-2.5 bg-slate-950 rounded-xl border border-slate-800">
      <div><p class="font-bold text-white text-xs">${e.desc}</p><p class="text-[10px] text-slate-400">${e.date} • <strong class="text-emerald-400">${mem ? mem.name : 'অজানা'}</strong></p></div>
      <div class="flex items-center space-x-2"><span class="font-bold text-rose-400 text-xs">৳ ${e.amount}</span>
      <button onclick="admDeleteExpense('${e.id}')" class="text-slate-500 hover:text-rose-400 text-xs px-2 py-1">মুছুন</button></div>
    </div>`;
  }).join('');
}

function admDeleteExpense(id) {
  if (!confirm('এই খরচ মুছে ফেলতে চান?')) return;
  state.expenses = state.expenses.filter(e => e.id !== id);
  saveState(); renderAll();
}

function admExportBackup() {
  const str = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(state, null, 2));
  const a = document.createElement('a');
  a.setAttribute("href", str); a.setAttribute("download", `ideal_home_backup_${new Date().toISOString().split('T')[0]}.json`);
  a.click();
}

function admResetMonth() {
  if (confirm('⚠️ এটি সকল মিল, বাজার খরচ ও কিস্তি মুছে নতুন মাসের হিসাব শুরু করবে। নিশ্চিত?')) {
    state.meals = {}; state.expenses = []; state.deposits = [];
    saveState(); renderAll();
    alert('নতুন মাসের খাতা শুরু হয়েছে!');
  }
}

function openAdminDepositModal(memberId) {
  const member = state.members.find(m => m.id === memberId);
  if (!member) return;
  document.getElementById('adm-dep-modal-title').textContent = `${member.name}-এর কিস্তি জমার ইতিহাস`;
  const list = document.getElementById('adm-dep-modal-list');
  const memberDeposits = state.deposits.filter(d => d.memberId === memberId);
  if (memberDeposits.length === 0) {
    list.innerHTML = `<p class="text-slate-400 text-center py-4">কোনো কিস্তি জমা নেই।</p>`;
  } else {
    list.innerHTML = memberDeposits.map(d => `
      <div class="flex items-center justify-between p-2.5 bg-slate-950 rounded-xl border border-slate-800">
        <span class="text-slate-300 font-medium">📅 ${d.date}</span>
        <div class="flex items-center space-x-2"><span class="font-bold text-emerald-400">+ ৳ ${d.amount}</span>
        <button onclick="admDeleteDeposit('${d.id}','${memberId}')" class="text-slate-500 hover:text-rose-400 px-1.5">✕</button></div>
      </div>`).join('');
  }
  document.getElementById('adm-deposit-modal').classList.remove('hidden');
}

function closeAdminDepositModal() { document.getElementById('adm-deposit-modal').classList.add('hidden'); }

function admDeleteDeposit(depositId, memberId) {
  if (!confirm('এই জমা মুছতে চান?')) return;
  state.deposits = state.deposits.filter(d => d.id !== depositId);
  saveState(); renderAll(); openAdminDepositModal(memberId);
}

// Start
document.addEventListener('DOMContentLoaded', initApp);
