/**
 * 管理后台逻辑
 * 功能：登录验证、用户信息、设备管理（API 轮询+查询）、折线图弹窗
 */

// ============================================================
// 全局配置
// ============================================================
const API_BASE_URL = `${window.location.protocol}//${window.location.host}/api`;

// 设备数据（从 API 获取，此为 fallback 模拟数据）
let allDeviceData = [];
let filteredDeviceData = [];
let deviceRefreshTimer = null;
let deviceRefreshCountdown = 30;
let deviceCountdownTimer = null;

// ============================================================
// 监测数据弹窗（对接真实API）
// ============================================================
let settlementChart = null;
let mmCurrentDevice = null;  // { deviceCode, name, status }
let mmProperties = [];        // 从 API 获取的属性列表
let mmActiveProps = new Set(); // 当前勾选的属性键（groupName+'|'+propertyName）

// 图表配色（每个属性一个固定颜色）
const PROP_COLORS = [
  '#3b82f6','#22c55e','#f59e0b','#ef4444','#8b5cf6',
  '#06b6d4','#ec4899','#84cc16','#f97316','#6366f1'
];

/** 根据属性分组，建立组别映射 */
function groupProperties(props) {
  const map = {};
  props.forEach(p => {
    if (!map[p.groupName]) map[p.groupName] = [];
    map[p.groupName].push(p);
  });
  return map;
}

/** 设置日期输入框默认值（过去7天） */
function initDateRange() {
  const now = new Date();
  const end = now.toISOString().slice(0, 10);
  const start = new Date(now - 7 * 24 * 3600 * 1000).toISOString().slice(0, 10);
  const s = document.getElementById('mmStartDate');
  const e = document.getElementById('mmEndDate');
  if (s && !s.value) s.value = start;
  if (e && !e.value) e.value = end;
}

/** 打开弹窗（传入设备对象） */
async function openChartModal(device) {
  mmCurrentDevice = device;
  const overlay = document.getElementById('chartModalOverlay');

  // 顶部信息
  const statusEl = document.getElementById('mmBadgeStatus');
  const infoEl = document.getElementById('mmDeviceInfo');
  if (statusEl) {
    statusEl.textContent = device.status || '正常';
    statusEl.className = 'badge ' + (device.status === '预警' ? 'badge-warning' : 'badge-normal');
  }
  if (infoEl) infoEl.textContent = `${device.deviceCode} | ${device.name} | ${device.point}`;

  // 初始化日期
  initDateRange();

  // 显示弹窗
  overlay.classList.add('show');

  // 加载数据
  await loadMonitorData();
}

/** 根据当前日期范围获取监测数据 */
async function loadMonitorData() {
  if (!mmCurrentDevice) return;
  const loading = document.getElementById('mmChartLoading');
  if (loading) loading.style.display = 'inline';

  const startVal = document.getElementById('mmStartDate')?.value;
  const endVal = document.getElementById('mmEndDate')?.value;
  const startTime = startVal ? new Date(startVal).getTime() : Date.now() - 7 * 86400000;
  const endTime = endVal ? new Date(endVal + 'T23:59:59').getTime() : Date.now();

  try {
    const token = localStorage.getItem('authToken') || sessionStorage.getItem('authToken');
    const resp = await fetch(
      `${API_BASE_URL}/devices/${mmCurrentDevice.deviceCode}/monitor-data?startTime=${startTime}&endTime=${endTime}`,
      { headers: { 'Authorization': `Bearer ${token}` } }
    );
    const json = await resp.json();
    if (json.success && json.data?.properties) {
      mmProperties = json.data.properties;
    } else {
      mmProperties = [];
    }
  } catch (e) {
    console.error('获取监测数据失败:', e);
    mmProperties = [];
  }

  if (loading) loading.style.display = 'none';

  // 默认全选
  mmActiveProps = new Set(mmProperties.map(p => p.groupName + '|' + p.propertyName));

  renderTypeTree();
  renderLatestData();
  renderMonitorChart();
}

