// FixMyStreet - Complete Platform Logic with User Accounts, PWA Android App, and Department Integration

// Global user state (defaults to citizen Rohan Deshmukh for immediate out-of-the-box demo)
let currentUser = JSON.parse(localStorage.getItem('fms_current_user') || 'null');
if (!currentUser) {
  currentUser = {
    id: 1,
    name: "Rohan Deshmukh",
    email_or_phone: "rohan@citizen.in",
    role: "citizen",
    ward: "Station Area, Ward 12, Mathura",
    civic_points: 160
  };
  localStorage.setItem('fms_current_user', JSON.stringify(currentUser));
}

let deferredPwaPrompt = null;
let allReports = [];
let selectedReportId = null;
let currentCategory = 'all';

// PWA installation listener
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPwaPrompt = e;
  const banner = document.getElementById('android-pwa-banner');
  if (banner) banner.classList.remove('hidden');
});

document.addEventListener('DOMContentLoaded', () => {
  updateUserInterfaceHeader();
  fetchReports();

  // Search input listener
  const searchInput = document.getElementById('map-search-input');
  if (searchInput) {
    searchInput.addEventListener('input', debounce(filterReportsList, 250));
  }

  // Form submit listeners
  const newForm = document.getElementById('new-report-form');
  if (newForm) newForm.addEventListener('submit', handleNewReportSubmit);

  const deptForm = document.getElementById('dept-update-form');
  if (deptForm) deptForm.addEventListener('submit', handleDeptUpdateSubmit);

  const authForm = document.getElementById('auth-login-form');
  if (authForm) authForm.addEventListener('submit', handleManualAuthSubmit);

  const regForm = document.getElementById('auth-register-form');
  if (regForm) regForm.addEventListener('submit', handleManualRegisterSubmit);

  const forgotStep1 = document.getElementById('forgot-step1-form');
  if (forgotStep1) forgotStep1.addEventListener('submit', handleForgotStep1Submit);

  const forgotStep2 = document.getElementById('forgot-step2-form');
  if (forgotStep2) forgotStep2.addEventListener('submit', handleForgotStep2Submit);

  // Handle deep links via query params (?action=forgot | ?action=login | ?action=report)
  const urlParams = new URLSearchParams(window.location.search);
  const actionParam = urlParams.get('action');
  if (actionParam === 'forgot') {
    openForgotPasswordTab();
  } else if (actionParam === 'login') {
    openAuthModal();
  } else if (actionParam === 'report') {
    setTimeout(() => openNewReportModal(), 200);
  }

  // Photo upload preview
  const photoInput = document.getElementById('report-photo-input');
  if (photoInput) {
    photoInput.addEventListener('change', function () {
      const file = this.files[0];
      const preview = document.getElementById('photo-preview');
      if (file) {
        const reader = new FileReader();
        reader.onload = (e) => {
          preview.src = e.target.result;
          preview.classList.remove('hidden');
        };
        reader.readAsDataURL(file);
      } else {
        preview.classList.add('hidden');
      }
    });
  }

  // Register service worker for Android PWA
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(err => console.log('SW registration error:', err));
  }
});

function debounce(func, delay) {
  let timer;
  return function (...args) {
    clearTimeout(timer);
    timer = setTimeout(() => func.apply(this, args), delay);
  };
}

// ---------------- USER AUTHENTICATION & BALANCED HEADER UI ----------------

