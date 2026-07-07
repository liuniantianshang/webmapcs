/**
 * 登录页面逻辑
 * 处理用户登录、会话管理和表单验证
 */

// 动态获取 API 基础 URL
const API_BASE_URL = `${window.location.protocol}//${window.location.host}/api`;

// DOM 元素
const loginForm = document.getElementById('loginForm');
const usernameInput = document.getElementById('username');
const passwordInput = document.getElementById('password');
const rememberMeCheckbox = document.getElementById('rememberMe');
const loginButton = loginForm.querySelector('.login-button');
const buttonText = loginButton.querySelector('.button-text');
const buttonLoading = loginButton.querySelector('.button-loading');
const errorMessage = document.getElementById('errorMessage');

/**
 * 初始化：检查是否已登录
 */
function init() {
    // 检查是否已有登录会话
    const token = localStorage.getItem('authToken') || sessionStorage.getItem('authToken');
    if (token) {
        // 验证 token 是否有效
        validateToken(token).then(isValid => {
            if (isValid) {
                // 已登录，跳转到首页
                window.location.href = 'dashboard.html';
            }
        });
    }
    
    // 自动填充记住的用户名
    const rememberedUsername = localStorage.getItem('rememberedUsername');
    if (rememberedUsername) {
        usernameInput.value = rememberedUsername;
        rememberMeCheckbox.checked = true;
    }
}

/**
 * 验证 token 是否有效
 */
async function validateToken(token) {
    try {
        const response = await fetch(`${API_BASE_URL}/auth/validate`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            }
        });
        return response.ok;
    } catch (error) {
        console.error('Token 验证失败:', error);
        return false;
    }
}

/**
 * 显示错误消息
 */
function showError(message) {
    errorMessage.textContent = message;
    errorMessage.style.display = 'flex';
    
    // 3秒后自动隐藏
    setTimeout(() => {
        errorMessage.style.display = 'none';
    }, 3000);
}

/**
 * 设置按钮加载状态
 */
function setButtonLoading(isLoading) {
    if (isLoading) {
        buttonText.style.display = 'none';
        buttonLoading.style.display = 'flex';
        loginButton.disabled = true;
    } else {
        buttonText.style.display = 'inline';
        buttonLoading.style.display = 'none';
        loginButton.disabled = false;
    }
}

/**
 * 处理登录表单提交
 */
loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    
    // 隐藏之前的错误消息
    errorMessage.style.display = 'none';
    
    // 获取表单数据
    const username = usernameInput.value.trim();
    const password = passwordInput.value;
    const rememberMe = rememberMeCheckbox.checked;
    
    // 前端验证
    if (!username) {
        showError('请输入用户名');
        usernameInput.focus();
        return;
    }
    
    if (!password) {
        showError('请输入密码');
        passwordInput.focus();
        return;
    }
    
    if (password.length < 6) {
        showError('密码长度不能少于6位');
        passwordInput.focus();
        return;
    }
    
    // 设置加载状态
    setButtonLoading(true);
    
    try {
        // 发送登录请求
        const response = await fetch(`${API_BASE_URL}/auth/login`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ username, password })
        });
        
        const data = await response.json();
        
        if (response.ok && data.success) {
            // 登录成功
            const { token, user } = data;
            
            // 保存 token 和用户信息
            if (rememberMe) {
                // 记住我：保存到 localStorage（持久化）
                localStorage.setItem('authToken', token);
                localStorage.setItem('userInfo', JSON.stringify(user));
                localStorage.setItem('rememberedUsername', username);
            } else {
                // 不记住：保存到 sessionStorage（会话级）
                sessionStorage.setItem('authToken', token);
                sessionStorage.setItem('userInfo', JSON.stringify(user));
                localStorage.removeItem('rememberedUsername');
            }
            
            // 跳转到首页
            window.location.href = 'dashboard.html';
        } else {
            // 登录失败
            showError(data.message || '用户名或密码错误');
            setButtonLoading(false);
        }
    } catch (error) {
        console.error('登录请求失败:', error);
        showError('网络错误，请检查服务器连接');
        setButtonLoading(false);
    }
});

/**
 * 回车键快速登录
 */
document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !loginButton.disabled) {
        loginForm.dispatchEvent(new Event('submit'));
    }
});

/**
 * 忘记密码（暂时只是提示）
 */
document.querySelector('.forgot-password').addEventListener('click', (e) => {
    e.preventDefault();
    alert('请联系系统管理员重置密码');
});

// 页面加载时初始化
init();
