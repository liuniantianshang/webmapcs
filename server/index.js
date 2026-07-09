import express from 'express';
import http from 'http';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import https from 'https';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

// 中间件
app.use(cors());
app.use(express.json());

// ============================================
// 静态文件服务
// ============================================

// 提供前端页面
app.use(express.static(path.join(__dirname, '../client')));

// 提供地图瓦片服务（关键：模拟天地图瓦片 URL 结构）
app.get('/tiles/:layer/wmts', (req, res) => {
  const { layer } = req.params;
  const { TILEMATRIX: z, TILEROW: y, TILECOL: x } = req.query;
  
  // 构建本地瓦片文件路径
  const tilePath = path.join(__dirname, '../tiles', layer, z, x, `${y}.png`);
  
  // 检查文件是否存在
  if (fs.existsSync(tilePath)) {
    res.sendFile(tilePath);
  } else {
    // 返回空白瓦片或 404
    res.status(404).send('Tile not found');
  }
});

// ============================================
// API 接口
// ============================================

// 模拟用户数据（实际应使用数据库）
const users = [
  {
    id: '1',
    username: 'admin',
    password: 'admin123', // 实际应使用加密存储
    role: '管理员',
    email: 'admin@example.com',
    department: '系统管理部',
    lastLogin: null
  },
  {
    id: '2',
    username: 'user',
    password: 'user123',
    role: '普通用户',
    email: 'user@example.com',
    department: '监测部门',
    lastLogin: null
  },
  {
    id: '3',
    username: 'liu',
    password: '123456',
    role: '管理员',
    email: 'liu@example.com',
    department: '系统管理部',
    lastLogin: null
  }
];



// 模拟 token 存储（实际应使用 JWT 或 Redis）
const tokens = new Map();

/**
 * POST /api/auth/login
 * 用户登录
 * 请求体：
 * {
 *   "username": "admin",
 *   "password": "admin123"
 * }
 */
app.post('/api/auth/login', (req, res) => {
  const { username, password } = req.body;
  
  // 验证必填字段
  if (!username || !password) {
    return res.status(400).json({
      success: false,
      message: '用户名和密码不能为空'
    });
  }
  
  // 查找用户
  const user = users.find(u => u.username === username);
  if (!user) {
    return res.status(401).json({
      success: false,
      message: '用户名或密码错误'
    });
  }
  
  // 验证密码
  if (user.password !== password) {
    return res.status(401).json({
      success: false,
      message: '用户名或密码错误'
    });
  }
  
  // 生成 token（实际应使用 JWT）
  const token = `token_${user.id}_${Date.now()}_${Math.random().toString(36).substr(2)}`;
  
  // 保存 token
  tokens.set(token, {
    userId: user.id,
    username: user.username,
    createdAt: new Date()
  });
  
  // 更新最后登录时间
  user.lastLogin = new Date().toISOString();
  
  // 返回用户信息（不包含密码）
  const { password: _, ...userInfo } = user;
  
  res.json({
    success: true,
    message: '登录成功',
    token,
    user: userInfo
  });
});

/**
 * POST /api/auth/validate
 * 验证 token 是否有效
 */
app.post('/api/auth/validate', (req, res) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      success: false,
      message: '未提供 token'
    });
  }
  
  const token = authHeader.substring(7);
  const tokenData = tokens.get(token);
  
  if (!tokenData) {
    return res.status(401).json({
      success: false,
      message: 'token 无效或已过期'
    });
  }
  
  res.json({
    success: true,
    message: 'token 有效'
  });
});

/**
 * GET /api/auth/userinfo
 * 获取当前用户信息
 */
app.get('/api/auth/userinfo', (req, res) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      success: false,
      message: '未登录'
    });
  }
  
  const token = authHeader.substring(7);
  const tokenData = tokens.get(token);
  
  if (!tokenData) {
    return res.status(401).json({
      success: false,
      message: 'token 无效或已过期'
    });
  }
  
  const user = users.find(u => u.id === tokenData.userId);
  if (!user) {
    return res.status(404).json({
      success: false,
      message: '用户不存在'
    });
  }
  
  const { password: _, ...userInfo } = user;
  
  res.json({
    success: true,
    user: userInfo
  });
});