function updateUserInterfaceHeader() {
  const container = document.getElementById('user-profile-header-container');
  const roleNavContainer = document.getElementById('dynamic-nav-role-link');
  if (!container) return;

  if (currentUser) {
    const role = currentUser.role || 'citizen';
    const isAdmin = role === 'admin';
    const isOfficer = role === 'officer';

    // Update dynamic navigation link in desktop navbar
    if (roleNavContainer) {
      if (isAdmin) {
        roleNavContainer.innerHTML = `
          <a href="/admin-dashboard" class="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-indigo-50 text-indigo-900 border border-indigo-200 text-xs font-bold hover:bg-indigo-100 transition whitespace-nowrap shadow-xs">
            <i class="fa-solid fa-crown text-amber-500"></i>
            <span>Admin Console</span>
          </a>
          <a href="/department-dashboard" class="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 transition whitespace-nowrap shadow-xs">
            <i class="fa-solid fa-shield-halved text-emerald-400"></i>
            <span>Dept Portal</span>
          </a>
        `;
      } else if (isOfficer) {
        roleNavContainer.innerHTML = `
          <a href="/department-dashboard" class="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 transition whitespace-nowrap shadow-xs">
            <i class="fa-solid fa-shield-halved text-emerald-400"></i>
            <span>Department Portal</span>
          </a>
        `;
      } else {
        roleNavContainer.innerHTML = `
          <a href="/citizen-dashboard" class="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-50 text-emerald-900 border border-emerald-200 text-xs font-bold hover:bg-emerald-100 transition whitespace-nowrap shadow-xs">
            <i class="fa-solid fa-user-check text-emerald-600"></i>
            <span>Citizen Dashboard</span>
          </a>
        `;
      }
    }

    // Determine badge colors & icon
    let badgeColorClass = 'bg-emerald-50 border-emerald-200 text-[#164e3f]';
    let iconClass = 'fa-circle-user text-emerald-600';
    let pillText = (currentUser.civic_points || 120) + ' pts';
    let roleName = 'Citizen';

    if (isAdmin) {
      badgeColorClass = 'bg-indigo-50 border-indigo-200 text-indigo-950';
      iconClass = 'fa-crown text-amber-500';
      pillText = 'Admin HQ';
      roleName = 'Commissioner';
    } else if (isOfficer) {
      badgeColorClass = 'bg-amber-50 border-amber-300 text-amber-900';
      iconClass = 'fa-shield-halved text-amber-600';
      pillText = currentUser.department ? (currentUser.department.split(' ')[0] + ' Officer') : 'Officer';
      roleName = 'Field Officer';
    }

    container.innerHTML = `
      <div class="relative group">
        <button class="flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-1.5 rounded-lg border ${badgeColorClass} text-xs font-bold transition shadow-xs">
          <i class="fa-solid ${iconClass} text-xs sm:text-sm"></i>
          <span class="truncate max-w-[85px] sm:max-w-[125px]">${escapeHtml(currentUser.name)}</span>
          <span class="text-[10px] sm:text-[11px] px-1.5 py-0.2 rounded-full bg-black/10 font-bold hidden sm:inline-block">
            ${pillText}
          </span>
          <i class="fa-solid fa-chevron-down text-[10px] text-slate-400 ml-0.5"></i>
        </button>

        <!-- Balanced Dropdown menu -->
        <div class="absolute right-0 top-full mt-1.5 w-64 bg-white rounded-2xl shadow-xl border border-slate-200 py-2.5 hidden group-hover:block z-50 text-xs">
          <div class="px-4 py-2 border-b border-slate-100">
            <div class="font-black text-slate-900">${escapeHtml(currentUser.name)}</div>
            <div class="text-[11px] text-slate-500 truncate">${escapeHtml(currentUser.email_or_phone || '')}</div>
            <div class="text-[11px] font-bold mt-1 text-[#164e3f] flex items-center justify-between">
              <span>Role: <strong class="text-slate-800">${roleName}</strong></span>
              <span class="text-amber-700">${currentUser.civic_points || 120} pts</span>
            </div>
          </div>

          <div class="px-2 py-1 space-y-0.5">
            ${isAdmin ? `
              <a href="/admin-dashboard" class="w-full text-left px-3 py-2 rounded-lg hover:bg-indigo-50 flex items-center gap-2 text-indigo-900 font-bold">
                <i class="fa-solid fa-crown text-amber-500 w-4"></i> Commissioner Admin
              </a>
              <a href="/department-dashboard" class="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-50 flex items-center gap-2 text-slate-700 font-semibold">
                <i class="fa-solid fa-shield-halved text-emerald-600 w-4"></i> Department Portal
              </a>
            ` : isOfficer ? `
              <a href="/department-dashboard" class="w-full text-left px-3 py-2 rounded-lg hover:bg-amber-50 flex items-center gap-2 text-amber-900 font-bold">
                <i class="fa-solid fa-shield-halved text-amber-600 w-4"></i> Department Dashboard
              </a>
              <button onclick="openNewReportModal()" class="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-50 flex items-center gap-2 text-slate-700 font-medium">
                <i class="fa-solid fa-circle-plus text-emerald-600 w-4"></i> Report Civic Problem
              </button>
            ` : `
              <button onclick="openMyReportsModal()" class="w-full text-left px-3 py-2 rounded-lg hover:bg-emerald-50 flex items-center gap-2 text-emerald-900 font-bold">
                <i class="fa-regular fa-folder-open text-emerald-700 w-4"></i> My Filed Reports
              </button>
              <button onclick="openNewReportModal()" class="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-50 flex items-center gap-2 text-slate-700 font-medium">
                <i class="fa-solid fa-circle-plus text-[#164e3f] w-4"></i> Report Civic Problem
              </button>
            `}
          </div>

          <div class="border-t border-slate-100 my-1"></div>

          <!-- Quick 1-Click Role Switch in Dropdown -->
          <div class="px-3 py-1">
            <span class="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">Switch User Account:</span>
            <div class="grid grid-cols-3 gap-1 text-[11px]">
              <button onclick="quickDemoLogin('citizen')" title="Rohan Deshmukh" class="p-1 rounded bg-slate-100 hover:bg-emerald-50 hover:text-emerald-800 font-bold text-slate-700 text-center transition">
                Citizen
              </button>
              <button onclick="quickDemoLogin('officer')" title="JE Sharma (PWD)" class="p-1 rounded bg-slate-100 hover:bg-amber-50 hover:text-amber-800 font-bold text-slate-700 text-center transition">
                Officer
              </button>
              <button onclick="quickDemoLogin('admin')" title="Commissioner Singhal" class="p-1 rounded bg-slate-100 hover:bg-indigo-50 hover:text-indigo-900 font-bold text-slate-700 text-center transition">
                Admin
              </button>
            </div>
          </div>

          <div class="border-t border-slate-100 my-1"></div>

          <div class="px-2">
            <button onclick="openAuthModal()" class="w-full text-left px-3 py-1.5 rounded-lg hover:bg-slate-50 text-slate-600 flex items-center gap-2 font-medium">
              <i class="fa-solid fa-user-gear w-4"></i> Login with ID & Password
            </button>
            <button onclick="openForgotPasswordTab()" class="w-full text-left px-3 py-1.5 rounded-lg hover:bg-amber-50 text-amber-800 flex items-center gap-2 font-medium">
              <i class="fa-solid fa-key w-4 text-amber-600"></i> Forgot / Reset Password
            </button>
            <button onclick="logoutUser()" class="w-full text-left px-3 py-1.5 rounded-lg hover:bg-rose-50 text-rose-600 flex items-center gap-2 font-semibold">
              <i class="fa-solid fa-arrow-right-from-bracket w-4"></i> Sign Out
            </button>
          </div>
        </div>
      </div>
    `;
  } else {
    if (roleNavContainer) roleNavContainer.innerHTML = '';
    container.innerHTML = `
      <button onclick="openAuthModal()" class="px-3 py-1.5 text-xs font-bold rounded-lg border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 shadow-xs flex items-center gap-1.5 transition">
        <i class="fa-regular fa-user text-slate-600"></i>
        <span>Sign in</span>
      </button>
    `;
  }
}

