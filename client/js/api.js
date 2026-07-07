/**
 * API 接口模块
 * 用于与后端服务对接
 */

// 动态获取 API 基础 URL，支持局域网访问
const API_BASE_URL = `${window.location.protocol}//${window.location.host}/api`;

/**
 * 获取监测统计数据
 */
async function getMonitorStats() {
    try {
        const response = await fetch(`${API_BASE_URL}/monitor/stats`);
        const result = await response.json();
        if (result.success) {
            return result.data;
        } else {
            console.error('获取监测统计失败:', result.message);
            return [];
        }
    } catch (error) {
        console.error('API 请求失败:', error);
        return [];
    }
}

/**
 * 获取城市列表及地标
 */
async function getCities() {
    try {
        const response = await fetch(`${API_BASE_URL}/cities`);
        const result = await response.json();
        if (result.success) {
            return result.data;
        } else {
            console.error('获取城市列表失败:', result.message);
            return [];
        }
    } catch (error) {
        console.error('API 请求失败:', error);
        return [];
    }
}

/**
 * 获取地标详细信息
 * @param {string} id 地标 ID
 */
async function getLandmarkDetail(id) {
    try {
        const response = await fetch(`${API_BASE_URL}/landmarks/${id}`);
        const result = await response.json();
        if (result.success) {
            return result.data;
        } else {
            console.error('获取地标详情失败:', result.message);
            return null;
        }
    } catch (error) {
        console.error('API 请求失败:', error);
        return null;
    }
}

/**
 * 上报监测数据
 * @param {object} data 监测数据
 */
async function reportMonitorData(data) {
    try {
        const response = await fetch(`${API_BASE_URL}/monitor/data`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(data)
        });
        const result = await response.json();
        return result;
    } catch (error) {
        console.error('API 请求失败:', error);
        return { success: false, message: '网络错误' };
    }
}

/**
 * 更新监测统计面板
 */
async function updateMonitorStatsPanel() {
    const stats = await getMonitorStats();
    
    // 更新 DOM
    const statsContainer = document.querySelector('.monitor-stats');
    if (!statsContainer) return;
    
    // 清空现有内容（保留表头）
    const rows = statsContainer.querySelectorAll('.stats-row');
    rows.forEach(row => row.remove());
    
    // 添加新数据
    stats.forEach(item => {
        const row = document.createElement('div');
        row.className = 'stats-row';
        row.innerHTML = `
            <div><span class="crown bronze">${item.rank}</span></div>
            <div>${item.type}</div>
            <div>${item.count}</div>
            <div>${item.percentage.toFixed(1)}</div>
        `;
        statsContainer.appendChild(row);
    });
}

/**
 * 更新城市侧边栏
 */
async function updateCitySidebar() {
    const cities = await getCities();
    
    // 更新 DOM
    const sidebar = document.querySelector('.city-sidebar');
    if (!sidebar) return;
    
    // 清空现有内容
    sidebar.innerHTML = '<h3>城市导航</h3>';
    
    // 添加城市列表
    cities.forEach(city => {
        const cityDiv = document.createElement('div');
        cityDiv.className = 'city-item';
        cityDiv.innerHTML = `
            <h4>${city.name}</h4>
            <ul class="landmark-list">
                ${city.landmarks.map(landmark => `
                    <li data-id="${landmark.id}" data-lng="${landmark.lng}" data-lat="${landmark.lat}">
                        <span class="landmark-name">${landmark.name}</span>
                        <span class="landmark-status status-${landmark.status}">${landmark.status}</span>
                    </li>
                `).join('')}
            </ul>
        `;
        sidebar.appendChild(cityDiv);
        
        // 绑定点击事件
        cityDiv.querySelectorAll('.landmark-list li').forEach(li => {
            li.addEventListener('click', async () => {
                const id = li.dataset.id;
                const lng = parseFloat(li.dataset.lng);
                const lat = parseFloat(li.dataset.lat);
                
                // 地图跳转
                if (window.map) {
                    window.map.panTo(new T.LngLat(lng, lat));
                    window.map.setZoom(12);
                }
                
                // 获取详情并显示弹窗
                const detail = await getLandmarkDetail(id);
                if (detail) {
                    showLandmarkPopup(detail);
                }
            });
        });
    });
}