/**
 * GET /api/stats/overview
 * 获取系统统计数据
 */
app.get('/api/stats/overview', (req, res) => {
  // 示例数据，实际应从数据库查询
  const stats = {
    totalDevices: 0,
    onlineDevices: 0,
    alertCount: 0,
    dataPoints: 0
  };
  
  res.json({
    success: true,
    stats
  });
});

/**
 * GET /api/monitor/stats
 * 获取监测统计数据（代理自 http://localhost:8000/api/markers）
 * 上游接口地址：http://localhost:8000/api/markers
 * 上游接口返回格式（示例）：
 * [
 *   { "type": "沉降", "count": 120 },
 *   { "type": "倾斜", "count": 85 },
 *   ...
 * ]
 * 本接口返回格式（前端期望）：
 * {
 *   "data": [
 *     { "rank": 1, "type": "沉降", "count": 120, "percentage": 35.5 },
 *     ...
 *   ]
 * }
 * ★ 如需修改上游地址，只需修改下方 UPSTREAM_URL 常量即可
 */
const MONITOR_STATS_UPSTREAM = 'http://localhost:8000/api/markers';

app.get('/api/monitor/stats', (req, res) => {
  // 向上游服务发起请求
  http.get(MONITOR_STATS_UPSTREAM, (upstreamRes) => {
    let rawData = '';

    upstreamRes.on('data', (chunk) => {
      rawData += chunk;
    });

    upstreamRes.on('end', () => {
      try {
        const upstream = JSON.parse(rawData);

        // ── 数据格式适配 ──────────────────────────────────────────────
        // 上游返回的是数组，每项包含 type 和 count 字段
        // 如果上游返回格式不同，请在此处调整字段映射
        const list = Array.isArray(upstream) ? upstream : (upstream.data || []);

        // 计算总数，用于算百分比
        const total = list.reduce((sum, item) => sum + (item.count || 0), 0);

        const stats = list.map((item, index) => ({
          rank: index + 1,
          type: item.type || item.name || `类型${index + 1}`,
          count: item.count || 0,
          percentage: total > 0 ? parseFloat(((item.count / total) * 100).toFixed(1)) : 0
        }));

        res.json({ success: true, data: stats });
      } catch (parseErr) {
        console.error('[monitor/stats] 解析上游响应失败:', parseErr.message);
        res.status(502).json({ success: false, message: '上游数据解析失败', error: parseErr.message });
      }
    });
  }).on('error', (err) => {
    // 上游不可达时，返回兜底的静态数据，避免前端白屏
    console.warn('[monitor/stats] 上游服务不可达，使用兜底数据:', err.message);
    const fallback = [
      { rank: 1, type: '沉降', count: 120, percentage: 35.5 },
      { rank: 2, type: '倾斜', count: 85,  percentage: 25.1 },
      { rank: 3, type: '裂缝', count: 63,  percentage: 18.6 },
      { rank: 4, type: '位移', count: 42,  percentage: 12.4 },
      { rank: 5, type: '其他', count: 28,  percentage: 8.4  }
    ];
    res.json({ success: true, data: fallback, fallback: true });
  });
});

/**
 * GET /api/cities
 * 获取城市列表及地标
 * 返回格式：
 * {
 *   "data": [
 *     {
 *       "id": "fuzhou",
 *       "name": "福州市",
 *       "center": [119.296, 26.074],
 *       "landmarks": [
 *         { "id": "1", "name": "三坊七巷", "lng": 119.296, "lat": 26.074, "status": "正常" },
 *         ...
 *       ]
 *     },
 *     ...
 *   ]
 * }
 */
