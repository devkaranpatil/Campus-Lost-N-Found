/**
 * Campus Lost & Found - Frontend Product Engine & Router
 * Modern design standards with Light/Dark mode support and explicit Logout redirect
 */

document.addEventListener('DOMContentLoaded', () => {
  initRouter();
  initBrowseFilters();
  initFormUploads();
  initMapPins();
  initThemeAndLanguage();
  initChatSystem();
  initAdminActions();
  restoreThemePreference();
});

// --- Application Master Data State ---
const appState = {
  currentView: 'landing-page',
  theme: localStorage.getItem('campus_theme') || 'dark',
  viewMode: 'grid',
  activeItem: null,
  currentUser: JSON.parse(localStorage.getItem('campus_user_session')) || { name: 'Alex Mercer', email: 'alex@campus.edu' },
  items: [
    {
      id: 'LNF-9021',
      name: 'Sony WH-1000XM4 Wireless Headphones',
      category: 'electronics',
      location: 'Main Library (Floor 2 Desk)',
      storageLocation: 'Library Campus Security Office Room 104',
      date: '2026-08-04',
      status: 'Found',
      reward: '$20 offered',
      reporter: 'Sarah Jenkins (CS Dept)',
      image: 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=800&q=80',
      description: 'Found on table 12 near window. Includes black hardshell case and USB-C audio adapter.',
      similarity: 95
    },
    {
      id: 'LNF-9020',
      name: 'Navy Blue Hydroflask Water Bottle (32oz)',
      category: 'other',
      location: 'Gym Complex (Locker Room A)',
      storageLocation: 'Gym Front Desk Lost Bin',
      date: '2026-08-03',
      status: 'Found',
      reward: 'None',
      reporter: 'David Chen (Bio Eng)',
      image: 'https://images.unsplash.com/photo-1602143407151-7111542de6e8?w=800&q=80',
      description: 'Navy blue stainless steel bottle with university logo stickers. Minor scratch at bottom base.',
      similarity: 91
    },
    {
      id: 'LNF-9019',
      name: 'Apple MacBook Pro Charger 85W',
      category: 'electronics',
      location: 'Student Union Cafeteria',
      storageLocation: 'Student Life Office',
      date: '2026-08-02',
      status: 'Lost',
      reward: '$15 reward',
      reporter: 'Alex Mercer (You)',
      image: 'https://images.unsplash.com/photo-1583863788434-e58a36330cf0?w=800&q=80',
      description: 'White USB-C power adapter with MagSafe 3 braided cable left plugged in near booth 4.',
      similarity: 88
    },
    {
      id: 'LNF-9018',
      name: 'Dorm Keyring with Brass Keys & Totoro Plush',
      category: 'keys',
      location: 'Science Quad Bench',
      storageLocation: 'Campus Security H.Q.',
      date: '2026-08-01',
      status: 'Found',
      reward: 'None',
      reporter: 'Campus Guard Marcus',
      image: 'https://images.unsplash.com/photo-1582142407894-ec85a1260aee?w=800&q=80',
      description: 'Set of 3 keys on a silver ring with a soft plush Totoro keychain attachment.',
      similarity: 76
    }
  ]
};

// --- View Router & Navigation Engine ---
function initRouter() {
  const links = document.querySelectorAll('[data-target-page]');

  links.forEach(link => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      const pageId = link.getAttribute('data-target-page');
      navigateTo(pageId);
    });
  });

  // Top search bar listener
  const topSearch = document.getElementById('top-search-bar');
  if (topSearch) {
    topSearch.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') {
        navigateTo('browse-page');
        const browseInput = document.getElementById('browse-search-input');
        if (browseInput) {
          browseInput.value = topSearch.value;
          browseInput.dispatchEvent(new Event('input'));
        }
      }
    });
  }
}

window.navigateTo = (pageId) => {
  const targetPage = document.getElementById(pageId);
  if (!targetPage) return;

  appState.currentView = pageId;

  // Hide all 16 page views
  document.querySelectorAll('.page-view').forEach(pg => {
    pg.classList.remove('active');
  });

  // Show target page view
  targetPage.classList.add('active');

  // Update navigation highlighting on sidebar
  document.querySelectorAll('[data-target-page]').forEach(link => {
    const isCurrent = link.getAttribute('data-target-page') === pageId;
    if (isCurrent && link.classList.contains('nav-item')) {
      link.classList.add('bg-surface-secondary', 'text-accent-primary', 'font-bold');
      link.classList.remove('text-muted');
    } else if (link.classList.contains('nav-item')) {
      link.classList.remove('bg-surface-secondary', 'text-accent-primary', 'font-bold');
      link.classList.add('text-muted');
    }
  });

  // Handle topbar & sidebar visibility based on page (hide sidebar on landing, login, signup)
  const appHeader = document.getElementById('main-app-header');
  const appSidebar = document.getElementById('main-app-sidebar');
  const mainContent = document.getElementById('app-main-content');

  const fullScreenPages = ['landing-page', 'login-page', 'signup-page'];
  if (fullScreenPages.includes(pageId)) {
    if (appHeader) appHeader.classList.add('hidden');
    if (appSidebar) appSidebar.classList.add('hidden');
    if (mainContent) mainContent.style.marginLeft = '0';
  } else {
    if (appHeader) appHeader.classList.remove('hidden');
    if (appSidebar) appSidebar.classList.remove('hidden');
    if (mainContent) mainContent.style.marginLeft = '';
  }

  // Scroll smoothly to top
  window.scrollTo({ top: 0, behavior: 'smooth' });
};

