(function () {
  'use strict';

  /* ============================================================
     LUVIA CHAT WIDGET — Sala Global con Google Auth
     Modular: no modifica el resto del sitio.
     Uso: <script src="./chat/widget.js" defer></script>
     ============================================================ */

  const FIREBASE_VERSION = '10.7.1';

  const FIREBASE_CONFIG = {
    apiKey: "AIzaSyAGgHHnbWP-bUE8hy318FXfrtEyT2310ZM",
    authDomain: "chat-30dcb.firebaseapp.com",
    projectId: "chat-30dcb",
    storageBucket: "chat-30dcb.firebasestorage.app",
    messagingSenderId: "103850900362",
    appId: "1:103850900362:web:54c2a80e8ad99893b6e673"
  };

  // Ruta base del widget (para cargar widget.css)
  const WIDGET_BASE = (function () {
    const scripts = document.querySelectorAll('script[src]');
    for (const s of scripts) {
      if (s.src.includes('widget.js')) {
        return s.src.replace('widget.js', '');
      }
    }
    return './chat/';
  })();

  let db, auth;
  let currentUser = null;
  let messagesUnsub = null;
  let usersUnsub = null;
  let presenceInterval = null;
  let unreadCount = 0;
  let windowOpen = false;
  let originalTitle = document.title;
  let titleBlinkInterval = null;

  /* ── Loader helpers ──────────────────────────────────────── */
  function loadCSS() {
    if (document.getElementById('lc-styles')) return;
    const link = document.createElement('link');
    link.id = 'lc-styles';
    link.rel = 'stylesheet';
    link.href = WIDGET_BASE + 'widget.css';
    document.head.appendChild(link);
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = reject;
      document.head.appendChild(s);
    });
  }

  async function loadFirebase() {
    const base = `https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/`;
    await loadScript(base + 'firebase-app-compat.js');
    await Promise.all([
      loadScript(base + 'firebase-auth-compat.js'),
      loadScript(base + 'firebase-firestore-compat.js')
    ]);
    if (!firebase.apps.length) firebase.initializeApp(FIREBASE_CONFIG);
    db = firebase.firestore();
    auth = firebase.auth();
  }

  /* ── Fallback avatar SVG (si no hay foto de Google) ─────── */
  const FALLBACK_AVATAR = `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 40'%3E%3Ccircle cx='20' cy='20' r='20' fill='%23161b22'/%3E%3Ccircle cx='20' cy='16' r='8' fill='%2300ff88'/%3E%3Cellipse cx='20' cy='38' rx='14' ry='10' fill='%2300ff88'/%3E%3C/svg%3E`;

  /* ── HTML del widget ─────────────────────────────────────── */
  function injectHTML() {
    if (document.getElementById('lc-root')) return;

    const root = document.createElement('div');
    root.id = 'lc-root';
    root.innerHTML = `

      <!-- ===== BARRA INFERIOR ===== -->
      <div id="lc-bar">
        <div id="lc-bar-left">
          <button id="lc-bar-toggle" class="lc-bar-btn" title="Abrir Chat Global">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z"/></svg>
            <span>Chat</span>
            <div id="lc-notif-badge" class="lc-hidden">0</div>
          </button>
          <div id="lc-online-pill">
            <span class="lc-pulse-dot"></span>
            <span id="lc-count-num">0</span>
            <span>online</span>
          </div>
        </div>
        <div id="lc-bar-right">
          <div id="lc-user-area">
            <!-- dinámico -->
          </div>
        </div>
      </div>

      <!-- ===== VENTANA DE CHAT ===== -->
      <div id="lc-window" class="lc-hidden">

        <!-- Header -->
        <div id="lc-win-header">
          <div id="lc-win-title">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="15" height="15"><path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z"/></svg>
            Chat Global
            <span id="lc-win-online-count"></span>
          </div>
          <div id="lc-win-actions">
            <button id="lc-btn-users" title="Usuarios conectados">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="14" height="14"><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 00-3-3.87"/><path d="M16 3.13a4 4 0 010 7.75"/></svg>
            </button>
            <button id="lc-btn-minimize" title="Minimizar">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" width="14" height="14"><line x1="5" y1="12" x2="19" y2="12"/></svg>
            </button>
            <button id="lc-btn-close" title="Cerrar" class="lc-btn-close-x">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" width="13" height="13"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>
        </div>

        <!-- Cuerpo -->
        <div id="lc-win-body">

          <!-- Lista de mensajes -->
          <div id="lc-messages-area">
            <div id="lc-messages-list">
              <div class="lc-welcome-msg">
                <div class="lc-welcome-icon">💬</div>
                <p>¡Bienvenid@ al chat de <strong>Luvia GG</strong>!</p>
                <p class="lc-welcome-sub">Iniciá sesión para enviar mensajes.</p>
              </div>
            </div>
            <div id="lc-typing-bar" class="lc-hidden">
              <span id="lc-typing-text"></span>
              <span class="lc-typing-dots"><span></span><span></span><span></span></span>
            </div>
          </div>

          <!-- Panel de usuarios online -->
          <div id="lc-users-panel" class="lc-hidden">
            <div class="lc-panel-title">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="13" height="13"><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/></svg>
              Conectados
            </div>
            <div id="lc-users-list">
              <div class="lc-users-empty">Sin usuarios aún</div>
            </div>
          </div>

        </div>

        <!-- Footer -->
        <div id="lc-win-footer">
          <!-- Input (visible solo si está logueado) -->
          <div id="lc-input-area" class="lc-hidden">
            <input id="lc-input" type="text" placeholder="Escribí un mensaje..." maxlength="400" autocomplete="off" spellcheck="true">
            <button id="lc-btn-send" title="Enviar (Enter)">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" width="16" height="16"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>
            </button>
          </div>
          <!-- Login prompt (visible si NO está logueado) -->
          <div id="lc-auth-area">
            <button id="lc-btn-login-win">
              <svg viewBox="0 0 24 24" width="16" height="16" xmlns="http://www.w3.org/2000/svg"><path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/><path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/><path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" fill="#FBBC05"/><path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/></svg>
              Iniciar sesión con Google
            </button>
          </div>
        </div>

      </div>

    `;
    document.body.appendChild(root);
  }

  /* ── Helpers ──────────────────────────────────────────────── */
  function escapeHtml(text) {
    return String(text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatTime(ts) {
    if (!ts) return '';
    const date = ts.toDate ? ts.toDate() : new Date(ts);
    const now = new Date();
    const diff = Math.floor((now - date) / 1000);
    if (diff < 5)   return 'ahora';
    if (diff < 60)  return `${diff}s`;
    if (diff < 3600) return `${Math.floor(diff / 60)}m`;
    if (diff < 86400) return date.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
    return date.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' });
  }

  function safePhoto(url) {
    return url || FALLBACK_AVATAR;
  }

  /* ── Render mensaje individual ───────────────────────────── */
  function buildMessageEl(msg) {
    const isMine = currentUser && msg.uid === currentUser.uid;
    const name   = escapeHtml(msg.displayName || 'Usuario');
    const photo  = safePhoto(msg.photoURL);
    const text   = escapeHtml(msg.text);
    const ts     = formatTime(msg.timestamp);

    const div = document.createElement('div');
    div.className = 'lc-msg' + (isMine ? ' lc-mine' : ' lc-other');

    if (isMine) {
      div.innerHTML = `
        <div class="lc-bubble-wrap">
          <span class="lc-sender lc-sender-mine">${name}</span>
          <div class="lc-bubble">${text}</div>
          <span class="lc-ts">${ts}</span>
        </div>`;
    } else {
      div.innerHTML = `
        <img class="lc-avatar-sm" src="${photo}" alt=""
             onerror="this.src='${FALLBACK_AVATAR}'">
        <div class="lc-bubble-wrap">
          <span class="lc-sender">${name}</span>
          <div class="lc-bubble">${text}</div>
          <span class="lc-ts">${ts}</span>
        </div>`;
    }
    return div;
  }

  /* ── Scroll al fondo ─────────────────────────────────────── */
  function scrollBottom(force) {
    const area = document.getElementById('lc-messages-area');
    if (!area) return;
    // Solo scroll automático si ya estaba cerca del fondo o se fuerza
    const nearBottom = area.scrollHeight - area.scrollTop - area.clientHeight < 120;
    if (force || nearBottom) {
      setTimeout(() => { area.scrollTop = area.scrollHeight; }, 30);
    }
  }

  /* ── Notificación de título ──────────────────────────────── */
  function startTitleBlink(count) {
    if (titleBlinkInterval) return;
    let toggle = true;
    titleBlinkInterval = setInterval(() => {
      document.title = toggle ? `(${count}) 💬 Nuevo mensaje` : originalTitle;
      toggle = !toggle;
    }, 1000);
  }

  function stopTitleBlink() {
    if (titleBlinkInterval) {
      clearInterval(titleBlinkInterval);
      titleBlinkInterval = null;
    }
    document.title = originalTitle;
  }

  /* ── Subscripción mensajes (re-render completo en cada snapshot) ── */
  let lastMsgCount = 0;

  function subscribeMessages() {
    if (messagesUnsub) {
      messagesUnsub();
      messagesUnsub = null;
    }
    const list = document.getElementById('lc-messages-list');
    if (!list) return;

    messagesUnsub = db.collection('chat-messages')
      .orderBy('timestamp', 'asc')
      .limitToLast(80)
      .onSnapshot(snapshot => {
        // Preservar scroll: ¿el usuario estaba cerca del fondo?
        const area  = document.getElementById('lc-messages-area');
        const atBottom = !area ||
          (area.scrollHeight - area.scrollTop - area.clientHeight < 130);

        // Re-render completo (simple y libre de bugs de estado)
        list.innerHTML = '';
        if (snapshot.empty) {
          list.innerHTML = `<div class="lc-empty-chat">
            <div class="lc-welcome-icon">✨</div>
            <p>¡Sé el primero en escribir!</p>
          </div>`;
          lastMsgCount = 0;
          return;
        }

        snapshot.forEach(doc => list.appendChild(buildMessageEl(doc.data())));

        // Notificación de mensajes nuevos (solo cuando la ventana está cerrada)
        const newCount = snapshot.size;
        if (!windowOpen && newCount > lastMsgCount && lastMsgCount > 0) {
          const diff = newCount - lastMsgCount;
          unreadCount += diff;
          const badge = document.getElementById('lc-notif-badge');
          if (badge) { badge.textContent = unreadCount; badge.classList.remove('lc-hidden'); }
          startTitleBlink(unreadCount);
        }
        lastMsgCount = newCount;

        // Scroll al fondo si corresponde
        if (atBottom) scrollBottom(false);

      }, err => console.error('[LuviaChat] Firestore error:', err));
  }

  /* ── Subscripción usuarios online ───────────────────────── */
  function subscribeUsers() {
    if (usersUnsub) return;
    const usersList = document.getElementById('lc-users-list');
    const countEl = document.getElementById('lc-count-num');
    const winCount = document.getElementById('lc-win-online-count');

    usersUnsub = db.collection('online-users')
      .where('online', '==', true)
      .onSnapshot(snapshot => {
        const users = [];
        snapshot.forEach(doc => users.push(doc.data()));

        // Contar
        countEl.textContent = users.length;
        if (winCount) winCount.textContent = users.length ? `• ${users.length}` : '';

        // Render lista
        if (!usersList) return;
        if (users.length === 0) {
          usersList.innerHTML = '<div class="lc-users-empty">Sin usuarios conectados</div>';
          return;
        }
        usersList.innerHTML = '';
        users.forEach(u => {
          const item = document.createElement('div');
          item.className = 'lc-user-item';
          item.innerHTML = `
            <div class="lc-user-av-wrap">
              <img src="${safePhoto(u.photoURL)}" alt="" onerror="this.src='${FALLBACK_AVATAR}'">
              <span class="lc-online-dot"></span>
            </div>
            <span class="lc-user-label">${escapeHtml(u.displayName || 'Usuario')}</span>
          `;
          usersList.appendChild(item);
        });
      }, err => console.error('[LuviaChat] Users error:', err));
  }

  /* ── Enviar mensaje ──────────────────────────────────────── */
  async function sendMessage() {
    if (!currentUser) return;
    const input = document.getElementById('lc-input');
    const text = (input.value || '').trim();
    if (!text) return;
    input.value = '';
    input.focus();

    try {
      await db.collection('chat-messages').add({
        uid: currentUser.uid,
        displayName: currentUser.displayName || 'Usuario',
        photoURL: currentUser.photoURL || '',
        text: text,
        timestamp: firebase.firestore.FieldValue.serverTimestamp()
      });
    } catch (e) {
      console.error('[LuviaChat] Error al enviar:', e);
    }
  }

  /* ── Presencia online ────────────────────────────────────── */
  async function setOnline(user) {
    try {
      await db.collection('online-users').doc(user.uid).set({
        uid: user.uid,
        displayName: user.displayName || 'Usuario',
        photoURL: user.photoURL || '',
        online: true,
        lastSeen: firebase.firestore.FieldValue.serverTimestamp()
      }, { merge: true });

      // Heartbeat cada 45 segundos
      if (presenceInterval) clearInterval(presenceInterval);
      presenceInterval = setInterval(async () => {
        try {
          await db.collection('online-users').doc(user.uid).update({
            lastSeen: firebase.firestore.FieldValue.serverTimestamp()
          });
        } catch (e) {}
      }, 45000);

      // Offline al cerrar tab
      window.addEventListener('beforeunload', () => setOffline(user.uid));
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
          // Tab oculta: no hacemos nada (el heartbeat se detiene solo si el tab se cierra)
        }
      });
    } catch (e) {
      console.error('[LuviaChat] Presence error:', e);
    }
  }

  function setOffline(uid) {
    // Beacon es más confiable en beforeunload
    const data = JSON.stringify({ uid });
    if (navigator.sendBeacon) {
      // Fallback: simplemente actualizamos sincrónicamente (Firestore no soporta sendBeacon)
    }
    try {
      db.collection('online-users').doc(uid).update({ online: false });
    } catch (e) {}
  }

  /* ── Google Login ────────────────────────────────────────── */
  async function loginWithGoogle() {
    const provider = new firebase.auth.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    try {
      await auth.signInWithPopup(provider);
    } catch (e) {
      if (e.code !== 'auth/popup-closed-by-user') {
        console.error('[LuviaChat] Login error:', e);
      }
    }
  }

  async function logout() {
    if (currentUser) {
      await setOffline(currentUser.uid);
      if (presenceInterval) clearInterval(presenceInterval);
    }
    try { await auth.signOut(); } catch (e) {}
  }

  /* ── UI de autenticación ─────────────────────────────────── */
  function updateAuthUI(user) {
    const userArea = document.getElementById('lc-user-area');
    const inputArea = document.getElementById('lc-input-area');
    const authArea = document.getElementById('lc-auth-area');

    if (user) {
      const firstName = (user.displayName || 'Usuario').split(' ')[0];
      userArea.innerHTML = `
        <img class="lc-bar-av" src="${safePhoto(user.photoURL)}" alt="${escapeHtml(firstName)}" title="${escapeHtml(user.displayName || '')}" onerror="this.src='${FALLBACK_AVATAR}'">
        <span class="lc-bar-name">${escapeHtml(firstName)}</span>
        <button class="lc-logout-btn" id="lc-logout-btn" title="Cerrar sesión">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="13" height="13"><path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
        </button>
      `;
      document.getElementById('lc-logout-btn')?.addEventListener('click', logout);
      inputArea?.classList.remove('lc-hidden');
      authArea?.classList.add('lc-hidden');
    } else {
      userArea.innerHTML = '';
      inputArea?.classList.add('lc-hidden');
      authArea?.classList.remove('lc-hidden');
    }
  }

  /* ── Abrir / cerrar ventana ──────────────────────────────── */
  function openWindow() {
    const win = document.getElementById('lc-window');
    if (!win) return;
    win.classList.remove('lc-hidden');
    windowOpen = true;

    // Reset contador de no leídos
    unreadCount = 0;
    document.getElementById('lc-notif-badge')?.classList.add('lc-hidden');
    stopTitleBlink();

    // SIEMPRE refrescar el estado de auth UI al abrir
    // (evita que el área de input quede oculta tras cerrar y reabrir)
    updateAuthUI(currentUser);

    // Forzar re-render limpio de mensajes al reabrir
    // (cancela la sub anterior y crea una nueva para re-renderizar)
    if (messagesUnsub) {
      messagesUnsub();
      messagesUnsub = null;
    }
    subscribeMessages();

    setTimeout(() => scrollBottom(true), 150);

    // Focus al input si está logueado
    const input = document.getElementById('lc-input');
    if (input && currentUser) setTimeout(() => input.focus(), 200);
  }

  function closeWindow() {
    document.getElementById('lc-window')?.classList.add('lc-hidden');
    windowOpen = false;
  }

  /* ── Eventos ─────────────────────────────────────────────── */
  function initEvents() {
    // Toggle ventana
    document.getElementById('lc-bar-toggle')?.addEventListener('click', () => {
      if (windowOpen) closeWindow(); else openWindow();
    });

    // Cerrar / minimizar
    document.getElementById('lc-btn-close')?.addEventListener('click', closeWindow);
    document.getElementById('lc-btn-minimize')?.addEventListener('click', closeWindow);

    // Toggle panel de usuarios
    document.getElementById('lc-btn-users')?.addEventListener('click', () => {
      document.getElementById('lc-users-panel')?.classList.toggle('lc-hidden');
    });

    // Login desde ventana
    document.getElementById('lc-btn-login-win')?.addEventListener('click', loginWithGoogle);

    // Enviar mensaje
    document.getElementById('lc-btn-send')?.addEventListener('click', sendMessage);
    document.getElementById('lc-input')?.addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendMessage();
      }
    });

    // Indicador de escritura (debounced)
    let typingTimeout;
    document.getElementById('lc-input')?.addEventListener('input', () => {
      if (!currentUser) return;
      clearTimeout(typingTimeout);
      typingTimeout = setTimeout(() => {}, 2000);
    });
  }

  /* ── Auth state ──────────────────────────────────────────── */
  function initAuth() {
    auth.onAuthStateChanged(async user => {
      currentUser = user;
      updateAuthUI(user);

      if (user) {
        await setOnline(user);
        // Si la ventana ya está abierta, refrescar mensajes con el nuevo contexto (mío vs otro)
        if (windowOpen && messagesUnsub) {
          messagesUnsub();
          messagesUnsub = null;
          subscribeMessages();
        }
      } else {
        if (presenceInterval) clearInterval(presenceInterval);
      }
    });
  }

  /* ── Init ────────────────────────────────────────────────── */
  async function init() {
    loadCSS();
    await loadFirebase();
    injectHTML();
    initEvents();
    initAuth();
    subscribeUsers();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();