app.get('/api/cities', (req, res) => {
  // 示例数据，实际应从数据库查询
  const cities = [
    {
      id: 'fuzhou',
      name: '福州市',
      center: [119.296, 26.074],
      landmarks: [
        { id: '1', name: '三坊七巷', lng: 119.296, lat: 26.074, status: '正常', monitorCount: 12 },
        { id: '2', name: '鼓山', lng: 119.396, lat: 26.084, status: '预警', monitorCount: 8 }
      ]
    },
    {
      id: 'xiamen',
      name: '厦门市',
      center: [118.089, 24.479],
      landmarks: [
        { id: '3', name: '鼓浪屿', lng: 118.065, lat: 24.448, status: '正常', monitorCount: 15 },
        { id: '4', name: '南普陀寺', lng: 118.089, lat: 24.445, status: '正常', monitorCount: 6 }
      ]
    },
    {
      id: 'quanzhou',
      name: '泉州市',
      center: [118.675, 24.874],
      landmarks: [
        { id: '5', name: '开元寺', lng: 118.585, lat: 24.908, status: '正常', monitorCount: 10 },
        { id: '6', name: '清源山', lng: 118.612, lat: 24.938, status: '正常', monitorCount: 7 }
      ]
    }
  ];
  
  res.json({
    success: true,
    data: cities
  });
});

/**
 * GET /api/landmarks/:id
 * 获取地标详细信息
 */
app.get('/api/landmarks/:id', (req, res) => {
  const { id } = req.params;
  
  // 示例数据
  const landmark = {
    id,
    name: '三坊七巷',
    lng: 119.296,
    lat: 26.074,
    city: '福州市',
    status: '正常',
    monitorCount: 12,
    monitorTypes: [
      { type: '沉降', count: 5, status: '正常' },
      { type: '倾斜', count: 4, status: '正常' },
      { type: '裂缝', count: 3, status: '预警' }
    ],
    lastUpdate: new Date().toISOString()
  };
  
  res.json({
    success: true,
    data: landmark
  });
});

/**
 * POST /api/monitor/data
 * 上报监测数据（供传感器设备调用）
 * 请求体：
 * {
 *   "landmarkId": "1",
 *   "type": "沉降",
 *   "value": 2.5,
 *   "unit": "mm",
 *   "timestamp": "2024-01-01T12:00:00Z"
 * }
 */
app.post('/api/monitor/data', (req, res) => {
  const { landmarkId, type, value, unit, timestamp } = req.body;
  
  // 验证必填字段
  if (!landmarkId || !type || value === undefined) {
    return res.status(400).json({
      success: false,
      message: '缺少必填字段'
    });
  }
  
  // 这里应该保存到数据库
  console.log('收到监测数据:', { landmarkId, type, value, unit, timestamp });
  
  res.json({
    success: true,
    message: '数据上报成功',
    data: { id: Date.now().toString() }
  });
});

// ============================================
// 真实API代理：jc.fzstack.com
// ============================================

/** 设备类型代码 → 中文映射 */
const DEVICE_TYPE_MAP = {
  'audible_and_visual_alarm': '声光报警器',
  'gnss': 'GNSS位移计',
  'crack_meter': '裂缝计',
  'inclinometer': '倾斜仪',
  'rain_gauge': '雨量计',
  'water_level': '水位计',
  'soil_moisture': '土壤含水率',
  'pore_pressure': '孔隙水压力计',
  'acceleration': '加速度计',
  'displacement': '位移计',
  'strain': '应变计',
  'stress': '应力计',
  'vibration': '振动传感器',
  'temperature': '温度计',
  'humidity': '湿度计'
};

/**
 * 向上游 API 发送 HTTPS POST 请求（Node.js 内置 https 模块）
 */