// --- LOGOUT ENGINE: LANDS ON FIRST LANDING PAGE ---
window.handleLogout = () => {
  // Clear user auth state / session
  appState.currentUser = null;
  localStorage.removeItem('campus_user_session');

  // Notify user with feedback toast
  showToast('Logged out successfully. Returned to Home Page.', 'info');

  // Navigate explicitly to First Landing Page
  navigateTo('landing-page');
};

// --- Browse Page Filtering & View Switching ---
function initBrowseFilters() {
  const searchInput = document.getElementById('browse-search-input');
  const catFilter = document.getElementById('browse-cat-filter');
  const statusFilter = document.getElementById('browse-status-filter');
  const gridToggleBtn = document.getElementById('btn-view-grid');
  const listToggleBtn = document.getElementById('btn-view-list');

  const refreshBrowseList = () => {
    const q = searchInput ? searchInput.value.toLowerCase().trim() : '';
    const cat = catFilter ? catFilter.value : 'all';
    const st = statusFilter ? statusFilter.value : 'all';

    const filtered = appState.items.filter(item => {
      const matchQ = item.name.toLowerCase().includes(q) || item.location.toLowerCase().includes(q) || item.description.toLowerCase().includes(q);
      const matchCat = cat === 'all' || item.category === cat;
      const matchSt = st === 'all' || item.status.toLowerCase() === st.toLowerCase();
      return matchQ && matchCat && matchSt;
    });

    renderBrowseItems(filtered);
  };

  if (searchInput) searchInput.addEventListener('input', refreshBrowseList);
  if (catFilter) catFilter.addEventListener('change', refreshBrowseList);
  if (statusFilter) statusFilter.addEventListener('change', refreshBrowseList);

  if (gridToggleBtn && listToggleBtn) {
    gridToggleBtn.addEventListener('click', () => {
      appState.viewMode = 'grid';
      gridToggleBtn.classList.add('bg-surface-secondary', 'text-accent-primary');
      listToggleBtn.classList.remove('bg-surface-secondary', 'text-accent-primary');
      refreshBrowseList();
    });

    listToggleBtn.addEventListener('click', () => {
      appState.viewMode = 'list';
      listToggleBtn.classList.add('bg-surface-secondary', 'text-accent-primary');
      gridToggleBtn.classList.remove('bg-surface-secondary', 'text-accent-primary');
      refreshBrowseList();
    });
  }

  renderBrowseItems(appState.items);
}