/**
 * 显示地标详情弹窗
 */
function showLandmarkPopup(detail) {
    // 这里可以使用原有的弹窗逻辑
    console.log('地标详情:', detail);
    alert(`${detail.name}\n状态: ${detail.status}\n监测点数: ${detail.monitorCount}`);
}

// ============================================================
// 监测统计面板 30 秒自动刷新
// ============================================================

/** 刷新间隔（毫秒） */
const STATS_REFRESH_INTERVAL = 30000;

/** 倒计时定时器 ID */
let _statsCountdownTimer = null;
/** 轮询定时器 ID */
let _statsPollTimer = null;
/** 当前倒计时剩余秒数 */
let _statsCountdown = STATS_REFRESH_INTERVAL / 1000;

/**
 * 更新倒计时显示
 * 会在 .monitor-panel 标题区域注入一个小标签显示剩余秒数
 */
function _updateCountdownDisplay() {
    let el = document.getElementById('stats-countdown');
    if (!el) {
        // 找到监测面板标题，在其后插入倒计时标签
        const title = document.querySelector('.monitor-panel .panel-title, .monitor-panel h3, .left-panel h3');
        if (title) {
            el = document.createElement('span');
            el.id = 'stats-countdown';
            el.style.cssText = [
                'font-size:11px',
                'color:rgba(100,180,255,0.7)',
                'margin-left:8px',
                'font-weight:normal',
                'letter-spacing:0.5px',
                'vertical-align:middle'
            ].join(';');
            title.appendChild(el);
        }
    }
    if (el) {
        el.textContent = `${_statsCountdown}s`;
    }
}

/**
 * 启动监测统计面板的 30 秒轮询
 * 立即执行一次，然后每 30 秒刷新一次，并显示倒计时
 */
function startStatsAutoRefresh() {
    // 先立即执行一次
    updateMonitorStatsPanel();

    // 启动倒计时显示（每秒更新）
    _statsCountdown = STATS_REFRESH_INTERVAL / 1000;
    _updateCountdownDisplay();
    _statsCountdownTimer = setInterval(() => {
        _statsCountdown--;
        if (_statsCountdown <= 0) {
            _statsCountdown = STATS_REFRESH_INTERVAL / 1000;
        }
        _updateCountdownDisplay();
    }, 1000);

    // 启动数据轮询（每 30 秒刷新一次）
    _statsPollTimer = setInterval(async () => {
        await updateMonitorStatsPanel();
    }, STATS_REFRESH_INTERVAL);

    console.log('[监测统计] 已启动 30 秒自动刷新');
}

/**
 * 停止监测统计面板的自动刷新（页面卸载时调用）
 */
function stopStatsAutoRefresh() {
    if (_statsCountdownTimer) { clearInterval(_statsCountdownTimer); _statsCountdownTimer = null; }
    if (_statsPollTimer)     { clearInterval(_statsPollTimer);     _statsPollTimer = null; }
    console.log('[监测统计] 已停止自动刷新');
}

// 页面卸载时清理定时器
window.addEventListener('beforeunload', stopStatsAutoRefresh);

// ============================================================
// 页面加载完成后初始化
// ============================================================
if (typeof window !== 'undefined') {
    window.addEventListener('DOMContentLoaded', () => {
        // 延迟加载，等待地图初始化完成
        setTimeout(() => {
            // 启动监测统计面板自动刷新（含首次加载）
            startStatsAutoRefresh();
            // 城市侧边栏只需加载一次
            updateCitySidebar();
        }, 2000);
    });
}