function upstreamPost(path, body, token) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body);
    const options = {
      hostname: 'jc.fzstack.com',
      port: 443,
      path,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(data),
        ...(token ? { 'Authorization': token } : {})
      },
      timeout: 15000
    };
    const req = https.request(options, (res) => {
      let raw = '';
      res.on('data', chunk => raw += chunk);
      res.on('end', () => {
        try { resolve(JSON.parse(raw)); }
        catch(e) { reject(new Error('JSON parse error: ' + raw.slice(0,200))); }
      });
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(); reject(new Error('Request timeout')); });
    req.write(data);
    req.end();
  });
}

/** Token 缓存（避免每次请求都重新获取） */
let _cachedToken = null;
let _tokenExpireAt = 0;

async function getUpstreamToken() {
  const now = Date.now();
  if (_cachedToken && now < _tokenExpireAt) return _cachedToken;
  const resp = await upstreamPost('/api/auth/getUserToken', {
    entity: { username: '江浩楠', password: 'Jhn@1234' }
  });
  if (!resp.success) throw new Error('获取上游token失败: ' + resp.msg);
  _cachedToken = resp.data.token_type + ' ' + resp.data.access_token;
  // 提前5分钟过期
  _tokenExpireAt = now + (resp.data.expires_in - 300) * 1000;
  console.log('[上游API] Token 已刷新，有效期:', resp.data.expires_in, 's');
  return _cachedToken;
}

/**
 * GET /api/devices
 * 代理到上游：获取设备列表（支持查询过滤）
 * 查询参数：?code=&name=&point=&status=
 */
app.get('/api/devices', async (req, res) => {
  try {
    const token = await getUpstreamToken();
    const upstream = await upstreamPost(
      '/api/device/device/queryDeviceListPage/v2',
      { entity: { dataShowcaseType: 'MONITOR', groupNameList: [], statisticsCycle: 'actual', statisticsRule: 'AVG' } },
      token
    );
    if (!upstream.success) {
      return res.json({ success: false, message: upstream.msg, devices: [], total: 0 });
    }
    const rawList = upstream.data?.resultList || [];
    // 映射字段
    let devices = rawList.map((item, idx) => ({
      id: idx + 1,
      deviceCode: item.deviceCode || '',
      sn: item.deviceSn || '',
      name: item.name || '',
      type: DEVICE_TYPE_MAP[item.deviceTypeCode] || item.deviceTypeCode || '未知',
      status: item.isReportShow ? '预警' : '正常',
      point: item.monitorPointName || ''
    }));
    // 查询过滤
    const { code, name, point, status } = req.query;
    if (code) devices = devices.filter(d => d.deviceCode.toLowerCase().includes(code.toLowerCase()));
    if (name) devices = devices.filter(d => d.name.toLowerCase().includes(name.toLowerCase()));
    if (point) devices = devices.filter(d => d.point.toLowerCase().includes(point.toLowerCase()));
    if (status) devices = devices.filter(d => d.status === status);
    res.json({ success: true, devices, total: devices.length });
  } catch (err) {
    console.error('[/api/devices] 错误:', err.message);
    res.json({ success: false, message: '获取设备列表失败: ' + err.message, devices: [], total: 0 });
  }
});

/**
 * GET /api/devices/:deviceCode/monitor-data
 * 代理到上游：获取设备监测数据（按天采样）
 * 查询参数：?startTime=毫秒时间戳&endTime=毫秒时间戳
 * 响应格式：{ success, data: { properties: [{groupName, propertyName, latestValue, latestFormatValue, records:[{date,value,formatValue}]}] } }
 */