/** 渲染左侧监测类型树 */
function renderTypeTree() {
  const tree = document.getElementById('mmTypeTree');
  if (!tree) return;
  tree.innerHTML = '';

  const groups = groupProperties(mmProperties);
  let colorIdx = 0;

  Object.entries(groups).forEach(([groupName, props]) => {
    const groupKey = groupName;
    const allChecked = props.every(p => mmActiveProps.has(p.groupName + '|' + p.propertyName));
    const someChecked = props.some(p => mmActiveProps.has(p.groupName + '|' + p.propertyName));

    const groupDiv = document.createElement('div');
    groupDiv.className = 'mm-group-item';

    const header = document.createElement('div');
    header.className = 'mm-group-header';
    header.innerHTML = `
      <span class="mm-group-arrow open">&#9658;</span>
      <input type="checkbox" class="mm-group-check" ${allChecked ? 'checked' : (someChecked ? 'indeterminate' : '')} />
      <span class="mm-group-name">${groupName}</span>
    `;
    const groupCheck = header.querySelector('.mm-group-check');
    if (someChecked && !allChecked) groupCheck.indeterminate = true;

    const propList = document.createElement('div');
    propList.className = 'mm-prop-list';

    props.forEach(p => {
      const propKey = p.groupName + '|' + p.propertyName;
      const color = PROP_COLORS[colorIdx % PROP_COLORS.length];
      p._color = color;
      colorIdx++;

      const propDiv = document.createElement('div');
      propDiv.className = 'mm-prop-item';
      propDiv.innerHTML = `
        <input type="checkbox" class="mm-prop-check" ${mmActiveProps.has(propKey) ? 'checked' : ''} data-key="${propKey}" />
        <span class="mm-prop-color" style="background:${color}"></span>
        <span>${p.propertyName}</span>
      `;
      const check = propDiv.querySelector('.mm-prop-check');
      check.addEventListener('change', () => {
        if (check.checked) mmActiveProps.add(propKey);
        else mmActiveProps.delete(propKey);
        renderTypeTree();
        renderMonitorChart();
      });
      propList.appendChild(propDiv);
    });

    // 组级复选框
    groupCheck.addEventListener('change', () => {
      props.forEach(p => {
        const k = p.groupName + '|' + p.propertyName;
        if (groupCheck.checked) mmActiveProps.add(k);
        else mmActiveProps.delete(k);
      });
      renderTypeTree();
      renderMonitorChart();
    });

    // 折叠展开
    const arrow = header.querySelector('.mm-group-arrow');
    header.addEventListener('click', e => {
      if (e.target.type === 'checkbox') return;
      const isOpen = arrow.classList.contains('open');
      arrow.classList.toggle('open', !isOpen);
      propList.style.display = isOpen ? 'none' : 'block';
    });

    groupDiv.appendChild(header);
    groupDiv.appendChild(propList);
    tree.appendChild(groupDiv);
  });
}

/** 渲染右侧最新数据面板 */
function renderLatestData() {
  const list = document.getElementById('mmLatestList');
  if (!list) return;
  list.innerHTML = '';
  mmProperties.forEach(p => {
    const item = document.createElement('div');
    item.className = 'mm-latest-item';
    item.innerHTML = `
      <div class="mm-latest-value">${p.latestFormatValue || (p.latestValue != null ? p.latestValue : '--')}</div>
      <div class="mm-latest-name">${p.propertyName}</div>
    `;
    list.appendChild(item);
  });
}

