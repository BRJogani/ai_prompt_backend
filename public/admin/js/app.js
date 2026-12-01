import { authState, api } from './api.js';
import { toast } from './toast.js';
import { escapeHtml } from './utils.js';
import { renderLogin } from './views/login.js';
import { renderDashboard } from './views/dashboard.js';
import { renderPrompts } from './views/prompts.js';
import { renderTopPinned } from './views/topPinned.js';
import { renderCategories } from './views/categories.js';
import { renderAiTools } from './views/aiTools.js';
import { renderAppConfig } from './views/appConfig.js';
import { renderAdConfig } from './views/adConfig.js';
import { renderAuditLogs } from './views/auditLogs.js';
import { renderReports } from './views/reports.js';
import { renderAdminUsers } from './views/adminUsers.js';
import { renderPromptEditor } from './views/promptEditor.js';
import { renderPurchases } from './views/purchases.js';
import { renderNotifications } from './views/notifications.js';
import { renderAppUsers } from './views/appUsers.js';

const ROLE_VIEWS = {
  SUPER_ADMIN: null, // All views allowed
  CONTENT_ADMIN: new Set([
    'dashboard', 'prompts', 'top-pinned', 'prompt-editor', 'categories', 'ai-tools', 'app-users', 'notifications', 'reports', 'audit-logs',
  ]),
  EDITOR: new Set([
    'prompts', 'prompt-editor', 'categories', 'ai-tools',
  ]),
  ANALYTICS: new Set([
    'dashboard', 'app-users', 'notifications', 'reports', 'audit-logs',
  ]),
};

class AdminApp {
  constructor() {
    this.currentView = 'dashboard';
    this.currentOptions = {};
    this.root = document.getElementById('app-root');
    this.init();
  }

  canAccess(viewName) {
    const role = authState.admin?.role || 'SUPER_ADMIN';
    const allowed = ROLE_VIEWS[role];
    return !allowed || allowed.has(viewName);
  }

  getDefaultView() {
    const role = authState.admin?.role || 'SUPER_ADMIN';
    return role === 'EDITOR' ? 'prompts' : 'dashboard';
  }

  parseHash() {
    const raw = (window.location.hash || '').replace(/^#/, '');
    if (!raw) return null;
    const [view, qs] = raw.split('?');
    const options = {};
    if (qs) {
      new URLSearchParams(qs).forEach((val, key) => {
        options[key] = val;
      });
    }
    return { view, options };
  }

  syncHash(viewName, options = {}) {
    const params = new URLSearchParams();
    const id = options.id || options.promptId;
    if (id) params.set('id', id);
    if (options.returnTo) params.set('returnTo', options.returnTo);
    const qs = params.toString();
    const targetHash = `#${viewName}${qs ? `?${qs}` : ''}`;
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    }
  }

  async init() {
    window.addEventListener('auth:unauthorized', () => {
      this.render();
    });

    window.addEventListener('hashchange', () => {
      if (!this.isAuthenticated()) return;
      const parsed = this.parseHash();
      if (!parsed) return;
      const nextView = this.canAccess(parsed.view) ? parsed.view : this.getDefaultView();
      if (nextView !== this.currentView || JSON.stringify(parsed.options) !== JSON.stringify(this.currentOptions)) {
        this.navigate(nextView, parsed.options, false);
      }
    });

    // Check if token exists
    const token = localStorage.getItem('admin_token');
    if (token) {
      try {
        const meRes = await api.getMe();
        if (meRes && meRes.data) {
          authState.admin = meRes.data;
        }
      } catch (err) {
        authState.clear();
      }
    }

    const parsed = this.parseHash();
    if (parsed && parsed.view && this.canAccess(parsed.view)) {
      this.currentView = parsed.view;
      this.currentOptions = parsed.options;
    } else {
      this.currentView = this.getDefaultView();
    }

    this.render();
  }

  isAuthenticated() {
    return !!localStorage.getItem('admin_token');
  }

