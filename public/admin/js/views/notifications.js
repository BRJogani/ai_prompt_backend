import { api, authState } from '../api.js';
import { modal } from '../modal.js';
import { toast } from '../toast.js';
import { escapeHtml } from '../utils.js';

let opensChart = null;
let currentRange = '30d';

const SEGMENT_LABELS = {
  ALL: 'All Active Devices',
  FREE_USERS: 'Free Users Only',
  PRO_USERS: 'PRO Subscribers Only',
  INACTIVE_3D: 'Inactive 3+ Days (Win-Back)',
  INACTIVE_7D: 'Inactive 7+ Days (Re-engage)',
  ANDROID: 'Android Devices Only',
  IOS: 'iOS Devices Only',
};

function canManageNotifications() {
  const role = authState.admin?.role || '';
  return role === 'SUPER_ADMIN' || role === 'CONTENT_ADMIN';
}

function getStatusBadge(status) {
  switch (status) {
    case 'SENT': return '<span class="badge badge-success">SENT</span>';
    case 'SCHEDULED': return '<span class="badge badge-cyan">SCHEDULED</span>';
    case 'SENDING': return '<span class="badge badge-warning">SENDING</span>';
    case 'FAILED': return '<span class="badge badge-danger">FAILED</span>';
    default: return `<span class="badge badge-neutral">${escapeHtml(status || 'DRAFT')}</span>`;
  }
}

function getPromptCategoriesLabel(p) {
  if (Array.isArray(p?.categories) && p.categories.length) {
    return p.categories.map((c) => c.name).filter(Boolean).join(', ');
  }
  return p?.category?.name || 'Uncategorized';
}