/** 渲染监测图表（支持多组别双 Y 轴） */
function renderMonitorChart() {
  const ctx = document.getElementById('settlementChart');
  if (!ctx) return;

  if (settlementChart) { settlementChart.destroy(); settlementChart = null; }

  // 收集所有日期标签（所有属性的并集）
  const dateSet = new Set();
  mmProperties.forEach(p => {
    if (mmActiveProps.has(p.groupName + '|' + p.propertyName)) {
      p.records.forEach(r => dateSet.add(r.date));
    }
  });
  const labels = Array.from(dateSet).sort((a, b) => {
    // 按日期字符串排序（格式如 "5月8日"）
    const toNum = s => { const m = s.match(/(\d+)月(\d+)日/); return m ? parseInt(m[1])*100+parseInt(m[2]) : 0; };
    return toNum(a) - toNum(b);
  });

  // 构建多组别双 Y 轴配置
  const groups = groupProperties(mmProperties.filter(p => mmActiveProps.has(p.groupName + '|' + p.propertyName)));
  const groupNames = Object.keys(groups);
  const yAxes = {};
  groupNames.forEach((g, i) => { yAxes['y' + i] = { position: i === 0 ? 'left' : 'right', display: true }; });

  const datasets = [];
  groupNames.forEach((g, gi) => {
    groups[g].forEach(p => {
      const propKey = p.groupName + '|' + p.propertyName;
      const color = p._color || PROP_COLORS[datasets.length % PROP_COLORS.length];
      const dataMap = {};
      p.records.forEach(r => { dataMap[r.date] = r.value; });
      datasets.push({
        label: p.propertyName,
        data: labels.map(l => dataMap[l] != null ? dataMap[l] : null),
        borderColor: color,
        backgroundColor: color + '22',
        borderWidth: 1.5,
        pointRadius: 2,
        pointHoverRadius: 5,
        tension: 0.3,
        fill: false,
        spanGaps: true,
        yAxisID: 'y' + gi
      });
    });
  });

  // 构建多 Y 轴配置
  const scalesConfig = {
    x: {
      grid: { color: '#f0f0f0' },
      ticks: { color: '#6b7280', font: { size: 11 }, maxRotation: 45 }
    }
  };
  groupNames.forEach((g, i) => {
    const axisId = 'y' + i;
    scalesConfig[axisId] = {
      position: i === 0 ? 'left' : 'right',
      grid: { color: i === 0 ? '#f0f0f0' : 'transparent' },
      ticks: { color: '#6b7280', font: { size: 11 } },
      title: { display: true, text: g, color: '#6b7280', font: { size: 11 } }
    };
  });

  settlementChart = new Chart(ctx, {
    type: 'line',
    data: { labels, datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: {
          position: 'top',
          labels: { color: '#374151', font: { size: 12 }, padding: 12, boxWidth: 14 }
        },
        tooltip: {
          backgroundColor: 'rgba(255,255,255,0.97)',
          borderColor: '#e5e7eb',
          borderWidth: 1,
          titleColor: '#111827',
          bodyColor: '#374151',
          callbacks: {
            label: c => ` ${c.dataset.label}: ${c.parsed.y != null ? c.parsed.y : '--'}`
          }
        }
      },
      scales: scalesConfig
    }
  });
}

function closeChartModal() {
  const overlay = document.getElementById('chartModalOverlay');
  if (overlay) overlay.classList.remove('show');
  if (settlementChart) { settlementChart.destroy(); settlementChart = null; }
  mmCurrentDevice = null;
  mmProperties = [];
  mmActiveProps = new Set();
}

// ============================================================
// 设备数据管理（API 轮询 + 查询过滤）
// ============================================================

// 默认 fallback 设备数据
const FALLBACK_DEVICES = [
  { id:1, deviceCode:"864814077319993", sn:"TZ00005296100012", name:"往适中侧停车牌2", type:"声光报警器", status:"正常", point:"龙岩市新罗区适中镇陈坑尾G319国道西侧山体灾害点" },
  { id:2, deviceCode:"864814077318003", sn:"TZ00005296100013", name:"往适中侧停车牌1", type:"声光报警器", status:"正常", point:"龙岩市新罗区适中镇陈坑尾G319国道西侧山体灾害点" },
  { id:3, deviceCode:"863644075118738", sn:"TZ00005296100011", name:"往新罗侧停车牌1", type:"声光报警器", status:"正常", point:"龙岩市新罗区适中镇陈坑尾G319国道西侧山体灾害点" },
  { id:4, deviceCode:"864814077305174", sn:"TZ00005296100014", name:"往新罗侧停车牌2", type:"声光报警器", status:"正常", point:"龙岩市新罗区适中镇陈坑尾G319国道西侧山体灾害点" }
];

/**
 * 从 API 获取设备数据（每 30 秒轮询一次）
 * API 接口：GET /api/devices
 * 响应格式：{ success: true, devices: [...] }
 */