  navigate(viewName, options = {}, updateHash = true) {
    const safeView = this.canAccess(viewName) ? viewName : this.getDefaultView();
    this.currentView = safeView;
    this.currentOptions = options;
    if (updateHash) this.syncHash(safeView, options);
    this.renderMainContent(options);

    // Update active nav link (treat prompt-editor as prompts)
    const activeNav = safeView === 'prompt-editor' ? 'prompts' : safeView;
    document.querySelectorAll('.nav-item').forEach((item) => {
      if (item.getAttribute('data-view') === activeNav) {
        item.classList.add('active');
      } else {
        item.classList.remove('active');
      }
    });

    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  render() {
    if (!this.isAuthenticated()) {
      renderLogin(this.root, () => {
        this.render();
      });
      return;
    }

    const admin = authState.admin || { name: 'Super Admin', email: 'admin@example.com', role: 'SUPER_ADMIN' };

    // Generate initials (e.g., "Asad Waseem" -> "AS", "Super Admin" -> "SA")
    const getInitials = (name) => {
      if (!name) return 'AS';
      const parts = name.trim().split(/\s+/);
      if (parts.length >= 2) {
        return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
      }
      return name.slice(0, 2).toUpperCase();
    };
    const initials = getInitials(admin.name);

    this.root.innerHTML = `
      <div id="app-layout">
        <!-- Floating Narrow Cyber-Slate Sidebar Drawer -->
        <aside class="sidebar">
          <!-- Expanded Header -->
          <div class="sidebar-header-expanded">
            <div class="sidebar-brand">
              <div class="logo-badge">
                <i data-lucide="sparkles" style="width: 20px; height: 20px;"></i>
              </div>
              <div class="logo-text-group">
                <div class="logo-title">Prompt Admin</div>
                <div class="logo-subtitle">Control Center</div>
              </div>
            </div>
            <button id="drawer-collapse-btn" class="drawer-icon-btn" title="Collapse sidebar" aria-label="Collapse sidebar">
              <i data-lucide="chevrons-left" style="width: 18px; height: 18px;"></i>
            </button>
          </div>

          <!-- Collapsed Header -->
          <div class="sidebar-header-collapsed">
            <div class="logo-badge" title="Prompt Admin &bull; Control Center">
              <i data-lucide="sparkles" style="width: 20px; height: 20px;"></i>
            </div>
            <button id="drawer-expand-btn" class="drawer-icon-btn" title="Expand sidebar" aria-label="Expand sidebar">
              <i data-lucide="chevrons-right" style="width: 18px; height: 18px;"></i>
            </button>
          </div>

          <!-- Navigation Links -->
          <nav class="sidebar-nav" aria-label="Main navigation">
            <a class="nav-item ${this.currentView === 'dashboard' ? 'active' : ''}" data-view="dashboard" data-tooltip="Dashboard" title="Dashboard">
              <i data-lucide="layout-dashboard" style="width: 18px; height: 18px;"></i>
              <span class="nav-label">Dashboard</span>
            </a>

            <div class="nav-group" data-group="content">
              <span class="nav-section-title">Content</span>
              <a class="nav-item ${this.currentView === 'prompts' || this.currentView === 'prompt-editor' ? 'active' : ''}" data-view="prompts" data-tooltip="Prompts" title="Prompts">
                <i data-lucide="file-text" style="width: 18px; height: 18px;"></i>
                <span class="nav-label">Prompts</span>
              </a>
              <a class="nav-item ${this.currentView === 'top-pinned' ? 'active' : ''}" data-view="top-pinned" data-tooltip="Top Pinned" title="Top Pinned Showcase">
                <i data-lucide="pin" style="width: 18px; height: 18px;"></i>
                <span class="nav-label">Top Pinned</span>
              </a>
              <a class="nav-item ${this.currentView === 'categories' ? 'active' : ''}" data-view="categories" data-tooltip="Categories" title="Categories">
                <i data-lucide="folder" style="width: 18px; height: 18px;"></i>
                <span class="nav-label">Categories</span>
              </a>
              <a class="nav-item ${this.currentView === 'ai-tools' ? 'active' : ''}" data-view="ai-tools" data-tooltip="AI Tools" title="AI Tools">
                <i data-lucide="cpu" style="width: 18px; height: 18px;"></i>
                <span class="nav-label">AI Tools</span>
              </a>
            </div>

            <div class="nav-group" data-group="growth">
              <span class="nav-section-title">App &amp; Growth</span>
              <a class="nav-item ${this.currentView === 'ad-config' ? 'active' : ''}" data-view="ad-config" data-tooltip="Ad Config" title="Ad Config">
                <i data-lucide="megaphone" style="width: 18px; height: 18px;"></i>
                <span class="nav-label">Ad Config</span>
              </a>
              <a class="nav-item ${this.currentView === 'purchases' ? 'active' : ''}" data-view="purchases" data-tooltip="Purchases" title="Purchases">
                <i data-lucide="crown" style="width: 18px; height: 18px;"></i>
                <span class="nav-label">Purchases</span>
                <span class="nav-badge badge-iap">IAP</span>
              </a>
              <a class="nav-item ${this.currentView === 'notifications' ? 'active' : ''}" data-view="notifications" data-tooltip="Notifications" title="Push Notifications">
                <i data-lucide="bell-ring" style="width: 18px; height: 18px;"></i>
                <span class="nav-label">Notifications</span>
              </a>
              <a class="nav-item ${this.currentView === 'app-users' ? 'active' : ''}" data-view="app-users" data-tooltip="App Users" title="App Users">
                <i data-lucide="smartphone" style="width: 18px; height: 18px;"></i>
                <span class="nav-label">App Users</span>
              </a>
            </div>

            <div class="nav-group" data-group="system">
              <span class="nav-section-title">System</span>
              <a class="nav-item ${this.currentView === 'reports' ? 'active' : ''}" data-view="reports" data-tooltip="Reports" title="Reports">
                <i data-lucide="flag" style="width: 18px; height: 18px;"></i>
                <span class="nav-label">Reports</span>
                <span class="nav-badge reports-badge" style="display: none;"></span>
                <span class="nav-corner-badge reports-corner-badge" style="display: none;"></span>
              </a>
              <a class="nav-item ${this.currentView === 'app-config' ? 'active' : ''}" data-view="app-config" data-tooltip="Settings" title="Settings">
                <i data-lucide="sliders-horizontal" style="width: 18px; height: 18px;"></i>
                <span class="nav-label">Settings</span>
              </a>
              <a class="nav-item ${this.currentView === 'admin-users' ? 'active' : ''}" data-view="admin-users" data-tooltip="Users" title="Admin Users">
                <i data-lucide="users" style="width: 18px; height: 18px;"></i>
                <span class="nav-label">Users</span>
              </a>
              <a class="nav-item ${this.currentView === 'audit-logs' ? 'active' : ''}" data-view="audit-logs" data-tooltip="Audit Trail" title="Audit Trail">
                <i data-lucide="shield-check" style="width: 18px; height: 18px;"></i>
                <span class="nav-label">Audit Trail</span>
              </a>
            </div>
          </nav>

          <!-- Expanded Footer Profile -->
          <div class="sidebar-footer-expanded">
            <div class="drawer-user-card">
              <div class="drawer-avatar">${initials}</div>
              <div class="drawer-user-info">
                <span class="drawer-user-name" title="${escapeHtml(admin.name || 'Admin')}">${escapeHtml(admin.name || 'Admin')}</span>
                <span class="drawer-user-role">${escapeHtml(admin.role || 'Admin')}</span>
              </div>
            </div>
            <button class="drawer-logout-btn" id="logout-btn" title="Sign Out" aria-label="Sign Out">
              <i data-lucide="log-out" style="width: 16px; height: 16px;"></i>
            </button>
          </div>

          <!-- Collapsed Footer Profile -->
          <div class="sidebar-footer-collapsed">
            <div class="drawer-avatar drawer-avatar-collapsed" id="collapsed-avatar-btn" title="Sign Out (${admin.name || 'Admin'})">
              ${initials}
            </div>
          </div>
        </aside>

        <!-- Main Viewport -->
        <div class="main-wrapper">
          <div id="mobile-sidebar-backdrop" class="mobile-sidebar-backdrop"></div>
          <header class="top-nav">
            <div style="display: flex; align-items: center; gap: 14px;">
              <button id="sidebar-toggle-btn" class="sidebar-toggle-btn" title="Toggle navigation drawer" aria-label="Toggle navigation drawer">
                <i data-lucide="menu" style="width: 19px; height: 19px;"></i>
              </button>
              <div style="font-size: 0.85rem; color: var(--text-secondary);">
                Viral AI Photo Prompt &bull; <span style="color: var(--primary); font-weight: 600;">Control Panel</span>
              </div>
            </div>

            <div class="nav-actions">
              <div class="system-status-pill" id="system-health-pill" title="API & PostgreSQL health">
                <span class="status-dot" id="system-health-dot"></span>
                <span id="system-health-text">Checking API...</span>
              </div>

              <a href="/api/docs" target="_blank" class="btn btn-secondary btn-sm" id="top-nav-api-docs">
                <i data-lucide="book-open" style="width: 14px; height: 14px;"></i> API Docs
              </a>
            </div>
          </header>

          <main class="content-container" id="main-content"></main>
        </div>
      </div>
    `;

    if (window.lucide) window.lucide.createIcons();

    // Universal Sidebar / Drawer Toggle for all screen sizes
    const appLayout = this.root.querySelector('#app-layout');
    const sidebar = this.root.querySelector('.sidebar');
    const mobileBackdrop = this.root.querySelector('#mobile-sidebar-backdrop');
    const toggleBtn = this.root.querySelector('#sidebar-toggle-btn');
    const collapseBtn = this.root.querySelector('#drawer-collapse-btn');
    const expandBtn = this.root.querySelector('#drawer-expand-btn');
    const collapsedAvatarBtn = this.root.querySelector('#collapsed-avatar-btn');

    // Desktop: default to narrow collapsed state unless explicitly expanded ('false')
    const isDesktop = () => window.innerWidth >= 900;
    const storedPref = localStorage.getItem('admin_sidebar_collapsed');
    if (isDesktop() && storedPref !== 'false') {
      appLayout?.classList.add('sidebar-collapsed');
    }

    const setCollapsed = (collapsed) => {
      if (collapsed) {
        appLayout?.classList.add('sidebar-collapsed');
        localStorage.setItem('admin_sidebar_collapsed', 'true');
      } else {
        appLayout?.classList.remove('sidebar-collapsed');
        localStorage.setItem('admin_sidebar_collapsed', 'false');
      }
    };

    const toggleSidebar = () => {
      if (isDesktop()) {
        const willCollapse = !appLayout?.classList.contains('sidebar-collapsed');
        setCollapsed(willCollapse);
      } else {
        sidebar?.classList.toggle('mobile-open');
        mobileBackdrop?.classList.toggle('active');
      }
    };

    const closeMobileSidebar = () => {
      sidebar?.classList.remove('mobile-open');
      mobileBackdrop?.classList.remove('active');
    };

    toggleBtn?.addEventListener('click', (e) => {
      e.preventDefault();
      toggleSidebar();
    });

    collapseBtn?.addEventListener('click', (e) => {
      e.preventDefault();
      setCollapsed(true);
    });

    expandBtn?.addEventListener('click', (e) => {
      e.preventDefault();
      setCollapsed(false);
    });

    mobileBackdrop?.addEventListener('click', closeMobileSidebar);

    // Hide nav items not accessible by current role, and collapse empty groups
    this.root.querySelectorAll('.nav-item[data-view]').forEach((item) => {
      const view = item.getAttribute('data-view');
      if (view && !this.canAccess(view)) {
        item.style.display = 'none';
      }
    });
    this.root.querySelectorAll('.nav-group').forEach((group) => {
      const hasVisible = Array.from(group.querySelectorAll('.nav-item')).some((i) => i.style.display !== 'none');
      if (!hasVisible) group.style.display = 'none';
    });

    // Ensure currentView is allowed after login
    if (!this.canAccess(this.currentView)) {
      this.currentView = this.getDefaultView();
    }

    // Bind sidebar item clicks
    this.root.querySelectorAll('.nav-item').forEach((item) => {
      item.addEventListener('click', (e) => {
        e.preventDefault();
        closeMobileSidebar();
        const view = item.getAttribute('data-view');
        if (view) this.navigate(view);
      });
    });

    // Bind logout buttons
    const handleSignOut = () => {
      authState.clear();
      toast.info('Signed out successfully');
      this.render();
    };

    this.root.querySelector('#logout-btn')?.addEventListener('click', handleSignOut);
    collapsedAvatarBtn?.addEventListener('click', handleSignOut);

    // Live health status check
    this.refreshHealthStatus();

    // Fetch pending reports count to populate badge
    this.refreshPendingReportsBadge();

    // Render initial view
    this.renderMainContent(this.currentOptions);
  }

  refreshHealthStatus() {
    const dot = this.root.querySelector('#system-health-dot');
    const text = this.root.querySelector('#system-health-text');
    if (!dot || !text) return;

    api.getHealth().then((res) => {
      const d = res?.data;
      if (d?.database === 'up' && d?.status === 'ok') {
        dot.className = 'status-dot';
        text.textContent = `PostgreSQL • ${d.responseTimeMs ?? 0}ms`;
      } else {
        dot.className = 'status-dot status-degraded';
        text.textContent = 'API Degraded';
      }
    }).catch(() => {
      dot.className = 'status-dot status-down';
      text.textContent = 'API Offline';
    });
  }

  refreshPendingReportsBadge() {
    if (!this.canAccess('reports')) return;
    api.getReports({ status: 'PENDING', limit: 1 }).then((res) => {
      const count = res?.pagination?.total || 0;
      this.root.querySelectorAll('.reports-badge').forEach((b) => {
        b.textContent = count;
        b.style.display = count > 0 ? 'inline-flex' : 'none';
      });
      this.root.querySelectorAll('.reports-corner-badge').forEach((b) => {
        b.textContent = count;
        b.style.display = count > 0 ? 'flex' : 'none';
      });
    }).catch(() => {});
  }

  renderMainContent(options = {}) {
    const container = document.getElementById('main-content');
    if (!container) return;

    // Clean up view-level window scroll listeners on navigation
    if (window.__promptsScrollHandler) {
      window.removeEventListener('scroll', window.__promptsScrollHandler);
      window.__promptsScrollHandler = null;
    }
    if (window.__appUsersScrollHandler) {
      window.removeEventListener('scroll', window.__appUsersScrollHandler);
      window.__appUsersScrollHandler = null;
    }

    switch (this.currentView) {
      case 'dashboard':
        renderDashboard(container, this);
        break;
      case 'prompts':
        renderPrompts(container, this, options);
        break;
      case 'top-pinned':
        renderTopPinned(container, this);
        break;
      case 'prompt-editor':
        renderPromptEditor(container, this, options);
        break;
      case 'categories':
        renderCategories(container, options);
        break;
      case 'ai-tools':
        renderAiTools(container, options);
        break;
      case 'app-config':
        renderAppConfig(container, options);
        break;
      case 'ad-config':
        renderAdConfig(container, options);
        break;
      case 'purchases':
        renderPurchases(container, this);
        break;
      case 'notifications':
        renderNotifications(container, this);
        break;
      case 'app-users':
        renderAppUsers(container, this);
        break;
      case 'reports':
        renderReports(container, this);
        break;
      case 'admin-users':
        renderAdminUsers(container);
        break;
      case 'audit-logs':
        renderAuditLogs(container, options);
        break;
      default:
        renderDashboard(container, this);
    }
  }
}

// Boot application
window.addEventListener('DOMContentLoaded', () => {
  window.app = new AdminApp();
});