function toggleMobileNav() {
  const drawer = document.getElementById('mobile-nav-drawer');
  const icon = document.getElementById('mobile-hamburger-icon');
  if (!drawer) return;

  if (drawer.classList.contains('hidden')) {
    drawer.classList.remove('hidden');
    if (icon) {
      icon.classList.remove('fa-bars');
      icon.classList.add('fa-xmark');
    }
  } else {
    drawer.classList.add('hidden');
    if (icon) {
      icon.classList.remove('fa-xmark');
      icon.classList.add('fa-bars');
    }
  }
}

function selectRolePreset(role, email, pass) {
  const emailInput = document.getElementById('login-email-input');
  const passInput = document.getElementById('login-password-input');
  const scopeNotice = document.getElementById('role-scope-notice');

  if (emailInput) emailInput.value = email;
  if (passInput) passInput.value = pass;

  if (scopeNotice) {
    if (role === 'citizen') {
      scopeNotice.innerHTML = `<strong>Citizen Scope:</strong> Can report issues, verify neighbor complaints (+5 pts), track personal submissions. Cannot alter municipal dispatch.`;
    } else if (role === 'officer') {
      scopeNotice.innerHTML = `<strong>Department Officer Scope:</strong> Can access Department Dashboard, assign maintenance squads, upload repair photo proof, and mark tickets resolved.`;
    } else if (role === 'admin') {
      scopeNotice.innerHTML = `<strong>Municipal Admin Scope:</strong> Full access to all departments, SLA scorecard, cross-department ticket transfers, user roles, and system resets.`;
    }
  }
}

function switchAuthTab(tab) {
  const loginContent = document.getElementById('auth-tab-login-content');
  const regContent = document.getElementById('auth-tab-register-content');
  const forgotContent = document.getElementById('auth-tab-forgot-content');
  const loginBtn = document.getElementById('auth-tab-btn-login');
  const regBtn = document.getElementById('auth-tab-btn-register');
  const forgotBtn = document.getElementById('auth-tab-btn-forgot');

  const activeCls = "pb-2 border-b-2 border-[#164e3f] text-[#164e3f] whitespace-nowrap";
  const inactiveCls = "pb-2 border-b-2 border-transparent text-slate-400 hover:text-slate-700 whitespace-nowrap";

  if (loginContent) loginContent.classList.toggle('hidden', tab !== 'login');
  if (regContent) regContent.classList.toggle('hidden', tab !== 'register');
  if (forgotContent) forgotContent.classList.toggle('hidden', tab !== 'forgot');

  if (loginBtn) loginBtn.className = tab === 'login' ? activeCls : inactiveCls;
  if (regBtn) regBtn.className = tab === 'register' ? activeCls : inactiveCls;
  if (forgotBtn) forgotBtn.className = tab === 'forgot' ? activeCls : inactiveCls;
}

let activeDemoOtp = '';
let activeForgotEmail = '';

function openForgotPasswordTab() {
  openModal('auth-modal');
  switchAuthTab('forgot');
  const loginEmail = document.getElementById('login-email-input')?.value.trim();
  const forgotInput = document.getElementById('forgot-email-input');
  if (forgotInput && !forgotInput.value && loginEmail) {
    forgotInput.value = loginEmail;
  }
}

function resetForgotFlow() {
  activeDemoOtp = '';
  document.getElementById('forgot-step1-form')?.classList.remove('hidden');
  document.getElementById('forgot-step2-form')?.classList.add('hidden');
  document.getElementById('forgot-otp-input').value = '';
  document.getElementById('forgot-new-password-input').value = '';
  document.getElementById('forgot-confirm-password-input').value = '';
}

function autoFillDemoOtp() {
  const otpInput = document.getElementById('forgot-otp-input');
  if (otpInput && activeDemoOtp) {
    otpInput.value = activeDemoOtp;
  }
}

async function handleForgotStep1Submit(e) {
  e.preventDefault();
  const emailInput = document.getElementById('forgot-email-input');
  const email_or_phone = (emailInput?.value || '').trim();
  const btn = document.getElementById('btn-forgot-send-otp');

  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin mr-1"></i> Sending OTP...`;
  }

  try {
    const res = await fetch('/api/auth/forgot-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email_or_phone })
    });
    const data = await res.json();

    if (data.success) {
      activeForgotEmail = data.email_or_phone || email_or_phone;
      activeDemoOtp = data.demo_otp || '';

      document.getElementById('forgot-step1-form')?.classList.add('hidden');
      document.getElementById('forgot-step2-form')?.classList.remove('hidden');

      const bannerTitle = document.getElementById('forgot-otp-banner-title');
      const bannerMsg = document.getElementById('forgot-otp-banner-msg');
      const autoBtn = document.getElementById('btn-autofill-demo-otp');

      if (data.delivery_mode === 'email_sent') {
        if (bannerTitle) bannerTitle.textContent = 'Email OTP Sent';
        if (bannerMsg) bannerMsg.textContent = data.message;
        if (autoBtn) autoBtn.classList.add('hidden');
      } else {
        if (bannerTitle) bannerTitle.textContent = `Demo OTP Alert: ${activeDemoOtp}`;
        if (bannerMsg) bannerMsg.textContent = `SMTP mail is in demo mode. Enter code ${activeDemoOtp} below (valid 10 mins) to reset password for ${data.account_name}.`;
        if (autoBtn) autoBtn.classList.remove('hidden');
        showNotificationToast(`FixMyStreet Recovery OTP for ${data.account_name}: ${activeDemoOtp}`);
      }
    } else {
      alert(data.error || 'Could not locate account.');
    }
  } catch (err) {
    console.error('Forgot password error:', err);
    alert('Server error while requesting OTP.');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = `<i class="fa-solid fa-paper-plane text-xs"></i><span>Send 6-Digit Recovery OTP</span>`;
    }
  }
}