function renderBrowseItems(items) {
  const container = document.getElementById('browse-items-container');
  if (!container) return;

  if (items.length === 0) {
    container.innerHTML = `
      <div class="col-span-full py-16 text-center surface-card p-8">
        <span class="material-symbols-outlined text-4xl text-muted mb-2">search_off</span>
        <h4 class="text-base font-bold text-main">No matching items found</h4>
        <p class="text-xs text-muted mt-1">Try resetting filters or searching with different keywords.</p>
      </div>
    `;
    return;
  }

  if (appState.viewMode === 'grid') {
    container.className = 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6';
    container.innerHTML = items.map(item => `
      <div class="surface-card surface-card-hover overflow-hidden flex flex-col justify-between cursor-pointer" onclick="openItemDetails('${item.id}')">
        <div class="h-48 bg-[#1a1c1c] relative flex items-center justify-center border-b border-subtle">
          ${item.image 
            ? `<img src="${item.image}" class="w-full h-full object-cover" />`
            : `<span class="material-symbols-outlined text-5xl text-muted opacity-40">local_mall</span>`
          }
          <span class="absolute top-3 left-3 badge-status ${item.status === 'Found' ? 'badge-found' : 'badge-lost'}">
            ${item.status}
          </span>
          <span class="absolute top-3 right-3 font-mono text-[10px] bg-black/60 backdrop-blur-md px-2 py-0.5 rounded text-white border border-white/10">
            ${item.id}
          </span>
        </div>
        <div class="p-5 flex-1 flex flex-col justify-between space-y-4">
          <div>
            <h4 class="font-bold text-sm text-main leading-snug hover:text-accent-primary transition-colors">${item.name}</h4>
            <p class="text-xs text-muted line-clamp-2 mt-1">${item.description}</p>
          </div>
          <div class="pt-3 border-t border-subtle flex items-center justify-between text-xs text-muted">
            <span class="flex items-center gap-1"><span class="material-symbols-outlined text-xs text-accent-primary">location_on</span>${item.location}</span>
            <button class="btn-primary text-[11px] py-1 px-3" onclick="event.stopPropagation(); openItemDetails('${item.id}')">View Details</button>
          </div>
        </div>
      </div>
    `).join('');
  } else {
    container.className = 'flex flex-col gap-3';
    container.innerHTML = items.map(item => `
      <div class="surface-card surface-card-hover p-4 flex flex-col sm:flex-row items-center justify-between gap-4 cursor-pointer" onclick="openItemDetails('${item.id}')">
        <div class="flex items-center gap-4 w-full sm:w-auto">
          <div class="w-16 h-16 rounded-lg bg-[#1a1c1c] overflow-hidden shrink-0 flex items-center justify-center border border-subtle">
            ${item.image ? `<img src="${item.image}" class="w-full h-full object-cover"/>` : `<span class="material-symbols-outlined text-2xl text-muted">local_mall</span>`}
          </div>
          <div>
            <div class="flex items-center gap-2">
              <span class="badge-status ${item.status === 'Found' ? 'badge-found' : 'badge-lost'}">${item.status}</span>
              <h4 class="font-bold text-sm text-main">${item.name}</h4>
            </div>
            <p class="text-xs text-muted mt-1 flex items-center gap-2">
              <span>📍 ${item.location}</span> • <span>📅 ${item.date}</span>
            </p>
          </div>
        </div>
        <button class="btn-primary text-xs py-2 px-4 w-full sm:w-auto" onclick="event.stopPropagation(); openItemDetails('${item.id}')">View Details →</button>
      </div>
    `).join('');
  }
}

// --- Item Details Navigation ---
window.openItemDetails = (itemId) => {
  const item = appState.items.find(i => i.id === itemId) || appState.items[0];
  appState.activeItem = item;

  const titleEl = document.getElementById('details-title');
  const imgEl = document.getElementById('details-img');
  const statusEl = document.getElementById('details-status');
  const locEl = document.getElementById('details-location');
  const dateEl = document.getElementById('details-date');
  const descEl = document.getElementById('details-desc');
  const reporterEl = document.getElementById('details-reporter');

  if (titleEl) titleEl.textContent = item.name;
  if (imgEl && item.image) imgEl.src = item.image;
  if (statusEl) {
    statusEl.textContent = item.status;
    statusEl.className = `absolute top-3 left-3 badge-status ${item.status === 'Found' ? 'badge-found' : 'badge-lost'}`;
  }
  if (locEl) locEl.textContent = item.location;
  if (dateEl) dateEl.textContent = item.date;
  if (descEl) descEl.textContent = item.description;
  if (reporterEl) reporterEl.textContent = item.reporter;

  navigateTo('item-details-page');
};

// --- Form Upload Handling & Duplicate Detection Alert ---
function initFormUploads() {
  const lostNameInput = document.getElementById('report-lost-name');

  if (lostNameInput) {
    lostNameInput.addEventListener('input', (e) => {
      const q = e.target.value.toLowerCase();
      const dupAlert = document.getElementById('duplicate-detect-alert');

      if (q.length > 3 && (q.includes('headphones') || q.includes('sony') || q.includes('hydroflask') || q.includes('macbook'))) {
        if (dupAlert) dupAlert.classList.remove('hidden');
      } else {
        if (dupAlert) dupAlert.classList.add('hidden');
      }
    });
  }
}

// --- Interactive Map Pins ---
function initMapPins() {
  const pins = document.querySelectorAll('.map-pin-hotspot');
  const infoCard = document.getElementById('map-pin-info');

  pins.forEach(pin => {
    pin.addEventListener('click', () => {
      const loc = pin.getAttribute('data-name') || 'Campus Building';
      const count = pin.getAttribute('data-count') || '3';

      if (infoCard) {
        infoCard.innerHTML = `
          <div class="surface-card p-4 border border-accent-primary/40 flex items-center justify-between">
            <div>
              <h4 class="font-bold text-accent-primary text-xs">📍 ${loc}</h4>
              <p class="text-[11px] text-muted">${count} active lost & found items logged here.</p>
            </div>
            <button class="btn-primary text-xs py-1.5 px-3" onclick="navigateTo('browse-page')">Inspect Location Logs</button>
          </div>
        `;
      }
    });
  });
}