app.get('/api/devices/:deviceCode/monitor-data', async (req, res) => {
  try {
    const { deviceCode } = req.params;
    const endTime = parseInt(req.query.endTime) || Date.now();
    const startTime = parseInt(req.query.startTime) || (endTime - 7 * 24 * 3600 * 1000);
    const token = await getUpstreamToken();
    const upstream = await upstreamPost(
      '/api/device/device/query/product-property-group/data',
      { entity: {
        dataShowcaseType: 'MONITOR',
        deviceCode,
        startTime,
        endTime,
        groupNameList: [],
        statisticsCycle: 'actual',
        statisticsRule: 'AVG'
      }},
      token
    );
    if (!upstream.success) {
      return res.json({ success: false, message: upstream.msg });
    }
    const rawProps = upstream.data?.properties || [];
    // 按天采样（每天取最后一条记录）
    const properties = rawProps.map(prop => {
      const records = prop.records || [];
      // 按天分组，取每天最后一条
      const dayMap = new Map();
      records.forEach(r => {
        const d = new Date(r.timestamp);
        const dayKey = `${d.getMonth()+1}月${d.getDate()}日`;
        dayMap.set(dayKey, { date: dayKey, value: r.value, formatValue: r.formatValue, timestamp: r.timestamp });
      });
      // 按时间戳排序
      const dailyRecords = Array.from(dayMap.values()).sort((a,b) => a.timestamp - b.timestamp);
      // 最新值（最后一条原始记录）
      const latest = records.length > 0 ? records[records.length - 1] : null;
      return {
        groupName: prop.groupName,
        propertyName: prop.propertyName,
        latestValue: latest?.value ?? null,
        latestFormatValue: latest?.formatValue ?? '',
        records: dailyRecords
      };
    });
    res.json({ success: true, data: { properties } });
  } catch (err) {
    console.error('[/api/devices/:deviceCode/monitor-data] 错误:', err.message);
    res.json({ success: false, message: '获取监测数据失败: ' + err.message });
  }
});

// ============================================
// 地图标签 API
// ============================================

/**
 * 标签存储（内存，重启后清空；实际应使用数据库）
 * 标签结构：{ id, level, name, lat, lng, parentId, buildingInfo, buildingUrl, remark, createdAt }
 */
let labelStore = [{ id: 'lb_1', level: 'city', name: '福州', lat: 26.05, lng: 119.3, parentId: null, buildingInfo: '', buildingUrl: '', remark: '', createdAt: new Date().toISOString() },
{ id: 'lb_2', level: 'county', name: '鼓楼区', lat: 26.08, lng: 119.3, parentId: 'lb_1', buildingInfo: '', buildingUrl: '', remark: '', createdAt: new Date().toISOString() },
{ id: 'lb_3', level: 'building', name: '三坊七巷', lat: 26.085680, lng: 119.292880, parentId: 'lb_2', buildingInfo: '历史文化街区', buildingUrl: 'https://zh.wikipedia.org/wiki/%E4%B8%89%E5%9D%8A%E4%B8%83%E5%B7%B7', remark: '', createdAt: new Date().toISOString() },
{ id: 'lb_4', level: 'county', name: '台江区', lat: 26.06, lng: 119.3, parentId: 'lb_1', buildingInfo: '', remark: '', createdAt: new Date().toISOString() },
{ id: 'lb_5', level: 'building', name: '上下杭', lat: 26.052378, lng: 119.304221, parentId: 'lb_2', buildingInfo: '历史文化街区', buildingUrl: 'https://zh.wikipedia.org/wiki/%E4%B8%89%E5%9D%8A%E4%B8%83%E5%B7%B7', remark: '', createdAt: new Date().toISOString() },
{ id: 'lb_6', level: 'building', name: '台江区市政府', lat: 26.06, lng: 119.3, parentId: 'lb_4', buildingInfo: '历史文化街区', buildingUrl: 'https://zh.wikipedia.org/wiki/%E4%B8%89%E5%9D%8A%E4%B8%83%E5%B7%B7', remark: '', createdAt: new Date().toISOString() },
];

/**
 * GET /api/labels
 * 获取所有地图标签
 */
app.get('/api/labels', (req, res) => {
  const { level, parentId } = req.query;
  let result = [...labelStore];
  if (level) result = result.filter(l => l.level === level);
  if (parentId !== undefined) result = result.filter(l => l.parentId === (parentId || null));
  res.json({ success: true, labels: result, total: result.length });
});