export async function renderNotifications(container) {
  const canSend = canManageNotifications();

  container.innerHTML = `
    <div style="display: flex; flex-direction: column; gap: 20px;">
      <!-- Header -->
      <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 14px;">
        <div>
          <h1 class="view-title" style="display: flex; align-items: center; gap: 10px;">
            <i data-lucide="bell-ring" style="color: #818cf8; width: 22px; height: 22px;"></i>
            Push Notifications &amp; Retention Analytics
          </h1>
          <p class="view-subtitle">Send targeted campaigns, re-engage inactive users, and track notification app opens</p>
        </div>
        <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap;">
          <select id="notif-stats-range" class="input-select" style="width: auto; font-size: 0.82rem; padding: 6px 12px;">
            <option value="today" ${currentRange === 'today' ? 'selected' : ''}>Today</option>
            <option value="7d" ${currentRange === '7d' ? 'selected' : ''}>Last 7 Days</option>
            <option value="30d" ${currentRange === '30d' ? 'selected' : ''}>Last 30 Days</option>
            <option value="all_time" ${currentRange === 'all_time' ? 'selected' : ''}>All Time</option>
          </select>
          <button class="btn btn-secondary" id="btn-refresh-notifs">
            <i data-lucide="refresh-cw" style="width: 15px; height: 15px;"></i> Refresh
          </button>
          ${canSend ? `
            <button class="btn btn-primary" id="btn-open-compose-notif">
              <i data-lucide="send" style="width: 15px; height: 15px;"></i> Send Notification
            </button>
          ` : ''}
        </div>
      </div>

      <!-- Firebase Credentials Status Alert -->
      <div id="fcm-config-banner" style="display: none; background: rgba(245, 158, 11, 0.1); border: 1px solid rgba(245, 158, 11, 0.35); border-radius: var(--radius-md); padding: 14px 18px; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;">
        <div style="display: flex; align-items: center; gap: 12px;">
          <i data-lucide="alert-circle" style="color: #fbbf24; width: 20px; height: 20px; flex-shrink: 0;"></i>
          <div style="font-size: 0.84rem; color: #fde68a;">
            <strong>Firebase Service Account not configured yet.</strong> Add <code>FIREBASE_SERVICE_ACCOUNT_JSON</code> (or <code>FIREBASE_PROJECT_ID</code>, <code>FIREBASE_CLIENT_EMAIL</code>, <code>FIREBASE_PRIVATE_KEY</code>) to <code>backend/.env</code> to dispatch live push notifications. You can still schedule drafts and preview audiences.
          </div>
        </div>
      </div>

      <!-- Statistical KPI Cards -->
      <div class="stats-grid">
        <div class="stat-card">
          <div class="stat-header">
            <span class="stat-title">Reachable Devices</span>
            <div class="stat-icon" style="background: rgba(99, 102, 241, 0.15); color: #818cf8;"><i data-lucide="smartphone"></i></div>
          </div>
          <div class="stat-value" id="notif-kpi-tokens">--</div>
          <div class="stat-subtext" id="notif-kpi-tokens-sub">Android: -- &bull; iOS: -- &bull; Inactive 3d+: --</div>
        </div>

        <div class="stat-card">
          <div class="stat-header">
            <span class="stat-title">Delivered Notifications</span>
            <div class="stat-icon" style="background: rgba(6, 182, 212, 0.15); color: #22d3ee;"><i data-lucide="send"></i></div>
          </div>
          <div class="stat-value" id="notif-kpi-delivered">--</div>
          <div class="stat-subtext" id="notif-kpi-delivered-sub">-- campaigns &bull; -- delivery rate</div>
        </div>

        <div class="stat-card">
          <div class="stat-header">
            <span class="stat-title">App Opens via Notification</span>
            <div class="stat-icon" style="background: rgba(16, 185, 129, 0.15); color: #34d399;"><i data-lucide="mouse-pointer-click"></i></div>
          </div>
          <div class="stat-value" id="notif-kpi-opens">--</div>
          <div class="stat-subtext" id="notif-kpi-opens-sub">-- unique users &bull; -- open rate</div>
        </div>

        <div class="stat-card">
          <div class="stat-header">
            <span class="stat-title">Period Retention Impact</span>
            <div class="stat-icon" style="background: rgba(168, 85, 247, 0.15); color: #c084fc;"><i data-lucide="users"></i></div>
          </div>
          <div class="stat-value" id="notif-kpi-period-opens">--</div>
          <div class="stat-subtext" id="notif-kpi-period-sub">-- unique users opened in selected range</div>
        </div>
      </div>

      <!-- Overall All-Time Notification & Audience Summary Strip -->
      <div class="card" style="padding: 12px 18px; display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12px; background: rgba(30, 41, 59, 0.45);">
        <div id="notif-overall-summary" style="font-size: 0.82rem; color: #cbd5e1; display: flex; flex-wrap: wrap; gap: 14px; align-items: center;">
          <span>Loading overall statistics...</span>
        </div>
      </div>

      <!-- Opens Trend Chart & Segment Stats -->
      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); gap: 20px;" class="dashboard-grid">
        <div class="card" style="padding: 20px;">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px;">
            <div>
              <h3 style="font-size: 0.98rem; font-weight: 700; color: #fff;">Notification App Opens Trend</h3>
              <span style="font-size: 0.76rem; color: var(--text-muted);">Total opens &amp; unique users opening via push notifications</span>
            </div>
          </div>
          <div style="height: 230px; position: relative;">
            <canvas id="notif-opens-chart"></canvas>
          </div>
        </div>

        <div class="card" style="padding: 0; overflow: hidden; display: flex; flex-direction: column;">
          <div style="padding: 14px 18px; border-bottom: 1px solid var(--border-color); font-weight: 700; font-size: 0.94rem; color: #fff;">
            Performance by Audience Segment
          </div>
          <div id="notif-segment-table" style="flex: 1; max-height: 260px; overflow-y: auto;">
            <div style="padding: 24px; text-align: center; color: var(--text-muted);">Loading segment breakdown...</div>
          </div>
        </div>
      </div>

      <!-- Campaigns History & Per-Notification Statistical Data -->
      <div class="card" style="padding: 0; overflow: hidden;">
        <div style="padding: 14px 18px; border-bottom: 1px solid var(--border-color); display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px;">
          <div style="font-weight: 700; font-size: 0.96rem; color: #fff;">Notification Campaigns &amp; Open Statistics</div>
          <select id="notif-history-status" class="input-select" style="width: auto; font-size: 0.8rem; padding: 4px 10px;">
            <option value="">All Statuses</option>
            <option value="SENT">SENT</option>
            <option value="SCHEDULED">SCHEDULED</option>
            <option value="FAILED">FAILED</option>
          </select>
        </div>
        <div id="notif-campaigns-table" style="overflow-x: auto;">
          <div style="padding: 30px; text-align: center; color: var(--text-muted);">Loading campaigns...</div>
        </div>
      </div>
    </div>
  `;

  if (window.lucide) window.lucide.createIcons();

  container.querySelector('#notif-stats-range')?.addEventListener('change', (e) => {
    currentRange = e.target.value;
    loadStats();
  });
  container.querySelector('#btn-refresh-notifs')?.addEventListener('click', () => {
    loadStats();
    loadCampaigns();
  });
  container.querySelector('#notif-history-status')?.addEventListener('change', () => loadCampaigns());
  container.querySelector('#btn-open-compose-notif')?.addEventListener('click', () => {
    openComposeNotificationModal(async () => {
      await Promise.all([loadStats(), loadCampaigns()]);
    });
  });

  async function loadStats() {
    try {
      const res = await api.getNotificationStats(currentRange);
      const d = res.data || {};
      const banner = container.querySelector('#fcm-config-banner');
      if (banner) banner.style.display = d.fcmConfigured ? 'none' : 'flex';

      const tokens = d.tokens || {};
      const camps = d.campaigns || {};
      const opens = d.opens || {};

      container.querySelector('#notif-kpi-tokens').textContent = (tokens.totalActive || 0).toLocaleString();
      container.querySelector('#notif-kpi-tokens-sub').textContent =
        `Android: ${tokens.android || 0} • iOS: ${tokens.ios || 0} • Inactive 3d+: ${tokens.inactive3dTokens || 0}`;

      container.querySelector('#notif-kpi-delivered').textContent = (camps.totalDelivered || 0).toLocaleString();
      container.querySelector('#notif-kpi-delivered-sub').textContent =
        `${camps.totalSent || 0} sent • ${camps.deliveryRate || '0%'} delivery rate`;

      container.querySelector('#notif-kpi-opens').textContent = (opens.totalOpens || 0).toLocaleString();
      container.querySelector('#notif-kpi-opens-sub').textContent =
        `${opens.uniqueOpeners || 0} unique users • ${opens.openRate || '0%'} open rate`;

      container.querySelector('#notif-kpi-period-opens').textContent = (opens.opensInPeriod || 0).toLocaleString();
      container.querySelector('#notif-kpi-period-sub').textContent =
        `${opens.uniqueOpenersInPeriod || 0} unique users opened via notification`;

      const overallEl = container.querySelector('#notif-overall-summary');
      if (overallEl) {
        overallEl.innerHTML = `
          <span><strong style="color: #fff;">Overall All-Time:</strong> ${camps.totalSent || 0} Sent &bull; ${camps.totalScheduled || 0} Scheduled</span>
          <span><strong style="color: #22d3ee;">${(camps.totalTargeted || 0).toLocaleString()}</strong> Targeted &bull; <strong style="color: #34d399;">${(camps.totalDelivered || 0).toLocaleString()}</strong> Delivered &bull; <strong style="color: #fb7185;">${(camps.totalFailed || 0).toLocaleString()}</strong> Failed</span>
          <span><strong style="color: #c084fc;">Audience:</strong> ${tokens.proTokens || 0} PRO &bull; ${tokens.inactive3dTokens || 0} Inactive 3d+ &bull; ${tokens.inactive7dTokens || 0} Inactive 7d+</span>
        `;
      }

      renderOpensChart(d.opensTimeseries || []);
      renderSegmentBreakdown(d.segmentBreakdown || []);
    } catch (err) {
      toast.error(err.message || 'Failed to load notification statistics');
    }
  }

  function renderOpensChart(series) {
    const canvas = container.querySelector('#notif-opens-chart');
    if (!canvas || !window.Chart) return;
    if (opensChart) opensChart.destroy();

    const labels = series.map((item) => item.date);
    opensChart = new window.Chart(canvas, {
      type: 'bar',
      data: {
        labels: labels.length ? labels : ['No Opens Yet'],
        datasets: [
          {
            label: 'Total Opens',
            data: labels.length ? series.map((s) => s.opens) : [0],
            backgroundColor: 'rgba(16, 185, 129, 0.55)',
            borderColor: '#34d399',
            borderWidth: 1.5,
            borderRadius: 6,
          },
          {
            label: 'Unique Users',
            data: labels.length ? series.map((s) => s.uniqueUsers) : [0],
            backgroundColor: 'rgba(99, 102, 241, 0.55)',
            borderColor: '#818cf8',
            borderWidth: 1.5,
            borderRadius: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { labels: { color: '#cbd5e1', boxWidth: 12 } } },
        scales: {
          x: { grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { color: '#94a3b8' } },
          y: { beginAtZero: true, grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { color: '#94a3b8', stepSize: 1 } },
        },
      },
    });
  }

  function renderSegmentBreakdown(rows) {
    const el = container.querySelector('#notif-segment-table');
    if (!el) return;
    if (!rows.length) {
      el.innerHTML = `<div style="padding: 24px; text-align: center; color: var(--text-muted); font-size: 0.84rem;">No campaigns sent yet.</div>`;
      return;
    }
    el.innerHTML = `
      <table class="data-table" style="margin: 0; font-size: 0.82rem;">
        <thead>
          <tr>
            <th>Segment</th>
            <th style="text-align: center;">Sent</th>
            <th style="text-align: right;">Delivered</th>
            <th style="text-align: right;">App Opens</th>
            <th style="text-align: right;">Open Rate</th>
          </tr>
        </thead>
        <tbody>
          ${rows.map((r) => `
            <tr>
              <td style="font-weight: 600; color: #fff;">${escapeHtml(SEGMENT_LABELS[r.segment] || r.segment)}</td>
              <td style="text-align: center;">${r.campaigns}</td>
              <td style="text-align: right; color: #22d3ee; font-weight: 600;">${r.delivered.toLocaleString()}</td>
              <td style="text-align: right; color: #34d399; font-weight: 700;">${r.opens.toLocaleString()}</td>
              <td style="text-align: right;"><span class="badge badge-success">${escapeHtml(r.openRate)}</span></td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  }

  async function loadCampaigns() {
    const el = container.querySelector('#notif-campaigns-table');
    if (!el) return;
    const status = container.querySelector('#notif-history-status')?.value || '';
    try {
      const res = await api.getNotificationCampaigns({ page: 1, limit: 30, ...(status ? { status } : {}) });
      const list = res.data || [];
      if (!list.length) {
        el.innerHTML = `<div style="padding: 28px; text-align: center; color: var(--text-muted);">No notification campaigns found.</div>`;
        return;
      }

      el.innerHTML = `
        <table class="data-table" style="margin: 0; font-size: 0.83rem;">
          <thead>
            <tr>
              <th>Notification</th>
              <th>Segment</th>
              <th>Target</th>
              <th style="text-align: center;">Status</th>
              <th style="text-align: right;">Delivered</th>
              <th style="text-align: right;">App Opens (Users)</th>
              <th style="text-align: right;">Open Rate</th>
              <th>Date</th>
              <th style="text-align: right;">Actions</th>
            </tr>
          </thead>
          <tbody>
            ${list.map((c) => {
              const dt = c.sentAt || c.scheduledAt || c.createdAt;
              return `
                <tr>
                  <td>
                    <div style="display: flex; align-items: center; gap: 10px;">
                      ${c.imageUrl ? `<img src="${escapeHtml(c.imageUrl)}" style="width: 38px; height: 38px; border-radius: 6px; object-fit: cover; flex-shrink: 0;" />` : ''}
                      <div style="min-width: 0; max-width: 260px;">
                        <div style="font-weight: 600; color: #fff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(c.title)}</div>
                        <div style="font-size: 0.74rem; color: var(--text-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(c.body)}</div>
                        ${c.errorMessage ? `<div style="font-size: 0.7rem; color: #fb7185; margin-top: 2px;">${escapeHtml(c.errorMessage)}</div>` : ''}
                      </div>
                    </div>
                  </td>
                  <td><span class="badge badge-neutral" style="font-size: 0.72rem;">${escapeHtml(c.segment)}</span></td>
                  <td><span class="badge badge-purple" style="font-size: 0.72rem;">${escapeHtml(c.targetType)}</span></td>
                  <td style="text-align: center;">${getStatusBadge(c.status)}</td>
                  <td style="text-align: right;">
                    <div style="font-weight: 600; color: #22d3ee;">${(c.successCount || 0).toLocaleString()}</div>
                    <div style="font-size: 0.68rem; color: var(--text-muted);">of ${(c.totalTargeted || 0).toLocaleString()} (${escapeHtml(c.deliveryRate || '0%')})</div>
                  </td>
                  <td style="text-align: right;">
                    <div style="font-weight: 700; color: #34d399;">${(c.openCount || 0).toLocaleString()}</div>
                    <div style="font-size: 0.68rem; color: var(--text-muted);">${c.uniqueOpeners || 0} unique users</div>
                  </td>
                  <td style="text-align: right;"><span class="badge badge-success">${escapeHtml(c.openRate || '0%')}</span></td>
                  <td style="font-size: 0.74rem; color: var(--text-muted); white-space: nowrap;">${dt ? escapeHtml(new Date(dt).toLocaleString()) : '-'}</td>
                  <td style="text-align: right; white-space: nowrap;">
                    <button type="button" class="btn-icon notif-stats-btn" data-id="${c.id}" title="View Notification Statistics" style="color: #22d3ee; display: inline-flex;">
                      <i data-lucide="bar-chart-2" style="width: 14px; height: 14px;"></i>
                    </button>
                    ${canSend ? `
                      <button type="button" class="btn-icon notif-duplicate-btn" data-id="${c.id}" title="Duplicate Notification" style="color: #a5b4fc; display: inline-flex;">
                        <i data-lucide="copy" style="width: 14px; height: 14px;"></i>
                      </button>
                      ${c.status !== 'SENT' ? `
                        <button type="button" class="btn btn-secondary btn-sm notif-send-now-btn" data-id="${c.id}" style="padding: 3px 8px; font-size: 0.74rem;">Send Now</button>
                      ` : ''}
                      <button type="button" class="btn-icon notif-del-btn" data-id="${c.id}" title="Delete" style="color: #fb7185; display: inline-flex;">
                        <i data-lucide="trash-2" style="width: 14px; height: 14px;"></i>
                      </button>
                    ` : ''}
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      `;

      if (window.lucide) window.lucide.createIcons();

      el.querySelectorAll('.notif-stats-btn').forEach((btn) => {
        btn.addEventListener('click', () => openCampaignStatsModal(btn.getAttribute('data-id')));
      });

      el.querySelectorAll('.notif-duplicate-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const orig = list.find((item) => item.id === btn.getAttribute('data-id'));
          if (!orig) return;
          openComposeNotificationModal(
            async () => {
              await Promise.all([loadStats(), loadCampaigns()]);
            },
            orig,
          );
        });
      });

      el.querySelectorAll('.notif-send-now-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
          btn.disabled = true;
          try {
            await api.sendNotificationCampaign(btn.getAttribute('data-id'));
            toast.success('Notification dispatched');
            await Promise.all([loadStats(), loadCampaigns()]);
          } catch (err) {
            toast.error(err.message || 'Send failed');
          } finally {
            btn.disabled = false;
          }
        });
      });

      el.querySelectorAll('.notif-del-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.getAttribute('data-id');
          modal.confirm({
            title: 'Delete Notification Record',
            message: 'Delete this notification campaign record?',
            confirmText: 'Delete',
            confirmType: 'danger',
            onConfirm: async () => {
              await api.deleteNotificationCampaign(id);
              toast.success('Deleted');
              await Promise.all([loadStats(), loadCampaigns()]);
            },
          });
        });
      });
    } catch (err) {
      el.innerHTML = `<div style="padding: 24px; text-align: center; color: #fb7185;">Failed to load campaigns: ${escapeHtml(err.message)}</div>`;
    }
  }

  await Promise.all([loadStats(), loadCampaigns()]);
}

async function openCampaignStatsModal(campaignId) {
  document.querySelectorAll('.modal-backdrop').forEach((el) => el.remove());

  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `
    <div class="modal-dialog" style="max-width: 680px; width: 94vw;">
      <div class="modal-header">
        <div style="display: flex; align-items: center; gap: 8px;">
          <i data-lucide="bar-chart-2" style="color: #22d3ee; width: 18px; height: 18px;"></i>
          <h3 class="modal-title">Notification Statistics</h3>
        </div>
        <button type="button" class="btn-icon modal-close-btn" id="camp-stats-close" aria-label="Close">
          <i data-lucide="x" style="width: 18px; height: 18px;"></i>
        </button>
      </div>
      <div class="modal-body" id="camp-stats-body" style="max-height: 75vh; overflow-y: auto;">
        <div style="padding: 36px; text-align: center; color: var(--text-muted);">Loading notification analytics...</div>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn btn-secondary" id="camp-stats-cancel">Close</button>
      </div>
    </div>
  `;

  document.body.appendChild(backdrop);
  if (window.lucide) window.lucide.createIcons();
  requestAnimationFrame(() => backdrop.classList.add('open'));

  let chartInst = null;
  const close = () => {
    if (chartInst) chartInst.destroy();
    backdrop.classList.remove('open');
    setTimeout(() => backdrop.remove(), 200);
  };
  backdrop.querySelector('#camp-stats-close')?.addEventListener('click', close);
  backdrop.querySelector('#camp-stats-cancel')?.addEventListener('click', close);
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });

  try {
    const res = await api.getNotificationCampaignStats(campaignId);
    const d = res.data || {};
    const c = d.campaign || {};
    const pb = d.platformBreakdown || {};
    const timeline = d.opensTimeline || [];

    const bodyEl = backdrop.querySelector('#camp-stats-body');
    bodyEl.innerHTML = `
      <div style="display: flex; flex-direction: column; gap: 16px;">
        <div style="display: flex; align-items: center; gap: 12px; padding: 12px; border-radius: 10px; background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.08);">
          ${c.imageUrl ? `<img src="${escapeHtml(c.imageUrl)}" style="width: 54px; height: 54px; border-radius: 8px; object-fit: cover; flex-shrink: 0;" />` : ''}
          <div style="min-width: 0; flex: 1;">
            <div style="font-weight: 700; color: #fff; font-size: 0.95rem;">${escapeHtml(c.title || '')}</div>
            <div style="font-size: 0.8rem; color: var(--text-secondary); margin-top: 2px;">${escapeHtml(c.body || '')}</div>
            <div style="display: flex; gap: 6px; flex-wrap: wrap; margin-top: 6px;">
              <span class="badge badge-neutral">${escapeHtml(SEGMENT_LABELS[c.segment] || c.segment || 'ALL')}</span>
              <span class="badge badge-purple">${escapeHtml(c.targetType || 'HOME')}</span>
              ${getStatusBadge(c.status)}
            </div>
          </div>
        </div>

        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: 10px;">
          <div style="padding: 12px; border-radius: 10px; background: rgba(15, 23, 42, 0.7); border: 1px solid rgba(255,255,255,0.08);">
            <div style="font-size: 0.72rem; color: var(--text-muted);">Targeted Devices</div>
            <div style="font-size: 1.25rem; font-weight: 800; color: #fff;">${(c.totalTargeted || 0).toLocaleString()}</div>
          </div>
          <div style="padding: 12px; border-radius: 10px; background: rgba(15, 23, 42, 0.7); border: 1px solid rgba(6,182,212,0.25);">
            <div style="font-size: 0.72rem; color: var(--text-muted);">Delivered (${escapeHtml(d.deliveryRate || '0%')})</div>
            <div style="font-size: 1.25rem; font-weight: 800; color: #22d3ee;">${(c.successCount || 0).toLocaleString()}</div>
            <div style="font-size: 0.7rem; color: #fb7185;">Failed: ${(c.failureCount || 0).toLocaleString()}</div>
          </div>
          <div style="padding: 12px; border-radius: 10px; background: rgba(15, 23, 42, 0.7); border: 1px solid rgba(16,185,129,0.25);">
            <div style="font-size: 0.72rem; color: var(--text-muted);">App Opens (${escapeHtml(d.openRate || '0%')})</div>
            <div style="font-size: 1.25rem; font-weight: 800; color: #34d399;">${(d.totalOpens || 0).toLocaleString()}</div>
            <div style="font-size: 0.7rem; color: var(--text-secondary);">Unique Users: ${(d.uniqueOpeners || 0).toLocaleString()}</div>
          </div>
          <div style="padding: 12px; border-radius: 10px; background: rgba(15, 23, 42, 0.7); border: 1px solid rgba(99,102,241,0.25);">
            <div style="font-size: 0.72rem; color: var(--text-muted);">Opens by Platform</div>
            <div style="font-size: 0.85rem; font-weight: 700; color: #a5b4fc; margin-top: 6px;">Android: ${pb.ANDROID || 0}</div>
            <div style="font-size: 0.75rem; color: var(--text-secondary);">iOS: ${pb.IOS || 0} &bull; Other: ${pb.OTHER || 0}</div>
          </div>
        </div>

        <div style="padding: 12px; border-radius: 10px; background: rgba(15, 23, 42, 0.7); border: 1px solid rgba(255,255,255,0.08);">
          <div style="font-size: 0.84rem; font-weight: 700; color: #fff; margin-bottom: 8px;">Opens Over Time</div>
          <div style="height: 170px; position: relative;">
            <canvas id="single-camp-opens-chart"></canvas>
          </div>
        </div>
      </div>
    `;

    const canvas = bodyEl.querySelector('#single-camp-opens-chart');
    if (canvas && window.Chart) {
      chartInst = new window.Chart(canvas, {
        type: 'bar',
        data: {
          labels: timeline.length ? timeline.map((t) => t.date) : ['No Opens Recorded'],
          datasets: [
            {
              label: 'Opens',
              data: timeline.length ? timeline.map((t) => t.opens) : [0],
              backgroundColor: 'rgba(16, 185, 129, 0.6)',
              borderColor: '#34d399',
              borderWidth: 1.5,
              borderRadius: 6,
            },
            {
              label: 'Unique Users',
              data: timeline.length ? timeline.map((t) => t.uniqueUsers) : [0],
              backgroundColor: 'rgba(99, 102, 241, 0.6)',
              borderColor: '#818cf8',
              borderWidth: 1.5,
              borderRadius: 6,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { labels: { color: '#cbd5e1', boxWidth: 12 } } },
          scales: {
            x: { grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { color: '#94a3b8' } },
            y: { beginAtZero: true, grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { color: '#94a3b8', stepSize: 1 } },
          },
        },
      });
    }
  } catch (err) {
    const bodyEl = backdrop.querySelector('#camp-stats-body');
    if (bodyEl) bodyEl.innerHTML = `<div style="padding: 24px; text-align: center; color: #fb7185;">Failed to load statistics: ${escapeHtml(err.message)}</div>`;
  }
}

function openComposeNotificationModal(onSuccess, initialData = null) {
  document.querySelectorAll('.modal-backdrop').forEach((el) => el.remove());

  let selectedTarget = initialData?.targetId && (initialData.targetType === 'PROMPT' || initialData.targetType === 'CATEGORY')
    ? {
        id: initialData.targetId,
        label: `Selected ${initialData.targetType} (${initialData.targetId})`,
        subtitle: 'Loaded from duplicated campaign',
        imageUrl: initialData.imageUrl || '',
      }
    : null;
  let customUploadedImage = Boolean(initialData?.imageUrl);

  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `
    <div class="modal-dialog" style="max-width: 620px; width: 94vw;">
      <div class="modal-header">
        <div style="display: flex; align-items: center; gap: 8px;">
          <i data-lucide="send-horizontal" style="color: #818cf8; width: 18px; height: 18px;"></i>
          <h3 class="modal-title">${initialData ? 'Duplicate &amp; Send Notification' : 'Compose &amp; Send Notification'}</h3>
        </div>
        <div style="display: flex; align-items: center; gap: 10px;">
          <span id="notif-audience-badge" class="badge badge-purple" style="font-size: 0.72rem;">Est. Audience: --</span>
          <button type="button" class="btn-icon modal-close-btn" id="compose-close-btn" aria-label="Close">
            <i data-lucide="x" style="width: 18px; height: 18px;"></i>
          </button>
        </div>
      </div>

      <div class="modal-body" style="display: flex; flex-direction: column; gap: 14px; max-height: 75vh; overflow-y: auto;">
        <div class="form-group" style="margin-bottom: 0;">
          <label class="form-label" for="notif-title">Title *</label>
          <input type="text" id="notif-title" class="input-text" maxlength="120" placeholder="e.g. ✨ New Viral Portrait Prompts Just Dropped!" />
        </div>

        <div class="form-group" style="margin-bottom: 0;">
          <label class="form-label" for="notif-body">Message Body *</label>
          <textarea id="notif-body" class="input-textarea" rows="3" maxlength="500" placeholder="Write short, engaging copy that makes users tap to explore..."></textarea>
        </div>

        <div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px;">
          <div class="form-group" style="margin-bottom: 0;">
            <label class="form-label" for="notif-segment">Target Segment</label>
            <select id="notif-segment" class="input-select">
              ${Object.entries(SEGMENT_LABELS).map(([k, v]) => `<option value="${k}">${escapeHtml(v)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group" style="margin-bottom: 0;">
            <label class="form-label" for="notif-target-type">Open Screen on Tap</label>
            <select id="notif-target-type" class="input-select">
              <option value="HOME">Home Feed</option>
              <option value="PROMPT">Specific Prompt</option>
              <option value="CATEGORY">Specific Category</option>
              <option value="PRO">PRO Upgrade Screen</option>
            </select>
          </div>
        </div>

        <!-- Visual Destination Picker (replaces dropdown for large datasets) -->
        <div id="notif-target-picker-group" style="display: none; flex-direction: column; gap: 6px;">
          <label class="form-label" id="notif-target-picker-label" style="margin-bottom: 0;">Selected Destination</label>
          <div style="display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 12px; border-radius: 10px; background: rgba(15, 23, 42, 0.72); border: 1px solid rgba(255,255,255,0.1);">
            <div id="notif-target-summary" style="display: flex; align-items: center; gap: 10px; min-width: 0; flex: 1;">
              <span style="font-size: 0.82rem; color: var(--text-muted);">No item selected yet</span>
            </div>
            <button type="button" class="btn btn-secondary btn-sm" id="btn-choose-notif-target" style="flex-shrink: 0;">
              <i data-lucide="search" style="width: 14px; height: 14px;"></i> Choose
            </button>
          </div>
        </div>

        <!-- Rich Image URL + Upload Option -->
        <div class="form-group" style="margin-bottom: 0;">
          <label class="form-label" for="notif-image-url">Rich Image <span style="color: var(--text-muted); font-weight: 400;">(optional — upload or paste URL)</span></label>
          <div style="display: flex; align-items: center; gap: 8px;">
            <input type="url" id="notif-image-url" class="input-text" placeholder="https://... or upload image" style="flex: 1;" />
            <input type="file" id="notif-image-file-input" accept="image/*" style="display: none;" />
            <button type="button" class="btn btn-secondary btn-sm" id="btn-upload-notif-image" style="height: 38px; flex-shrink: 0;">
              <i data-lucide="upload" style="width: 14px; height: 14px;"></i> Upload
            </button>
          </div>
          <div id="notif-image-preview-wrap" style="display: none; margin-top: 8px; align-items: center; gap: 10px; padding: 8px; border-radius: 8px; background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.08);">
            <img id="notif-image-preview-img" src="" style="width: 56px; height: 56px; border-radius: 6px; object-fit: cover;" />
            <div style="flex: 1; font-size: 0.76rem; color: var(--text-secondary);">Rich notification image ready</div>
            <button type="button" class="btn btn-secondary btn-sm" id="btn-clear-notif-image" style="padding: 3px 8px; font-size: 0.74rem;">Remove</button>
          </div>
        </div>

        <div class="form-group" style="margin-bottom: 0;">
          <label class="form-label" for="notif-schedule-at">Schedule Time <span style="color: var(--text-muted); font-weight: 400;">(optional — leave blank to send immediately)</span></label>
          <input type="datetime-local" id="notif-schedule-at" class="input-text" style="color-scheme: dark;" />
        </div>
      </div>

      <div class="modal-footer" style="justify-content: flex-end; gap: 10px;">
        <button type="button" class="btn btn-secondary" id="compose-cancel-btn">Cancel</button>
        <button type="button" class="btn btn-primary" id="btn-notif-send">
          <i data-lucide="send" style="width: 15px; height: 15px;"></i>
          <span id="btn-notif-send-label">Send Notification</span>
        </button>
      </div>
    </div>
  `;

  document.body.appendChild(backdrop);
  if (window.lucide) window.lucide.createIcons();
  requestAnimationFrame(() => backdrop.classList.add('open'));

  const close = () => {
    backdrop.classList.remove('open');
    setTimeout(() => backdrop.remove(), 200);
  };
  backdrop.querySelector('#compose-close-btn')?.addEventListener('click', close);
  backdrop.querySelector('#compose-cancel-btn')?.addEventListener('click', close);
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });

  const segSelect = backdrop.querySelector('#notif-segment');
  const targetTypeSelect = backdrop.querySelector('#notif-target-type');
  const targetGroup = backdrop.querySelector('#notif-target-picker-group');
  const targetLabel = backdrop.querySelector('#notif-target-picker-label');
  const targetSummary = backdrop.querySelector('#notif-target-summary');
  const imageInput = backdrop.querySelector('#notif-image-url');
  const fileInput = backdrop.querySelector('#notif-image-file-input');
  const uploadBtn = backdrop.querySelector('#btn-upload-notif-image');
  const previewWrap = backdrop.querySelector('#notif-image-preview-wrap');
  const previewImg = backdrop.querySelector('#notif-image-preview-img');
  const schedInput = backdrop.querySelector('#notif-schedule-at');
  const sendLabel = backdrop.querySelector('#btn-notif-send-label');

  const syncImagePreview = () => {
    const url = imageInput.value.trim();
    if (url) {
      previewImg.src = url;
      previewWrap.style.display = 'flex';
    } else {
      previewImg.src = '';
      previewWrap.style.display = 'none';
    }
  };

  const renderTargetSummary = () => {
    if (!selectedTarget) {
      targetSummary.innerHTML = `<span style="font-size: 0.82rem; color: var(--text-muted);">No ${targetTypeSelect.value === 'PROMPT' ? 'prompt' : 'category'} selected yet</span>`;
      return;
    }
    targetSummary.innerHTML = `
      ${selectedTarget.imageUrl ? `<img src="${escapeHtml(selectedTarget.imageUrl)}" style="width: 38px; height: 38px; border-radius: 6px; object-fit: cover; flex-shrink: 0;" />` : ''}
      <div style="min-width: 0; flex: 1;">
        <div style="font-size: 0.82rem; font-weight: 600; color: #fff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(selectedTarget.label)}</div>
        ${selectedTarget.subtitle ? `<div style="font-size: 0.72rem; color: var(--text-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(selectedTarget.subtitle)}</div>` : ''}
      </div>
    `;
  };

  const updateEstimate = async () => {
    const badge = backdrop.querySelector('#notif-audience-badge');
    if (!badge) return;
    try {
      const res = await api.estimateNotificationAudience(segSelect.value);
      const { tokenCount = 0, userCount = 0 } = res.data || {};
      badge.textContent = `Est. Audience: ${userCount} users (${tokenCount} devices)`;
    } catch {
      badge.textContent = 'Est. Audience: --';
    }
  };

  segSelect?.addEventListener('change', updateEstimate);
  targetTypeSelect?.addEventListener('change', () => {
    const t = targetTypeSelect.value;
    selectedTarget = null;
    if (t === 'PROMPT' || t === 'CATEGORY') {
      targetGroup.style.display = 'flex';
      targetLabel.textContent = t === 'PROMPT' ? 'Selected Prompt *' : 'Selected Category *';
      renderTargetSummary();
    } else {
      targetGroup.style.display = 'none';
    }
  });

  backdrop.querySelector('#btn-choose-notif-target')?.addEventListener('click', () => {
    openTargetPickerDialog(targetTypeSelect.value, (picked) => {
      selectedTarget = picked;
      renderTargetSummary();
      if (picked.imageUrl && (!imageInput.value.trim() || !customUploadedImage)) {
        imageInput.value = picked.imageUrl;
        customUploadedImage = false;
        syncImagePreview();
      }
    });
  });

  imageInput?.addEventListener('input', () => {
    customUploadedImage = Boolean(imageInput.value.trim());
    syncImagePreview();
  });

  backdrop.querySelector('#btn-clear-notif-image')?.addEventListener('click', () => {
    imageInput.value = '';
    customUploadedImage = false;
    syncImagePreview();
  });

  uploadBtn?.addEventListener('click', () => fileInput?.click());
  fileInput?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    uploadBtn.disabled = true;
    const origHtml = uploadBtn.innerHTML;
    uploadBtn.innerHTML = 'Uploading...';
    try {
      const res = await api.uploadNotificationImage(file);
      const url = res.data?.secureUrl || res.data?.thumbnailUrl || '';
      if (url) {
        imageInput.value = url;
        customUploadedImage = true;
        syncImagePreview();
        toast.success('Notification image uploaded');
      }
    } catch (err) {
      toast.error(err.message || 'Image upload failed');
    } finally {
      uploadBtn.disabled = false;
      uploadBtn.innerHTML = origHtml;
      if (window.lucide) window.lucide.createIcons();
      fileInput.value = '';
    }
  });

  schedInput?.addEventListener('change', () => {
    if (sendLabel) sendLabel.textContent = schedInput.value ? 'Schedule Notification' : 'Send Notification';
  });

  backdrop.querySelector('#btn-notif-send')?.addEventListener('click', async () => {
    const title = backdrop.querySelector('#notif-title').value.trim();
    const body = backdrop.querySelector('#notif-body').value.trim();
    const segment = segSelect.value;
    const targetType = targetTypeSelect.value;
    const imageUrl = imageInput.value.trim();
    const schedVal = schedInput.value;

    if (!title || !body) {
      toast.error('Title and message body are required');
      return;
    }
    if ((targetType === 'PROMPT' || targetType === 'CATEGORY') && !selectedTarget?.id) {
      toast.error(`Please click Choose to select a ${targetType.toLowerCase()}`);
      return;
    }

    const payload = {
      title,
      body,
      segment,
      targetType,
      ...(selectedTarget?.id && (targetType === 'PROMPT' || targetType === 'CATEGORY') ? { targetId: selectedTarget.id } : {}),
      ...(imageUrl ? { imageUrl } : {}),
      ...(schedVal ? { scheduledAt: new Date(schedVal).toISOString() } : {}),
    };

    const btn = backdrop.querySelector('#btn-notif-send');
    btn.disabled = true;
    try {
      const res = await api.createNotificationCampaign(payload);
      toast.success(res.message || 'Notification processed');
      close();
      if (typeof onSuccess === 'function') await onSuccess();
    } catch (err) {
      toast.error(err.message || 'Failed to send notification');
    } finally {
      btn.disabled = false;
    }
  });

  updateEstimate();

  if (initialData) {
    backdrop.querySelector('#notif-title').value = initialData.title || '';
    backdrop.querySelector('#notif-body').value = initialData.body || '';
    if (initialData.segment) segSelect.value = initialData.segment;
    if (initialData.targetType) targetTypeSelect.value = initialData.targetType;
    if (initialData.imageUrl) {
      imageInput.value = initialData.imageUrl;
      syncImagePreview();
    }
    if (initialData.targetType === 'PROMPT' || initialData.targetType === 'CATEGORY') {
      targetGroup.style.display = 'flex';
      targetLabel.textContent = initialData.targetType === 'PROMPT' ? 'Selected Prompt *' : 'Selected Category *';
      renderTargetSummary();
    }
    updateEstimate();
  }
}

async function openTargetPickerDialog(targetType, onSelect) {
  const isPrompt = targetType === 'PROMPT';
  const picker = document.createElement('div');
  picker.className = 'modal-backdrop';
  picker.style.zIndex = '10060';

  picker.innerHTML = `
    <div class="modal-dialog" style="max-width: 820px; width: 92vw;">
      <div class="modal-header">
        <div style="display: flex; align-items: center; gap: 8px;">
          <i data-lucide="${isPrompt ? 'image' : 'folder'}" style="color: #22d3ee; width: 18px; height: 18px;"></i>
          <h3 class="modal-title">Select ${isPrompt ? 'Prompt' : 'Category'}</h3>
        </div>
        <button type="button" class="btn-icon modal-close-btn" id="target-picker-close" aria-label="Close">
          <i data-lucide="x" style="width: 18px; height: 18px;"></i>
        </button>
      </div>
      <div class="modal-body" style="display: flex; flex-direction: column; gap: 12px; max-height: 70vh; overflow-y: auto;">
        <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap;">
          <input type="text" id="target-picker-search" class="input-text" placeholder="Search ${isPrompt ? 'prompt text or category' : 'category name'}..." style="flex: 1; min-width: 200px;" />
          ${isPrompt ? `
            <select id="target-picker-cat-filter" class="input-select" style="width: auto; min-width: 190px;">
              <option value="">All Categories</option>
            </select>
          ` : ''}
        </div>
        <div id="target-picker-grid" style="display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 12px;">
          <div style="text-align: center; padding: 30px; color: var(--text-muted); grid-column: 1 / -1;">Loading...</div>
        </div>
        ${isPrompt ? `
          <div id="target-picker-load-more-wrap" style="display: none; text-align: center;">
            <button type="button" class="btn btn-secondary btn-sm" id="target-picker-load-more">Load More</button>
          </div>
        ` : ''}
      </div>
      <div class="modal-footer">
        <button type="button" class="btn btn-secondary" id="target-picker-cancel">Cancel</button>
      </div>
    </div>
  `;

  document.body.appendChild(picker);
  if (window.lucide) window.lucide.createIcons();
  requestAnimationFrame(() => picker.classList.add('open'));

  const closePicker = () => {
    picker.classList.remove('open');
    setTimeout(() => picker.remove(), 200);
  };
  picker.querySelector('#target-picker-close')?.addEventListener('click', closePicker);
  picker.querySelector('#target-picker-cancel')?.addEventListener('click', closePicker);
  picker.addEventListener('click', (e) => {
    if (e.target === picker) closePicker();
  });

  const grid = picker.querySelector('#target-picker-grid');
  const searchInput = picker.querySelector('#target-picker-search');

  if (!isPrompt) {
    try {
      const res = await api.getCategories();
      const categories = res.data || [];
      const renderCats = () => {
        const q = (searchInput?.value || '').trim().toLowerCase();
        const filtered = q ? categories.filter((c) => (c.name || '').toLowerCase().includes(q) || (c.slug || '').toLowerCase().includes(q)) : categories;
        if (!filtered.length) {
          grid.innerHTML = `<div style="text-align: center; padding: 30px; color: var(--text-muted); grid-column: 1 / -1;">No categories found.</div>`;
          return;
        }
        grid.innerHTML = filtered.map((c) => {
          const img = c.coverImageUrl || c.iconUrl || '';
          return `
            <div class="target-pick-card" data-id="${c.id}" style="border-radius: 10px; overflow: hidden; border: 1px solid rgba(255,255,255,0.1); background: #0f172a; cursor: pointer; display: flex; flex-direction: column;">
              <div style="height: 110px; background: #1e293b; display: flex; align-items: center; justify-content: center; overflow: hidden;">
                ${img ? `<img src="${escapeHtml(img)}" style="width: 100%; height: 100%; object-fit: cover;" />` : `<i data-lucide="folder" style="width: 28px; height: 28px; color: #22d3ee;"></i>`}
              </div>
              <div style="padding: 8px 10px;">
                <div style="font-size: 0.82rem; font-weight: 600; color: #fff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(c.name)}</div>
                <div style="font-size: 0.7rem; color: var(--text-muted);">${escapeHtml(c.status || 'ACTIVE')}</div>
              </div>
            </div>
          `;
        }).join('');
        if (window.lucide) window.lucide.createIcons();
        grid.querySelectorAll('.target-pick-card').forEach((card) => {
          card.addEventListener('click', () => {
            const cat = categories.find((c) => c.id === card.getAttribute('data-id'));
            if (cat && typeof onSelect === 'function') {
              onSelect({
                id: cat.id,
                label: cat.name,
                subtitle: `Category • ${cat.slug}`,
                imageUrl: cat.coverImageUrl || cat.iconUrl || '',
              });
            }
            closePicker();
          });
        });
      };
      searchInput?.addEventListener('input', renderCats);
      renderCats();
    } catch (err) {
      grid.innerHTML = `<div style="color: #fb7185; padding: 20px;">Failed to load categories: ${escapeHtml(err.message)}</div>`;
    }
    return;
  }

  // Prompt picker with category filter, search, and pagination
  let page = 1;
  let allPrompts = [];
  let catFilterId = '';
  const catFilterSelect = picker.querySelector('#target-picker-cat-filter');
  const loadMoreWrap = picker.querySelector('#target-picker-load-more-wrap');
  const loadMoreBtn = picker.querySelector('#target-picker-load-more');

  api.getCategories().then((catRes) => {
    const cats = catRes.data || [];
    if (catFilterSelect) {
      catFilterSelect.innerHTML = `<option value="">All Categories</option>` + cats.map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');
    }
  }).catch(() => undefined);

  const renderPromptsGrid = () => {
    const q = (searchInput?.value || '').trim().toLowerCase();
    const filtered = q
      ? allPrompts.filter((p) => (p.promptText || '').toLowerCase().includes(q) || getPromptCategoriesLabel(p).toLowerCase().includes(q))
      : allPrompts;

    if (!filtered.length) {
      grid.innerHTML = `<div style="text-align: center; padding: 30px; color: var(--text-muted); grid-column: 1 / -1;">No matching published prompts found.</div>`;
      return;
    }

    grid.innerHTML = filtered.map((p) => {
      const thumb = p.media?.[0]?.thumbnailUrl || p.media?.[0]?.secureUrl || 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=400';
      const catNames = getPromptCategoriesLabel(p);
      const snippet = (p.promptText || '').replace(/\s+/g, ' ').slice(0, 60);
      return `
        <div class="target-pick-card" data-id="${p.id}" style="border-radius: 10px; overflow: hidden; border: 1px solid rgba(255,255,255,0.1); background: #0f172a; cursor: pointer; display: flex; flex-direction: column;">
          <div style="height: 120px; position: relative; overflow: hidden; background: #1e293b;">
            <img src="${escapeHtml(thumb)}" style="width: 100%; height: 100%; object-fit: cover;" />
            ${p.isPremium ? `<span class="badge badge-warning" style="position: absolute; top: 6px; left: 6px; font-size: 0.62rem; padding: 1px 5px;">PRO</span>` : ''}
          </div>
          <div style="padding: 8px 10px; display: flex; flex-direction: column; gap: 3px;">
            <div style="font-size: 0.76rem; font-weight: 600; color: var(--accent-cyan); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(catNames)}</div>
            <div style="font-size: 0.7rem; color: var(--text-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(snippet)}</div>
          </div>
        </div>
      `;
    }).join('');

    grid.querySelectorAll('.target-pick-card').forEach((card) => {
      card.addEventListener('click', () => {
        const prompt = allPrompts.find((p) => p.id === card.getAttribute('data-id'));
        if (prompt && typeof onSelect === 'function') {
          onSelect({
            id: prompt.id,
            label: getPromptCategoriesLabel(prompt),
            subtitle: (prompt.promptText || '').replace(/\s+/g, ' ').slice(0, 72),
            imageUrl: prompt.media?.[0]?.secureUrl || prompt.media?.[0]?.thumbnailUrl || '',
          });
        }
        closePicker();
      });
    });
  };

  const fetchPrompts = async (append = false) => {
    if (!append) {
      page = 1;
      allPrompts = [];
      grid.innerHTML = `<div style="text-align: center; padding: 30px; color: var(--text-muted); grid-column: 1 / -1;">Loading prompts...</div>`;
    }
    try {
      const res = await api.getPrompts({
        status: 'PUBLISHED',
        page,
        limit: 30,
        ...(catFilterId ? { categoryId: catFilterId } : {}),
      });
      const items = res.data || [];
      allPrompts = append ? [...allPrompts, ...items] : items;
      const total = res.meta?.total ?? allPrompts.length;
      if (loadMoreWrap) loadMoreWrap.style.display = allPrompts.length < total ? 'block' : 'none';
      renderPromptsGrid();
    } catch (err) {
      grid.innerHTML = `<div style="color: #fb7185; padding: 20px;">Failed to load prompts: ${escapeHtml(err.message)}</div>`;
    }
  };

  catFilterSelect?.addEventListener('change', (e) => {
    catFilterId = e.target.value;
    fetchPrompts(false);
  });
  searchInput?.addEventListener('input', renderPromptsGrid);
  loadMoreBtn?.addEventListener('click', () => {
    page += 1;
    fetchPrompts(true);
  });

  await fetchPrompts(false);
}