async function handleForgotStep2Submit(e) {
  e.preventDefault();
  const otp_code = (document.getElementById('forgot-otp-input')?.value || '').trim();
  const new_password = (document.getElementById('forgot-new-password-input')?.value || '').trim();
  const confirm_password = (document.getElementById('forgot-confirm-password-input')?.value || '').trim();
  const btn = document.getElementById('btn-forgot-reset-submit');

  if (new_password !== confirm_password) {
    alert('New Password and Confirm Password do not match.');
    return;
  }

  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin mr-1"></i> Updating...`;
  }

  try {
    const res = await fetch('/api/auth/reset-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email_or_phone: activeForgotEmail,
        otp_code,
        new_password
      })
    });
    const data = await res.json();

    if (data.success) {
      showNotificationToast(data.message);
      resetForgotFlow();
      switchAuthTab('login');
      const loginEmail = document.getElementById('login-email-input');
      const loginPass = document.getElementById('login-password-input');
      if (loginEmail) loginEmail.value = data.email_or_phone || activeForgotEmail;
      if (loginPass) loginPass.value = '';
      alert(data.message);
    } else {
      alert(data.error || 'Failed to reset password.');
    }
  } catch (err) {
    console.error('Reset password error:', err);
    alert('Server error while resetting password.');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = `<i class="fa-solid fa-check-double text-xs"></i><span>Reset Password & Continue</span>`;
    }
  }
}

function openAuthModal() {
  openModal('auth-modal');
}

async function quickDemoLogin(role) {
  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ demo_role: role })
    });
    const data = await res.json();
    if (data.success) {
      currentUser = data.user;
      localStorage.setItem('fms_current_user', JSON.stringify(currentUser));
      closeModal('auth-modal');
      
      // Separate Dashboard Redirection based on role
      if (role === 'admin') {
        window.location.href = '/admin-dashboard';
      } else if (role === 'officer') {
        window.location.href = '/department-dashboard';
      } else {
        window.location.href = '/citizen-dashboard';
      }
    }
  } catch (err) {
    console.error('Login error:', err);
  }
}

async function handleManualAuthSubmit(e) {
  e.preventDefault();
  const email_or_phone = document.getElementById('login-email-input').value.trim();
  const password = document.getElementById('login-password-input').value.trim();
  const btn = document.getElementById('btn-login-submit');

  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin mr-1"></i> Verifying...`;
  }

  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email_or_phone, password })
    });
    const data = await res.json();
    if (data.success) {
      currentUser = data.user;
      localStorage.setItem('fms_current_user', JSON.stringify(currentUser));
      closeModal('auth-modal');
      
      // Separate Dashboard Redirection based on user role
      if (currentUser.role === 'admin') {
        window.location.href = '/admin-dashboard';
      } else if (currentUser.role === 'officer') {
        window.location.href = '/department-dashboard';
      } else {
        window.location.href = '/citizen-dashboard';
      }
    } else {
      alert(data.error || 'Authentication failed. Please check credentials.');
    }
  } catch (err) {
    console.error(err);
    alert('Server communication error.');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = `<i class="fa-solid fa-lock-open text-xs"></i><span>Authenticate & Enter Portal</span>`;
    }
  }
}

async function handleManualRegisterSubmit(e) {
  e.preventDefault();
  const name = document.getElementById('reg-name-input').value.trim();
  const email_or_phone = document.getElementById('reg-email-input').value.trim();
  const password = document.getElementById('reg-password-input').value.trim();
  const ward = document.getElementById('reg-ward-input').value.trim() || 'Ward 12, Mathura';

  try {
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email_or_phone, password, ward })
    });
    const data = await res.json();
    if (data.success) {
      currentUser = data.user;
      localStorage.setItem('fms_current_user', JSON.stringify(currentUser));
      closeModal('auth-modal');
      updateUserInterfaceHeader();
      showNotificationToast(`Account registered successfully with 120 Civic Karma Points!`);
      renderSelectedReportDetail();
    } else {
      alert(data.error || 'Registration failed.');
    }
  } catch (err) {
    console.error(err);
  }
}

async function logoutUser() {
  try {
    await fetch('/api/auth/logout', { method: 'POST' });
  } catch (e) {}
  currentUser = null;
  localStorage.removeItem('fms_current_user');
  updateUserInterfaceHeader();
  showNotificationToast('Signed out. You are now in Public Citizen Guest mode.');
  renderSelectedReportDetail();
}

// Open "My Reports" Dashboard
async function openMyReportsModal() {
  if (!currentUser) {
    openAuthModal();
    return;
  }

  const modal = document.getElementById('my-reports-modal');
  const container = document.getElementById('my-reports-list-container');
  modal.classList.remove('hidden');

  container.innerHTML = `
    <div class="py-8 text-center text-slate-400">
      <i class="fa-solid fa-spinner fa-spin text-xl text-[#164e3f]"></i>
      <p class="text-xs mt-2">Loading your filed reports...</p>
    </div>
  `;

  try {
    const res = await fetch(`/api/auth/my-reports?user_id=${currentUser.id}`);
    const reports = await res.json();

    if (!reports || reports.length === 0) {
      container.innerHTML = `
        <div class="p-6 text-center text-slate-500 bg-slate-50 rounded-xl border border-slate-200">
          <i class="fa-regular fa-folder-open text-2xl text-slate-400 mb-2"></i>
          <p class="text-xs font-semibold">You haven't reported any civic problems yet.</p>
          <button onclick="closeModal('my-reports-modal'); openNewReportModal();" class="mt-3 px-3 py-1.5 bg-[#164e3f] text-white font-bold text-xs rounded-lg">
            + Report Your First Issue
          </button>
        </div>
      `;
      return;
    }

    container.innerHTML = reports.map(r => `
      <div class="p-3.5 bg-white rounded-xl border border-slate-200 flex items-center justify-between gap-3 hover:border-[#164e3f] transition">
        <div class="flex-1">
          <div class="flex items-center gap-2 mb-1">
            <span class="font-mono text-[10px] font-bold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">${r.report_code}</span>
            <span class="text-[11px] font-bold px-2 py-0.2 rounded-full badge-status-${r.status}">${r.status.replace('_', ' ').toUpperCase()}</span>
          </div>
          <h4 class="text-xs font-bold text-slate-900">${escapeHtml(r.title)}</h4>
          <p class="text-[11px] text-slate-500 mt-0.5"><i class="fa-solid fa-location-dot text-rose-500 mr-1"></i>${escapeHtml(r.street_address)} • ${r.created_at}</p>
        </div>
        <button onclick="closeModal('my-reports-modal'); selectReport(${r.id});" class="px-2.5 py-1 bg-slate-100 hover:bg-[#164e3f] hover:text-white rounded text-xs font-bold text-slate-700 transition">
          View Status
        </button>
      </div>
    `).join('');
  } catch (err) {
    console.error(err);
  }
}