/**
 * POST /api/labels
 * 添加地图标签
 * 请求体：{ level, name, lat, lng, parentId, buildingInfo, buildingUrl, remark }
 */
app.post('/api/labels', (req, res) => {
  const { level, name, lat, lng, parentId, buildingInfo, buildingUrl, remark } = req.body;
  if (!level || !name || lat === undefined || lng === undefined) {
    return res.status(400).json({ success: false, message: '缺少必填字段：level, name, lat, lng' });
  }
  if (!['city','county','building'].includes(level)) {
    return res.status(400).json({ success: false, message: 'level 必须为 city/county/building' });
  }

  const latValue = parseFloat(lat);
  const lngValue = parseFloat(lng);
  if (Number.isNaN(latValue) || Number.isNaN(lngValue) || latValue < -90 || latValue > 90 || lngValue < -180 || lngValue > 180) {
    return res.status(400).json({ success: false, message: 'lat/lng 超出合法范围' });
  }

  const label = {
    id: 'lb_' + Date.now() + '_' + Math.random().toString(36).slice(2,7),
    level, name,
    lat: latValue, lng: lngValue,
    parentId: parentId || null,
    buildingInfo: buildingInfo || '',
    buildingUrl: buildingUrl || '',
    remark: remark || '',
    createdAt: new Date().toISOString()
  };
  labelStore.push(label);
  res.json({ success: true, label });
});

/**
 * PUT /api/labels/:id
 * 更新地图标签
 */
app.put('/api/labels/:id', (req, res) => {
  const idx = labelStore.findIndex(l => l.id === req.params.id);
  if (idx === -1) return res.status(404).json({ success: false, message: '标签不存在' });
  const allowed = ['name','parentId','buildingInfo','buildingUrl','remark'];
  allowed.forEach(k => { if (req.body[k] !== undefined) labelStore[idx][k] = req.body[k]; });

  if (req.body.lat !== undefined) {
    const latValue = parseFloat(req.body.lat);
    if (Number.isNaN(latValue) || latValue < -90 || latValue > 90) {
      return res.status(400).json({ success: false, message: 'lat 超出合法范围' });
    }
    labelStore[idx].lat = latValue;
  }

  if (req.body.lng !== undefined) {
    const lngValue = parseFloat(req.body.lng);
    if (Number.isNaN(lngValue) || lngValue < -180 || lngValue > 180) {
      return res.status(400).json({ success: false, message: 'lng 超出合法范围' });
    }
    labelStore[idx].lng = lngValue;
  }

  res.json({ success: true, label: labelStore[idx] });
});

/**
 * DELETE /api/labels/:id
 * 删除地图标签
 */
app.delete('/api/labels/:id', (req, res) => {
  const idx = labelStore.findIndex(l => l.id === req.params.id);
  if (idx === -1) return res.status(404).json({ success: false, message: '标签不存在' });
  labelStore.splice(idx, 1);
  // 同时删除所有子标签
  labelStore = labelStore.filter(l => l.parentId !== req.params.id);
  res.json({ success: true, message: '删除成功' });
});

// ============================================
// 错误处理
// ============================================

app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: '接口不存在'
  });
});

app.use((err, req, res, next) => {
  console.error('服务器错误:', err);
  res.status(500).json({
    success: false,
    message: '服务器内部错误'
  });
});

// ============================================
// 启动服务
// ============================================

app.listen(PORT, () => {
  console.log('='.repeat(60));
  console.log('福建省离线地图服务已启动');
  console.log('='.repeat(60));
  console.log(`地图访问地址: http://localhost:${PORT}`);
  console.log(`瓦片服务地址: http://localhost:${PORT}/tiles/:layer/wmts`);
  console.log(`API 接口地址: http://localhost:${PORT}/api/*`);
  console.log('');
  console.log('测试账号：');
  console.log('  管理员 - 用户名: admin  密码: admin123');
  console.log('  普通用户 - 用户名: user   密码: user123');
  console.log('='.repeat(60));
});