// --- Theme Switcher Logic ---
function initThemeAndLanguage() {
  const themeBtns = document.querySelectorAll('.theme-switcher');
  themeBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const isDark = document.documentElement.classList.contains('dark');
      if (isDark) {
        document.documentElement.classList.remove('dark');
        document.documentElement.classList.add('light');
        document.documentElement.setAttribute('data-theme', 'light');
        appState.theme = 'light';
        localStorage.setItem('campus_theme', 'light');
        updateThemeIcons('light_mode');
        showToast('Light Theme activated', 'info');
      } else {
        document.documentElement.classList.remove('light');
        document.documentElement.classList.add('dark');
        document.documentElement.setAttribute('data-theme', 'dark');
        appState.theme = 'dark';
        localStorage.setItem('campus_theme', 'dark');
        updateThemeIcons('dark_mode');
        showToast('Dark Obsidian Theme activated', 'info');
      }
    });
  });
}

function restoreThemePreference() {
  const savedTheme = localStorage.getItem('campus_theme') || 'dark';
  if (savedTheme === 'light') {
    document.documentElement.classList.remove('dark');
    document.documentElement.classList.add('light');
    document.documentElement.setAttribute('data-theme', 'light');
    updateThemeIcons('light_mode');
  } else {
    document.documentElement.classList.remove('light');
    document.documentElement.classList.add('dark');
    document.documentElement.setAttribute('data-theme', 'dark');
    updateThemeIcons('dark_mode');
  }
}

function updateThemeIcons(iconName) {
  document.querySelectorAll('.theme-icon').forEach(icon => {
    icon.textContent = iconName;
  });
}

// --- Student Chat System ---
function initChatSystem() {
  const sendBtn = document.getElementById('chat-send-btn');
  const chatInput = document.getElementById('chat-input');
  const messagesBox = document.getElementById('chat-messages-box');

  if (sendBtn && chatInput && messagesBox) {
    sendBtn.addEventListener('click', () => {
      const txt = chatInput.value.trim();
      if (!txt) return;

      const userBubble = document.createElement('div');
      userBubble.className = 'flex justify-end';
      userBubble.innerHTML = `
        <div class="bg-accent-primary text-[#222831] p-3 rounded-xl max-w-xs text-xs font-medium shadow-md">
          ${txt}
          <div class="text-[9px] opacity-70 text-right mt-1 font-mono">${new Date().toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</div>
        </div>
      `;
      messagesBox.appendChild(userBubble);
      chatInput.value = '';
      messagesBox.scrollTop = messagesBox.scrollHeight;

      // Simulated automated reply from finder
      setTimeout(() => {
        const replyBubble = document.createElement('div');
        replyBubble.className = 'flex justify-start';
        replyBubble.innerHTML = `
          <div class="surface-card text-main border border-subtle p-3 rounded-xl max-w-xs text-xs">
            Hi! Thanks for reaching out. Please verify your student ID and we can meet at the Security Desk.
            <div class="text-[9px] text-muted mt-1 font-mono">Just now</div>
          </div>
        `;
        messagesBox.appendChild(replyBubble);
        messagesBox.scrollTop = messagesBox.scrollHeight;
      }, 1000);
    });
  }
}

// --- Admin Actions ---
function initAdminActions() {
  window.adminAction = (action, reportId) => {
    showToast(`Claim ${reportId} ${action}d successfully.`, action === 'Approve' ? 'success' : 'info');
  };
}

// --- Toast System ---
window.showToast = (msg, type = 'info') => {
  let shelf = document.getElementById('toast-shelf');
  if (!shelf) {
    shelf = document.createElement('div');
    shelf.id = 'toast-shelf';
    document.body.appendChild(shelf);
  }

  const toast = document.createElement('div');
  toast.className = 'toast-msg';
  toast.innerHTML = `
    <span class="material-symbols-outlined text-accent-primary">
      ${type === 'success' ? 'check_circle' : type === 'error' ? 'error' : 'info'}
    </span>
    <span>${msg}</span>
  `;

  shelf.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateX(100%)';
    toast.style.transition = 'all 0.3s ease';
    setTimeout(() => toast.remove(), 300);
  }, 3500);
};

// --- QR Verification Modal ---
window.openQrModal = () => {
  const modal = document.getElementById('qr-modal');
  if (modal) modal.classList.remove('hidden');
};
window.closeQrModal = () => {
  const modal = document.getElementById('qr-modal');
  if (modal) modal.classList.add('hidden');
};