async function fetchDevices() {
  const indicator = document.getElementById('refreshIndicator');
  if (indicator) indicator.classList.add('loading');
  const refreshText = document.getElementById('refreshText');
  if (refreshText) refreshText.textContent = '正在刷新...';

  try {
    const token = localStorage.getItem('authToken') || sessionStorage.getItem('authToken');
    const response = await fetch(`${API_BASE_URL}/devices`, {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    if (response.ok) {
      const data = await response.json();
      if (data.success && Array.isArray(data.devices)) {
        allDeviceData = data.devices;
      } else {
        allDeviceData = FALLBACK_DEVICES;
      }
    } else {
      allDeviceData = FALLBACK_DEVICES;
    }
  } catch (e) {
    // API 不可用时使用 fallback 数据
    allDeviceData = FALLBACK_DEVICES;
  }

  if (indicator) indicator.classList.remove('loading');
  applyFilter();
  startCountdown();
}

function startCountdown() {
  clearInterval(deviceCountdownTimer);
  deviceRefreshCountdown = 30;
  const refreshText = document.getElementById('refreshText');
  deviceCountdownTimer = setInterval(() => {
    deviceRefreshCountdown--;
    if (refreshText) refreshText.textContent = `${deviceRefreshCountdown}s 后自动刷新`;
    if (deviceRefreshCountdown <= 0) {
      clearInterval(deviceCountdownTimer);
    }
  }, 1000);
}

function startDevicePolling() {
  fetchDevices(); // 立即获取一次
  clearInterval(deviceRefreshTimer);
  deviceRefreshTimer = setInterval(fetchDevices, 30000); // 每 30 秒刷新
}

function stopDevicePolling() {
  clearInterval(deviceRefreshTimer);
  clearInterval(deviceCountdownTimer);
}

/**
 * 应用查询过滤条件
 */
function applyFilter() {
  const code = (document.getElementById('filterCode')?.value || '').trim().toLowerCase();
  const name = (document.getElementById('filterName')?.value || '').trim().toLowerCase();
  const point = (document.getElementById('filterPoint')?.value || '').trim().toLowerCase();
  const status = (document.getElementById('filterStatus')?.value || '');

  filteredDeviceData = allDeviceData.filter(d => {
    if (code && !d.deviceCode.toLowerCase().includes(code)) return false;
    if (name && !d.name.toLowerCase().includes(name)) return false;
    if (point && !d.point.toLowerCase().includes(point)) return false;
    if (status && d.status !== status) return false;
    return true;
  });

  renderTable();
}

/**
 * 渲染设备表格
 */
function renderTable() {
  const tbody = document.getElementById('deviceTableBody');
  const countEl = document.getElementById('deviceCount');
  if (!tbody) return;

  if (countEl) countEl.textContent = `共 ${filteredDeviceData.length} 条记录`;

  if (filteredDeviceData.length === 0) {
    tbody.innerHTML = '<tr class="no-data-row"><td colspan="7">暂无数据</td></tr>';
    return;
  }

  tbody.innerHTML = '';
  filteredDeviceData.forEach((item, idx) => {
    const tr = document.createElement('tr');
    const isNormal = item.status === '正常';
    tr.innerHTML = `
      <td>${item.deviceCode}</td>
      <td>${item.sn}</td>
      <td>${item.name}</td>
      <td>${item.type}</td>
      <td>
        <span class="status-badge ${isNormal ? 'status-normal' : 'status-warning'}">
          <span class="status-dot"></span>
          ${item.status}
        </span>
      </td>
      <td title="${item.point}">${item.point.length > 20 ? item.point.slice(0,20)+'…' : item.point}</td>
      <td class="operate">
        <a class="data-btn" href="#" data-idx="${idx}">数据</a>
        <a href="#">状态</a>
        <a href="#">指令</a>
        <a href="#">信息</a>
        <a href="#">备注</a>
      </td>
    `;
    tbody.appendChild(tr);
  });

  // 绑定"数据"按鈕点击事件，传入完整设备对象
  tbody.querySelectorAll('.data-btn').forEach(btn => {
    btn.addEventListener('click', e => {
      e.preventDefault();
      const device = filteredDeviceData[parseInt(btn.dataset.idx)];
      if (device) openChartModal(device);
    });
  });
}

// ============================================================
// 用户信息 & 系统统计
// ============================================================
function getUserInfo() {
  const s = localStorage.getItem('userInfo') || sessionStorage.getItem('userInfo');
  return s ? JSON.parse(s) : null;
}

function saveUserInfo(userInfo) {
  const storage = localStorage.getItem('authToken') ? localStorage : sessionStorage;
  storage.setItem('userInfo', JSON.stringify(userInfo));
}

function displayUserInfo(userInfo) {
  const set = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
  set('headerUserName', userInfo.username || '未知用户');
  set('headerUserRole', userInfo.role || '用户');
  set('userName', userInfo.username || '未知用户');
  set('userRole', userInfo.role || '普通用户');
  set('userEmail', userInfo.email || '未设置');
  set('userDepartment', userInfo.department || '未分配');
  set('lastLogin', userInfo.lastLogin || formatDate(new Date()));
}

async function loadUserInfo() {
  const userInfo = getUserInfo();
  if (userInfo) { displayUserInfo(userInfo); return; }
  try {
    const token = localStorage.getItem('authToken') || sessionStorage.getItem('authToken');
    const res = await fetch(`${API_BASE_URL}/auth/userinfo`, {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    if (res.ok) {
      const data = await res.json();
      if (data.success) { saveUserInfo(data.user); displayUserInfo(data.user); }
    } else { logout(); }
  } catch (e) { console.error('获取用户信息失败:', e); }
}

function displaySystemStats(stats) {
  const animateNumber = (el, target) => {
    if (!el) return;
    let cur = 0;
    const step = target / 60;
    const t = setInterval(() => {
      cur = Math.min(cur + step, target);
      el.textContent = Math.floor(cur);
      if (cur >= target) clearInterval(t);
    }, 16);
  };
  animateNumber(document.getElementById('totalDevices'), stats.totalDevices || 0);
  animateNumber(document.getElementById('onlineDevices'), stats.onlineDevices || 0);
  animateNumber(document.getElementById('alertCount'), stats.alertCount || 0);
  animateNumber(document.getElementById('dataPoints'), stats.dataPoints || 0);
}

async function loadSystemStats() {
  try {
    const token = localStorage.getItem('authToken') || sessionStorage.getItem('authToken');
    const res = await fetch(`${API_BASE_URL}/stats/overview`, {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    if (res.ok) {
      const data = await res.json();
      if (data.success) { displaySystemStats(data.stats); return; }
    }
  } catch (e) {}
  // fallback
  displaySystemStats({ totalDevices: 128, onlineDevices: 96, alertCount: 0, dataPoints: 114514 });
}

// ============================================================
// 页面导航
// ============================================================
function initPageNavigation() {
  const sidebarItems = document.querySelectorAll('.sidebar-item');
  const pages = document.querySelectorAll('.page-content');

  const switchPage = (pageId) => {
    sidebarItems.forEach(i => i.classList.remove('active'));
    pages.forEach(p => p.classList.remove('active'));
    const item = document.querySelector(`.sidebar-item[data-page="${pageId}"]`);
    const page = document.getElementById(`${pageId}Page`);
    if (item) item.classList.add('active');
    if (page) page.classList.add('active');
    window.location.hash = pageId;

    // 切换到设备管理页时启动轮询，离开时停止
    if (pageId === 'devices') {
      startDevicePolling();
    } else {
      stopDevicePolling();
    }
  };

  sidebarItems.forEach(item => {
    item.addEventListener('click', e => {
      e.preventDefault();
      const pageId = item.getAttribute('data-page');
      if (pageId) switchPage(pageId);
    });
  });

  document.querySelectorAll('.action-button[data-page]').forEach(btn => {
    btn.addEventListener('click', e => {
      e.preventDefault();
      switchPage(btn.getAttribute('data-page'));
    });
  });

  const hash = window.location.hash.substring(1);
  if (hash) switchPage(hash);
}

// ============================================================
// 查询按钮事件
// ============================================================
function initDeviceSearch() {
  document.getElementById('btnSearch')?.addEventListener('click', applyFilter);
  document.getElementById('btnReset')?.addEventListener('click', () => {
    ['filterCode','filterName','filterPoint'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
    const sel = document.getElementById('filterStatus');
    if (sel) sel.value = '';
    applyFilter();
  });
  // 回车查询
  ['filterCode','filterName','filterPoint'].forEach(id => {
    document.getElementById(id)?.addEventListener('keydown', e => {
      if (e.key === 'Enter') applyFilter();
    });
  });
}

// ============================================================
// 监测数据弹窗事件
// ============================================================
function initChartModal() {
  document.getElementById('chartModalClose')?.addEventListener('click', closeChartModal);
  document.getElementById('chartModalOverlay')?.addEventListener('click', e => {
    if (e.target === e.currentTarget) closeChartModal();
  });
  // 日期查询按鈕
  document.getElementById('mmDateApply')?.addEventListener('click', () => {
    loadMonitorData();
  });
}

// ============================================================
// 退出登录
// ============================================================
function logout() {
  localStorage.removeItem('authToken');
  localStorage.removeItem('userInfo');
  sessionStorage.removeItem('authToken');
  sessionStorage.removeItem('userInfo');
  window.location.href = 'login.html';
}

function initLogout() {
  document.getElementById('logoutButton')?.addEventListener('click', e => {
    e.preventDefault();
    if (confirm('确定要退出登录吗？')) logout();
  });
}

// ============================================================
// 工具函数
// ============================================================
function formatDate(date) {
  const p = n => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth()+1)}-${p(date.getDate())} ${p(date.getHours())}:${p(date.getMinutes())}`;
}

// ============================================================
// 初始化入口
// ============================================================
function init() {
  const token = localStorage.getItem('authToken') || sessionStorage.getItem('authToken');
  if (!token) { window.location.href = 'login.html'; return; }

  loadUserInfo();
  loadSystemStats();
  initPageNavigation();
  initLogout();
  initDeviceSearch();
  initChartModal();
}

init();
