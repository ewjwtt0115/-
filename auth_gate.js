/* ────────────────────────────────────────────────────────────
   우리 가족 전용 잠금 — Firebase 로그인 게이트 (ES5)
   · 모든 가족 웹 페이지 맨 앞에서 불러 온다.
   · 로그인 토큰은 이 도메인의 localStorage에 저장되어
     같은 주소의 다른 페이지에서도 그대로 쓰인다.
   · 비밀번호는 코드에 넣지 않는다. 화면에서 받아 Firebase에 확인만 한다.
   ──────────────────────────────────────────────────────────── */
(function () {
  var API_KEY = 'AIzaSyBRLhQ2psCk47afLTqqu6Rld2AFAi_0iNo';
  var EMAIL = 'family@ewjwtt.kr';
  var DB_HOST = 'family-f3144-default-rtdb.firebaseio.com';
  var K_ID = 'fb_id_token';
  var K_RT = 'fb_refresh_token';
  var K_EXP = 'fb_token_exp';
  var K_NAMES = 'profile_names_v1';
  var PROFILE_NAMES_URL = 'https://' + DB_HOST + '/dabin_fam_9a7k2p/profileNames.json';

  var token = '';
  var profileNames = null;
  var profileNamesReady = false;
  var nameListeners = [];
  var gateEl = null;
  var errEl = null;
  var btnEl = null;
  var inputEl = null;
  var busy = false;

  function readKey(k) {
    try { return localStorage.getItem(k) || ''; } catch (e) { return ''; }
  }
  function writeKey(k, v) {
    try { localStorage.setItem(k, v); } catch (e) {}
  }
  function dropKey(k) {
    try { localStorage.removeItem(k); } catch (e) {}
  }

  function applyTokens(idToken, refreshToken, expiresIn) {
    if (!idToken) return false;
    var ttl = parseInt(expiresIn, 10);
    if (!ttl || ttl < 60) ttl = 3600;
    token = idToken;
    writeKey(K_ID, idToken);
    if (refreshToken) writeKey(K_RT, refreshToken);
    writeKey(K_EXP, String((new Date()).getTime() + (ttl - 60) * 1000));
    return true;
  }

  function tokenFresh() {
    if (!token) return false;
    var exp = parseInt(readKey(K_EXP) || '0', 10);
    if (!exp) return false;
    return exp > (new Date()).getTime();
  }

  /* 만료된 토큰을 새로 받아 온다. sync=true 이면 페이지를 그리기 전에 기다린다. */
  function refreshToken(sync) {
    var rt = readKey(K_RT);
    if (!rt) return false;
    try {
      var x = new XMLHttpRequest();
      x.open('POST', 'https://securetoken.googleapis.com/v1/token?key=' + API_KEY, !sync);
      x.setRequestHeader('Content-Type', 'application/x-www-form-urlencoded');
      if (!sync) {
        x.onreadystatechange = function () {
          if (x.readyState !== 4) return;
          if (x.status >= 200 && x.status < 300) {
            try {
              var o = JSON.parse(x.responseText || '{}');
              applyTokens(o.id_token, o.refresh_token, o.expires_in);
            } catch (e) {}
          } else if (x.status === 400) {
            dropKey(K_RT);
            dropKey(K_ID);
            dropKey(K_EXP);
          }
        };
        x.send('grant_type=refresh_token&refresh_token=' + encodeURIComponent(rt));
        return true;
      }
      x.send('grant_type=refresh_token&refresh_token=' + encodeURIComponent(rt));
      if (x.status >= 200 && x.status < 300) {
        var d = JSON.parse(x.responseText || '{}');
        return applyTokens(d.id_token, d.refresh_token, d.expires_in);
      }
      dropKey(K_RT);
      dropKey(K_ID);
      dropKey(K_EXP);
      return false;
    } catch (e) {
      return false;
    }
  }

  /* 데이터베이스 주소에 지금 토큰을 붙여 준다. */
  function authUrl(url) {
    var u = String(url || '');
    if (u.indexOf(DB_HOST) === -1) return url;
    if (u.indexOf('auth=') !== -1) return url;
    if (!tokenFresh()) {
      refreshToken(true);
    }
    var t = token || '';
    if (!t) return url;
    return u + (u.indexOf('?') === -1 ? '?' : '&') + 'auth=' + encodeURIComponent(t);
  }

  /* ── 가족 이름 불러오기 ──
     공개된 HTML에는 이름을 적지 않고, 로그인한 뒤 잠긴 DB의 profileNames에서 읽어 온다.
     읽어 온 이름은 localStorage에 캐시하고, 페이지에는 __FAMILY_NAMES__ / __onFamilyNames__ 로 알려 준다. */
  function readCachedNames() {
    var raw = readKey(K_NAMES);
    if (!raw) return null;
    try {
      var o = JSON.parse(raw);
      if (o && (o.kid1 || o.kid2)) {
        return { kid1: String(o.kid1 || ''), kid2: String(o.kid2 || '') };
      }
    } catch (e) {}
    return null;
  }

  function notifyNameListeners() {
    var i, fn;
    var list = nameListeners;
    nameListeners = [];
    for (i = 0; i < list.length; i++) {
      try { list[i](profileNames); } catch (e) {}
    }
    try {
      if (typeof document.createEvent === 'function') {
        var ev = document.createEvent('Event');
        ev.initEvent('famnamesready', true, true);
        document.dispatchEvent(ev);
      }
    } catch (e) {}
  }

  function applyProfileNames(o) {
    if (!o || (!o.kid1 && !o.kid2)) return false;
    profileNames = { kid1: String(o.kid1 || ''), kid2: String(o.kid2 || '') };
    profileNamesReady = true;
    try {
      window.__FAMILY_NAMES__ = { kid1: profileNames.kid1, kid2: profileNames.kid2 };
      window.__FAMILY_NAMES_READY__ = true;
    } catch (e) {}
    writeKey(K_NAMES, JSON.stringify(profileNames));
    notifyNameListeners();
    return true;
  }

  function onFamilyNames(fn) {
    if (typeof fn !== 'function') return;
    if (profileNamesReady) {
      try { fn(profileNames); } catch (e) {}
    } else {
      nameListeners.push(fn);
    }
  }
  try { window.__onFamilyNames__ = onFamilyNames; } catch (e) {}

  function fetchProfileNames(sync) {
    if (!tokenFresh()) return false;
    try {
      var x = new XMLHttpRequest();
      x.open('GET', PROFILE_NAMES_URL, !sync);
      if (!sync) {
        x.onreadystatechange = function () {
          if (x.readyState !== 4) return;
          if (x.status >= 200 && x.status < 300) {
            try { applyProfileNames(JSON.parse(x.responseText || 'null')); } catch (e) {}
          }
        };
        x.send(null);
        return true;
      }
      x.send(null);
      if (x.status >= 200 && x.status < 300) {
        try { return applyProfileNames(JSON.parse(x.responseText || 'null')); } catch (e) { return false; }
      }
    } catch (e) {}
    return false;
  }

  /* 페이지가 쓰는 모든 요청(fetch, XMLHttpRequest, EventSource)에 토큰을 자동으로 붙인다. */
  try {
    var origFetch = window.fetch;
    if (typeof origFetch === 'function') {
      window.fetch = function (input, init) {
        if (typeof input === 'string') {
          input = authUrl(input);
        } else if (input && typeof input === 'object' && typeof input.url === 'string') {
          var nextUrl = authUrl(input.url);
          if (nextUrl !== input.url && typeof window.Request === 'function') {
            try { input = new window.Request(nextUrl, input); } catch (e2) {}
          }
        }
        return origFetch.call(window, input, init);
      };
    }
  } catch (e) {}

  try {
    var origOpen = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (method, url) {
      var args = [];
      for (var i = 0; i < arguments.length; i++) args.push(arguments[i]);
      args[1] = authUrl(url);
      return origOpen.apply(this, args);
    };
  } catch (e) {}

  /* 실시간 수신(EventSource)은 주소를 직접 넘기므로 따로 토큰을 붙인다. (ES5) */
  try {
    var OrigEventSource = window.EventSource;
    if (typeof OrigEventSource === 'function') {
      var AuthEventSource = function (url, config) {
        var u = url;
        if (typeof u === 'string') {
          u = authUrl(u);
        } else if (u && typeof u === 'object' && typeof u.href === 'string') {
          u = authUrl(u.href);
        }
        if (arguments.length > 1) return new OrigEventSource(u, config);
        return new OrigEventSource(u);
      };
      AuthEventSource.prototype = OrigEventSource.prototype;
      AuthEventSource.CONNECTING = OrigEventSource.CONNECTING;
      AuthEventSource.OPEN = OrigEventSource.OPEN;
      AuthEventSource.CLOSED = OrigEventSource.CLOSED;
      window.EventSource = AuthEventSource;
    }
  } catch (e) {}

  function setMsg(text, color) {
    if (!errEl) return;
    errEl.style.color = color || '#ffb4a2';
    errEl.innerHTML = text || '';
  }

  function buildGate() {
    gateEl = document.createElement('div');
    gateEl.id = 'familyGate';
    gateEl.setAttribute('style', [
      'position:fixed', 'left:0', 'top:0', 'right:0', 'bottom:0',
      'z-index:2147483000', 'display:flex', 'align-items:center', 'justify-content:center',
      'background:#1c2331', 'padding:24px',
      'font-family:-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Malgun Gothic",sans-serif'
    ].join(';'));

    var card = document.createElement('div');
    card.setAttribute('style', [
      'width:100%', 'max-width:340px', 'background:#fff9db', 'border:3px solid #1c2331',
      'border-radius:18px', 'box-shadow:0 10px 0 #0f1521', 'padding:22px 20px 20px',
      'text-align:center', 'box-sizing:border-box'
    ].join(';'));

    var ico = document.createElement('div');
    ico.setAttribute('style', 'font-size:34px;line-height:1;margin-bottom:8px;');
    ico.innerHTML = '🔒';
    card.appendChild(ico);

    var title = document.createElement('div');
    title.setAttribute('style', 'font-size:19px;font-weight:900;color:#1c2331;margin-bottom:6px;letter-spacing:-0.3px;');
    title.innerHTML = '우리 가족 전용 화면';
    card.appendChild(title);

    var sub = document.createElement('div');
    sub.setAttribute('style', 'font-size:12px;font-weight:600;color:#6b6250;line-height:1.5;margin-bottom:14px;');
    sub.innerHTML = '가족 공용 비밀번호를 넣어 주세요.<br>한 번 넣으면 이 기기에서는 다시 묻지 않아요.';
    card.appendChild(sub);

    inputEl = document.createElement('input');
    inputEl.type = 'password';
    inputEl.id = 'familyGatePw';
    inputEl.setAttribute('autocomplete', 'current-password');
    inputEl.setAttribute('placeholder', '비밀번호');
    inputEl.setAttribute('style', [
      'width:100%', 'box-sizing:border-box', 'padding:12px 14px', 'font-size:16px',
      'border:2px solid #1c2331', 'border-radius:12px', 'background:#fff',
      'color:#1c2331', 'outline:none', 'margin-bottom:10px', 'text-align:center'
    ].join(';'));
    card.appendChild(inputEl);

    btnEl = document.createElement('button');
    btnEl.type = 'button';
    btnEl.innerHTML = '열기';
    btnEl.setAttribute('style', [
      'width:100%', 'padding:12px 0', 'font-size:16px', 'font-weight:900',
      'background:#ffd43b', 'border:2px solid #1c2331', 'border-radius:12px',
      'color:#1c2331', 'cursor:pointer', 'box-shadow:0 4px 0 #1c2331'
    ].join(';'));
    card.appendChild(btnEl);

    errEl = document.createElement('div');
    errEl.id = 'familyGateMsg';
    errEl.setAttribute('style', 'min-height:18px;font-size:12px;font-weight:700;margin-top:10px;');
    card.appendChild(errEl);

    gateEl.appendChild(card);
    mount();
  }

  function mount() {
    if (!gateEl) return;
    var host = document.body || document.documentElement;
    if (!host) return;
    if (gateEl.parentNode !== host) host.appendChild(gateEl);
  }

  function unlock() {
    if (gateEl && gateEl.parentNode) gateEl.parentNode.removeChild(gateEl);
    gateEl = null;
    try { document.documentElement.style.overflow = ''; } catch (e) {}
  }

  function submit() {
    if (busy) return;
    var pw = inputEl ? String(inputEl.value || '') : '';
    if (!pw) { setMsg('비밀번호를 넣어 주세요.'); return; }
    busy = true;
    if (btnEl) { btnEl.innerHTML = '확인 중…'; btnEl.style.opacity = '0.7'; }
    setMsg('');

    var x = new XMLHttpRequest();
    x.open('POST', 'https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=' + API_KEY, true);
    x.setRequestHeader('Content-Type', 'application/json');
    x.onreadystatechange = function () {
      if (x.readyState !== 4) return;
      busy = false;
      if (btnEl) { btnEl.innerHTML = '열기'; btnEl.style.opacity = '1'; }
      if (x.status >= 200 && x.status < 300) {
        var ok = false;
        try {
          var o = JSON.parse(x.responseText || '{}');
          ok = applyTokens(o.idToken, o.refreshToken, o.expiresIn);
        } catch (e) { ok = false; }
        if (ok) {
          setMsg('열렸어요! 잠시만요…', '#2f9e44');
          fetchProfileNames(true);
          unlock();
          try { window.location.reload(); } catch (e) {}
          return;
        }
        setMsg('다시 한 번 넣어 주세요.');
        return;
      }
      var m = '';
      try {
        var d = JSON.parse(x.responseText || '{}');
        m = (d && d.error && d.error.message) || '';
      } catch (e) { m = ''; }
      if (m === 'TOO_MANY_ATTEMPTS_TRY_LATER') setMsg('잠시 뒤에 다시 넣어 주세요.');
      else if (m === 'EMAIL_NOT_FOUND' || m === 'INVALID_PASSWORD' || m === 'INVALID_LOGIN_CREDENTIALS') setMsg('비밀번호가 맞지 않아요.');
      else setMsg('연결을 확인하고 다시 넣어 주세요.');
    };
    x.onerror = function () {
      busy = false;
      if (btnEl) { btnEl.innerHTML = '열기'; btnEl.style.opacity = '1'; }
      setMsg('인터넷 연결을 확인해 주세요.');
    };
    try {
      x.send(JSON.stringify({ email: EMAIL, password: pw, returnSecureToken: true }));
    } catch (e) {
      busy = false;
      setMsg('연결할 수 없어요. 잠시 뒤 다시 해 주세요.');
    }
  }

  function startGate() {
    buildGate();
    try { document.documentElement.style.overflow = 'hidden'; } catch (e) {}
    if (btnEl) {
      btnEl.onclick = submit;
    }
    if (inputEl) {
      inputEl.onkeydown = function (ev) {
        var e = ev || window.event;
        if (e && (e.key === 'Enter' || e.keyCode === 13)) {
          if (e.preventDefault) e.preventDefault();
          submit();
          return false;
        }
        return true;
      };
    }
    if (document.body) mount();
  }

  /* ── 시작 ── */
  try {
    window.__FAMILY_NAMES__ = null;
    window.__FAMILY_NAMES_READY__ = false;
  } catch (e) {}
  var _cachedNames = readCachedNames();
  if (_cachedNames) {
    profileNames = _cachedNames;
    profileNamesReady = true;
    try {
      window.__FAMILY_NAMES__ = { kid1: _cachedNames.kid1, kid2: _cachedNames.kid2 };
      window.__FAMILY_NAMES_READY__ = true;
    } catch (e) {}
  }
  token = readKey(K_ID);
  if (!tokenFresh()) {
    var rt = readKey(K_RT);
    if (rt) {
      refreshToken(true);
    }
  }
  if (!tokenFresh()) {
    if (document.readyState === 'loading') {
      startGate();
      document.addEventListener('DOMContentLoaded', function () {
        if (gateEl) mount();
      });
    } else {
      startGate();
    }
  }

  if (tokenFresh()) {
    fetchProfileNames(false);
  }

  /* 한 시간이 지나면 조용히 토큰을 갱신해 둔다 */
  try {
    window.setInterval(function () {
      if (!tokenFresh()) refreshToken(false);
    }, 1200000);
  } catch (e) {}
})();