// ---------------- ANDROID PWA APP INSTALLATION ----------------

function installAndroidApp() {
  if (deferredPwaPrompt) {
    deferredPwaPrompt.prompt();
    deferredPwaPrompt.userChoice.then((choiceResult) => {
      if (choiceResult.outcome === 'accepted') {
        showNotificationToast('Installing FixMyStreet Android App...');
      }
      deferredPwaPrompt = null;
    });
  } else {
    // Open install guide modal with clear Android instructions & direct QR
    openModal('android-install-modal');
  }
}

// ---------------- LIVE NOTIFICATION TOAST SIMULATION ----------------

function showNotificationToast(message) {
  const toast = document.getElementById('live-notification-toast');
  const toastMsg = document.getElementById('live-toast-message');
  if (!toast || !toastMsg) return;

  toastMsg.textContent = message;
  toast.classList.remove('hidden');
  toast.classList.add('flex');

  setTimeout(() => {
    toast.classList.add('hidden');
    toast.classList.remove('flex');
  }, 6000);
}

// ---------------- REPORTS DATA & LIST RENDERING ----------------

async function fetchReports() {
  try {
    const res = await fetch('/api/reports');
    allReports = await res.json();

    if (allReports.length > 0 && !selectedReportId) {
      selectedReportId = allReports[0].id;
    }

    renderReportList();
    renderSelectedReportDetail();
    initMainMap(allReports);
  } catch (err) {
    console.error('Failed to fetch reports:', err);
  }
}

function setCategoryFilter(cat) {
  currentCategory = cat;

  document.querySelectorAll('.filter-pill').forEach(btn => {
    if (btn.getAttribute('data-cat') === cat) {
      btn.classList.add('active');
    } else {
      btn.classList.remove('active');
    }
  });

  filterReportsList();
}

function filterReportsList() {
  const search = (document.getElementById('map-search-input')?.value || '').toLowerCase().trim();

  const filtered = allReports.filter(r => {
    const matchCat = (currentCategory === 'all') || (r.category === currentCategory) || (currentCategory === 'pothole' && r.category === 'footpath');
    const matchSearch = !search || 
      r.title.toLowerCase().includes(search) || 
      (r.ward && r.ward.toLowerCase().includes(search)) || 
      r.street_address.toLowerCase().includes(search);
    return matchCat && matchSearch;
  });

  renderFilteredList(filtered);
  if (mainMap) updateMapMarkers(filtered);
}

function renderReportList() {
  filterReportsList();
}

function renderFilteredList(reports) {
  const container = document.getElementById('recent-reports-list');
  if (!container) return;

  if (!reports || reports.length === 0) {
    container.innerHTML = `
      <div class="p-8 text-center text-slate-400 bg-white rounded-xl border border-dashed border-[#e7e3da]">
        <i class="fa-solid fa-magnifying-glass text-2xl mb-2 text-slate-300"></i>
        <p class="text-xs font-medium text-slate-600">No reports found matching your criteria</p>
      </div>
    `;
    return;
  }

  container.innerHTML = reports.map(report => {
    const isSelected = report.id === selectedReportId;
    const statusMap = {
      reported: 'Reported',
      inspected: 'Inspection confirmed',
      team_assigned: 'Team assigned',
      in_progress: 'Work in progress',
      resolved: 'Fixed'
    };
    const statusLabel = statusMap[report.status] || report.status;

    return `
      <div onclick="selectReport(${report.id})" class="report-list-item rounded-xl p-3 flex items-center justify-between gap-3 ${isSelected ? 'selected' : ''}">
        <!-- Thumbnail -->
        <div class="w-16 h-16 sm:w-20 sm:h-20 rounded-lg overflow-hidden bg-slate-900 flex-shrink-0 border border-slate-200">
          <img src="${report.image_url || '/static/images/other.svg'}" alt="${escapeHtml(report.title)}" class="w-full h-full object-cover">
        </div>

        <!-- Info -->
        <div class="flex-1 min-w-0">
          <h4 class="text-sm font-bold text-slate-900 leading-snug truncate hover:text-[#164e3f]">
            ${escapeHtml(report.title)}
          </h4>
          <p class="text-xs text-slate-500 mt-1 flex items-center gap-1.5 truncate">
            <span><i class="fa-solid fa-location-dot text-slate-400"></i> ${escapeHtml(report.ward || report.street_address)}</span>
            <span>•</span>
            <span><i class="fa-regular fa-clock text-slate-400"></i> ${report.created_at || 'Recently'}</span>
          </p>

          <div class="mt-2">
            <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold badge-status-${report.status}">
              <span>${statusLabel}</span>
            </span>
          </div>
        </div>

        <div class="text-slate-400 text-sm pl-1 pr-1 flex-shrink-0">
          <i class="fa-solid fa-chevron-right"></i>
        </div>
      </div>
    `;
  }).join('');
}

window.selectReport = async function(reportId) {
  selectedReportId = reportId;
  filterReportsList();
  await renderSelectedReportDetail();

  const report = allReports.find(r => r.id === reportId);
  if (report && typeof focusMapOnReport === 'function') {
    focusMapOnReport(report.lat, report.lng);
  }
};

