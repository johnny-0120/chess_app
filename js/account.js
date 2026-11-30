// Google 登入（Google Identity Services）。登入後的 ID token 用來呼叫 /api/*。
const CLIENT_ID = '23465499742-u4krekjc6flh82ufecl8c718tp09pgp8.apps.googleusercontent.com';
const KEY = 'gcred';

let cred = null;           // { token, exp, name, email, picture }
let listeners = [];
let gisReady = null;

function load() {
  try {
    const c = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (c && c.token) cred = c;
  } catch (e) { cred = null; }
}
function save() {
  try { cred ? localStorage.setItem(KEY, JSON.stringify(cred)) : localStorage.removeItem(KEY); } catch (e) {}
}
function decode(jwt) {
  const b = jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b + '==='.slice((b.length + 3) % 4));
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
}
function emit() { for (const fn of listeners) fn(user()); }

function onCredential(res) {
  try {
    const p = decode(res.credential);
    cred = { token: res.credential, exp: p.exp * 1000, name: p.name || p.email, email: p.email, picture: p.picture || '' };
    save();
    emit();
  } catch (e) { console.error('Google 登入失敗', e); }
}

function loadGis() {
  if (gisReady) return gisReady;
  gisReady = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => {
      window.google.accounts.id.initialize({
        client_id: CLIENT_ID,
        callback: onCredential,
        auto_select: true,
        cancel_on_tap_outside: true,
        use_fedcm_for_prompt: true,
      });
      resolve(window.google.accounts.id);
    };
    s.onerror = () => reject(new Error('Google 登入載入失敗'));
    document.head.appendChild(s);
  });
  return gisReady;
}

const valid = () => !!(cred && cred.exp > Date.now() + 60000);

// 有登入過（token 可能過期）就回傳使用者資料
export function user() { return cred ? { name: cred.name, email: cred.email, picture: cred.picture, active: valid() } : null; }
export function onAccountChange(fn) { listeners.push(fn); }

export async function initAccount() {
  load();
  try {
    const id = await loadGis();
    // 登入過但 token 過期（約 1 小時）：靜默重新取得
    if (cred && !valid()) id.prompt();
  } catch (e) { console.warn(e.message); }
  emit();
}

export async function renderSignInButton(el, opts = {}) {
  if (!el) return;
  try {
    const id = await loadGis();
    el.innerHTML = '';
    window.google.accounts.id.renderButton(el, {
      type: opts.type || 'standard', theme: 'outline', size: opts.size || 'medium', text: 'signin_with', shape: 'pill', locale: 'zh-TW',
    });
    void id;
  } catch (e) { el.textContent = 'Google 登入暫時無法使用'; }
}

export function signOut() {
  if (cred && window.google) {
    try { window.google.accounts.id.disableAutoSelect(); } catch (e) {}
  }
  cred = null;
  save();
  emit();
}

// 需要 token 的 API；token 過期時先試著靜默更新
async function token() {
  if (valid()) return cred.token;
  if (!cred) return null;
  try { (await loadGis()).prompt(); } catch (e) {}
  for (let i = 0; i < 20 && !valid(); i++) await new Promise((r) => setTimeout(r, 300));
  return valid() ? cred.token : null;
}

export async function api(path, opts = {}) {
  const t = await token();
  if (!t) throw new Error('請先用 Google 登入');
  const r = await fetch(path, {
    ...opts,
    headers: { ...(opts.headers || {}), Authorization: 'Bearer ' + t, ...(opts.body ? { 'Content-Type': 'application/json' } : {}) },
  });
  if (r.status === 401) { throw new Error('登入已過期，請重新登入'); }
  if (!r.ok) throw new Error('伺服器錯誤（' + r.status + '）');
  return r.json();
}