async function renderSelectedReportDetail() {
  const container = document.getElementById('selected-report-card');
  if (!container || !selectedReportId) return;

  try {
    const res = await fetch(`/api/reports/${selectedReportId}`);
    const report = await res.json();

    const isOfficer = currentUser && currentUser.role === 'officer';

    let stageAlertHtml = '';
    if (report.status === 'inspected') {
      stageAlertHtml = `
        <div class="bg-[#e0f2fe] border border-[#bae6fd] rounded-xl p-3 flex items-start gap-2.5 text-xs text-[#0369a1]">
          <i class="fa-solid fa-circle-check text-sm text-[#0284c7] mt-0.5"></i>
          <div>
            <strong class="font-bold block">Inspection confirmed</strong>
            <p class="text-[11px] mt-0.5 text-[#0369a1]/90">An inspection has been done by Junior Engineer and repair is scheduled.</p>
          </div>
        </div>
      `;
    } else if (report.status === 'in_progress') {
      stageAlertHtml = `
        <div class="bg-[#eff6ff] border border-[#bfdbfe] rounded-xl p-3 flex items-start gap-2.5 text-xs text-[#1d4ed8]">
          <i class="fa-solid fa-wrench text-sm text-[#2563eb] mt-0.5"></i>
          <div>
            <strong class="font-bold block">Work in progress</strong>
            <p class="text-[11px] mt-0.5 text-[#1e40af]">Maintenance crew is on site with materials carrying out resolution.</p>
          </div>
        </div>
      `;
    } else if (report.status === 'resolved') {
      stageAlertHtml = `
        <div class="bg-[#dcfce7] border border-[#bbf7d0] rounded-xl p-3 flex items-start gap-2.5 text-xs text-[#15803d]">
          <i class="fa-solid fa-circle-check text-sm text-[#16a34a] mt-0.5"></i>
          <div>
            <strong class="font-bold block">Problem Resolved & Fixed</strong>
            <p class="text-[11px] mt-0.5 text-[#166534]">Repair completed and verified by municipal inspection squad.</p>
          </div>
        </div>
      `;
    }

    const timelineHtml = (report.timeline || []).map((ev) => {
      const isResolved = ev.stage === 'resolved' || ev.stage === 'inspected';
      return `
        <div class="fms-timeline-step">
          <div class="fms-timeline-dot ${isResolved ? 'bg-[#10b981]' : 'bg-[#0284c7]'}">
            <i class="fa-solid fa-check text-[8px]"></i>
          </div>
          <div>
            <div class="flex items-center justify-between gap-1">
              <span class="text-xs font-bold text-slate-900">${escapeHtml(ev.title)}</span>
              <span class="text-[11px] text-slate-400 font-mono">${ev.created_at}</span>
            </div>
            <p class="text-xs text-slate-600 mt-0.5 leading-relaxed">${escapeHtml(ev.comment)}</p>
            <div class="text-[10px] text-slate-400 mt-0.5 font-medium"><i class="fa-solid fa-user-check mr-1"></i>${escapeHtml(ev.actor)}</div>
          </div>
        </div>
      `;
    }).join('');

    container.innerHTML = `
      <div class="bg-white rounded-2xl border border-[#e7e3da] p-5 shadow-sm space-y-4">
        
        <div class="flex items-center justify-between text-xs">
          <span class="font-mono font-bold text-slate-600 bg-slate-100 px-2.5 py-1 rounded-md">${report.report_code || `#FMS-2024-${report.id}`}</span>
          <button onclick="shareReport('${report.report_code}')" class="flex items-center gap-1.5 px-3 py-1 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 font-semibold transition">
            <i class="fa-solid fa-share-nodes"></i>
            <span>Share</span>
          </button>
        </div>

        <div class="h-44 sm:h-52 rounded-xl overflow-hidden bg-slate-900 border border-slate-200">
          <img src="${report.image_url || '/static/images/other.svg'}" alt="${escapeHtml(report.title)}" class="w-full h-full object-cover">
        </div>

        <div>
          <h3 class="text-lg font-bold text-slate-900 leading-snug">
            ${escapeHtml(report.title)}
          </h3>
          <p class="text-xs text-slate-500 mt-1 flex items-center gap-1.5 font-medium">
            <i class="fa-solid fa-location-dot text-rose-500"></i>
            <span>${escapeHtml(report.ward || report.street_address)}</span>
            <span>•</span>
            <span>${report.created_at || '2 days ago'}</span>
          </p>
        </div>

        <div class="flex items-center gap-2 pt-1">
          <button onclick="confirmReport(${report.id})" id="detail-confirm-btn" class="flex-1 py-2.5 px-4 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition shadow-xs btn-confirm-green">
            <i class="fa-solid fa-thumbs-up"></i>
            <span>Yes, I see this too</span>
            <span class="bg-black/20 text-white text-[11px] px-2 py-0.5 rounded-full font-mono" id="detail-confirm-count">${report.confirmations_count}</span>
          </button>

          <button onclick="reportNotHere(${report.id})" class="py-2.5 px-3.5 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 text-xs font-semibold flex items-center gap-1.5 transition">
            <i class="fa-regular fa-thumbs-down text-slate-400"></i>
            <span>Not here</span>
          </button>
        </div>

        <div class="border-t border-b border-slate-100 py-3 space-y-2 text-xs">
          <div class="flex items-center justify-between">
            <span class="text-slate-500 flex items-center gap-1.5"><i class="fa-solid fa-building text-slate-400"></i> Responsible Department</span>
            <strong class="text-slate-800 font-semibold">${escapeHtml(report.department || 'Public Works Department (PWD)')}</strong>
          </div>
          <div class="flex items-center justify-between">
            <span class="text-slate-500 flex items-center gap-1.5"><i class="fa-regular fa-clock text-slate-400"></i> Target Response Time</span>
            <strong class="text-slate-800 font-semibold">${escapeHtml(report.target_resolution_date || 'Within 14 days')}</strong>
          </div>
          <div class="flex items-center justify-between">
            <span class="text-slate-500 flex items-center gap-1.5"><i class="fa-solid fa-helmet-safety text-slate-400"></i> Assigned Squad</span>
            <strong class="text-blue-700 font-semibold">${escapeHtml(report.assigned_team || 'Pending Assignment')}</strong>
          </div>
        </div>

        ${stageAlertHtml}

        <div>
          <h4 class="text-xs font-bold text-slate-800 uppercase tracking-wider mb-3 flex items-center gap-1.5">
            <i class="fa-solid fa-timeline text-[#164e3f]"></i>
            <span>Public Resolution Timeline</span>
          </h4>
          <div class="pl-1">
            ${timelineHtml}
          </div>
        </div>

        <div class="pt-2">
          ${currentUser && currentUser.role === 'citizen' ? `
            <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 text-center text-[11px] text-slate-600">
              <i class="fa-solid fa-shield-halved mr-1 text-slate-400"></i>
              <span>Field squads & status updates are managed by verified Department Officers.</span>
              <div class="mt-1">
                <button onclick="quickDemoLogin('officer')" class="text-amber-700 font-bold hover:underline">
                  Switch to Officer Mode to Test ➔
                </button>
              </div>
            </div>
          ` : `
            <button onclick="openDeptUpdateModal(${report.id})" class="w-full py-2.5 px-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-900 font-bold text-xs shadow-xs transition flex items-center justify-center gap-2">
              <i class="fa-solid fa-sliders text-slate-900"></i>
              <span>Take Department Action (${currentUser?.role === 'admin' ? 'Admin Override' : 'Officer'})</span>
            </button>
          `}
        </div>

      </div>
    `;
  } catch (err) {
    console.error('Failed to render report detail:', err);
  }
}

async function confirmReport(reportId) {
  const voterId = currentUser ? `user_${currentUser.id}` : 'guest_voter';

  try {
    const res = await fetch(`/api/reports/${reportId}/confirm`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Client-Id': voterId
      }
    });
    const data = await res.json();

    if (data.success || data.already_confirmed) {
      const rep = allReports.find(r => r.id === reportId);
      if (rep) rep.confirmations_count = data.confirmations_count;

      if (currentUser && data.success) {
        currentUser.civic_points = (currentUser.civic_points || 100) + 5;
        localStorage.setItem('fms_current_user', JSON.stringify(currentUser));
        updateUserInterfaceHeader();
      }

      renderSelectedReportDetail();
      showNotificationToast(data.message || 'Confirmation recorded!');
    }
  } catch (err) {
    console.error('Failed to confirm report:', err);
  }
}

async function reportNotHere(reportId) {
  try {
    const res = await fetch(`/api/reports/${reportId}/not-here`, { method: 'POST' });
    const data = await res.json();
    alert(data.message || 'Feedback recorded.');
  } catch (err) {
    console.error(err);
  }
}

function shareReport(code) {
  navigator.clipboard.writeText(window.location.origin + '?report=' + code);
  alert(`Report link copied to clipboard: ${code}`);
}

function openNewReportModal() {
  document.getElementById('new-report-modal').classList.remove('hidden');
  initPickerMap(27.4980, 77.6820);
}

function openDeptUpdateModal(reportId) {
  const report = allReports.find(r => r.id === reportId);
  if (!report) return;

  document.getElementById('dept-report-id').value = report.id;
  document.getElementById('dept-target-title').textContent = `${report.report_code || '#' + report.id} - ${report.title}`;
  document.getElementById('dept-status-select').value = report.status;
  document.getElementById('dept-team-input').value = report.assigned_team === 'Pending Assignment' ? 'Rapid Pothole Squad #4' : (report.assigned_team || '');
  document.getElementById('dept-eta-input').value = report.target_resolution_date === 'Within 14 days' ? 'Within 3 days' : (report.target_resolution_date || '');
  document.getElementById('dept-comment-input').value = 'Junior Engineer inspected location. Bitumen patching crew dispatched with compaction roller.';

  if (currentUser && currentUser.role === 'officer') {
    document.getElementById('dept-officer-input').value = currentUser.name;
  }

  document.getElementById('dept-modal').classList.remove('hidden');
}

async function handleDeptUpdateSubmit(e) {
  e.preventDefault();
  const user_role = currentUser ? currentUser.role : 'officer';
  if (user_role === 'citizen') {
    alert("Unauthorized: Citizens cannot update municipal department status. Please sign in as a Department Officer or Admin.");
    return;
  }

  const reportId = document.getElementById('dept-report-id').value;
  const status = document.getElementById('dept-status-select').value;
  const assigned_team = document.getElementById('dept-team-input').value.trim();
  const target_resolution_date = document.getElementById('dept-eta-input').value.trim();
  const actor = document.getElementById('dept-officer-input').value.trim() || 'Junior Engineer S. K. Sharma (PWD)';
  const comment = document.getElementById('dept-comment-input').value.trim();

  try {
    const res = await fetch(`/api/reports/${reportId}/department/update`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status,
        assigned_team,
        target_resolution_date,
        actor,
        comment,
        user_role
      })
    });

    const data = await res.json();
    if (data.success) {
      closeModal('dept-modal');
      await fetchReports();
      await renderSelectedReportDetail();

      // Trigger realistic live SMS alert notification toast
      if (data.notification_alert) {
        showNotificationToast(data.notification_alert);
      }
    }
  } catch (err) {
    console.error('Failed to update report:', err);
  }
}

async function handleNewReportSubmit(e) {
  e.preventDefault();
  const form = document.getElementById('new-report-form');
  const formData = new FormData(form);

  if (currentUser) {
    formData.append('user_id', currentUser.id);
    if (!formData.get('reporter_name')) {
      formData.set('reporter_name', currentUser.name);
    }
  }

  const btn = document.getElementById('btn-submit-report');
  btn.disabled = true;
  btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin mr-1"></i> Submitting...`;

  try {
    const res = await fetch('/api/reports', {
      method: 'POST',
      body: formData
    });

    const data = await res.json();
    if (data.success) {
      form.reset();
      document.getElementById('photo-preview').classList.add('hidden');
      closeModal('new-report-modal');

      if (currentUser) {
        currentUser.civic_points = (currentUser.civic_points || 100) + 20;
        localStorage.setItem('fms_current_user', JSON.stringify(currentUser));
        updateUserInterfaceHeader();
      }

      await fetchReports();
      selectedReportId = data.id;
      renderReportList();
      renderSelectedReportDetail();
      showNotificationToast(data.message || 'Report submitted successfully (+20 Civic Karma Points)!');
    } else {
      alert(data.error || 'Failed to submit report');
    }
  } catch (err) {
    console.error(err);
    alert('Error submitting report.');
  } finally {
    btn.disabled = false;
    btn.innerHTML = 'Submit Problem';
  }
}

function fillSamplePotholeDemo() {
  document.getElementById('report-title-input').value = "Large pothole on Station Road near Junction Gate 2";
  document.getElementById('report-category-select').value = "pothole";
  document.getElementById('report-street-input').value = "Station Road, Dholi Pyau";
  document.getElementById('report-ward-input').value = "Station Area, Ward 12, Mathura";
  document.getElementById('report-desc-input').value = "Deep asphalt crater roughly 2.5m wide right on the main approach road. Water accumulates during rain causing dangerous skidding for two-wheelers and autos.";
  document.getElementById('report-name-input').value = currentUser ? currentUser.name : "Rohan Deshmukh";
  setPickerCoordinates(27.4801, 77.6738);
  if (pickerMap && pickerMarker) {
    pickerMarker.setLatLng([27.4801, 77.6738]);
    pickerMap.setView([27.4801, 77.6738], 16);
  }
}

async function resetDemoData() {
  if (!confirm('Reset all reports and accounts back to pristine demo state?')) return;
  try {
    const res = await fetch('/api/reset-demo', { method: 'POST' });
    const data = await res.json();
    if (data.success) {
      await fetchReports();
      selectedReportId = allReports[0]?.id || 1;
      renderReportList();
      renderSelectedReportDetail();
      showNotificationToast('Demo data re-seeded successfully!');
    }
  } catch (err) {
    console.error(err);
  }
}

function closeModal(id) {
  const el = document.getElementById(id);
  if (el) el.classList.add('hidden');
}

function openModal(id) {
  const el = document.getElementById(id);
  if (el) el.classList.remove('hidden');
}

// ---------------- SPEECH-TO-TEXT VOICE REPORTING (STANDOUT FEATURE) ----------------
let recognitionInstance = null;
let isRecordingSpeech = false;

function toggleVoiceSpeechRecognition() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    alert("Speech recognition is not supported in this browser. Please use Google Chrome or Microsoft Edge on your phone or PC.");
    return;
  }

  const voiceBtn = document.getElementById('btn-voice-report');
  const descInput = document.getElementById('report-desc-input');

  if (isRecordingSpeech && recognitionInstance) {
    recognitionInstance.stop();
    isRecordingSpeech = false;
    if (voiceBtn) {
      voiceBtn.innerHTML = `<i class="fa-solid fa-microphone text-emerald-600"></i><span>Voice Type</span>`;
      voiceBtn.className = "text-xs text-emerald-700 bg-emerald-50 hover:bg-emerald-100 px-2 py-0.5 rounded border border-emerald-200 flex items-center gap-1 transition shadow-xs";
    }
    return;
  }

  try {
    recognitionInstance = new SpeechRecognition();
    recognitionInstance.lang = 'en-IN'; // Recognizes Indian English & Hinglish
    recognitionInstance.continuous = false;
    recognitionInstance.interimResults = true;

    recognitionInstance.onstart = () => {
      isRecordingSpeech = true;
      if (voiceBtn) {
        voiceBtn.innerHTML = `<i class="fa-solid fa-circle-dot text-rose-600 animate-pulse"></i><span>Listening...</span>`;
        voiceBtn.className = "text-xs text-rose-700 bg-rose-50 border border-rose-300 px-2 py-0.5 rounded flex items-center gap-1 transition shadow-xs";
      }
    };

    recognitionInstance.onresult = (event) => {
      let transcript = '';
      for (let i = event.resultIndex; i < event.results.length; ++i) {
        transcript += event.results[i][0].transcript;
      }
      if (descInput) {
        const existing = descInput.value.trim();
        descInput.value = existing ? `${existing} ${transcript}` : transcript;
      }
    };

    recognitionInstance.onerror = (event) => {
      console.warn('Speech recognition status:', event.error);
      isRecordingSpeech = false;
      if (voiceBtn) {
        voiceBtn.innerHTML = `<i class="fa-solid fa-microphone text-emerald-600"></i><span>Voice Type</span>`;
        voiceBtn.className = "text-xs text-emerald-700 bg-emerald-50 hover:bg-emerald-100 px-2 py-0.5 rounded border border-emerald-200 flex items-center gap-1 transition shadow-xs";
      }
    };

    recognitionInstance.onend = () => {
      isRecordingSpeech = false;
      if (voiceBtn) {
        voiceBtn.innerHTML = `<i class="fa-solid fa-microphone text-emerald-600"></i><span>Voice Type</span>`;
        voiceBtn.className = "text-xs text-emerald-700 bg-emerald-50 hover:bg-emerald-100 px-2 py-0.5 rounded border border-emerald-200 flex items-center gap-1 transition shadow-xs";
      }
    };

    recognitionInstance.start();
  } catch (err) {
    console.error('Error starting speech recognition:', err);
    isRecordingSpeech = false;
  }
}
