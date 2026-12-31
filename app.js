(() => {
  'use strict';

  const PEER_PREFIX = 'shareroom-v1-';
  const ICE_SERVERS = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' }
  ];

  const QUALITY_PRESETS = {
    '720p30': { width: 1280, height: 720, frameRate: 30, label: '720p 30FPS' },
    '720p60': { width: 1280, height: 720, frameRate: 60, label: '720p 60FPS' },
    '1080p30': { width: 1920, height: 1080, frameRate: 30, label: '1080p 30FPS' },
    '1080p60': { width: 1920, height: 1080, frameRate: 60, label: '1080p 60FPS' }
  };

  const AVATAR_COLORS = ['#6366f1', '#10b981', '#f59e0b', '#ec4899', '#06b6d4', '#8b5cf6', '#f97316'];

  // ==================== STATE ====================
  const state = {
    peer: null,
    myPeerId: null,
    myName: '',
    isHost: false,
    roomCode: '',
    roomPassword: '',
    hasPassword: false,

    // Host: Map<peerId, DataConnection>
    guestConnections: new Map(),
    // Guest: DataConnection to Host
    hostConnection: null,

    // Map<peerId, { id, name, isHost, micOn, isSharing, color }>
    participants: new Map(),
    chatHistory: [],

    // Media
    localScreenStream: null,
    localMicStream: null,
    micEnabled: false,
    activeSharerId: null,
    activeShareMeta: '',
    activeScreenCall: null,
    outgoingScreenCalls: new Map(), // peerId -> MediaConnection
    outgoingMicCalls: new Map(),    // peerId -> MediaConnection
    incomingMicAudios: new Map(),   // peerId -> HTMLAudioElement

    // UI
    unreadCount: 0,
    sidebarOpen: true,
    activeSidebarTab: 'chat'
  };

  // ==================== DOM ELEMENTS ====================
  const el = {
    toastContainer: document.getElementById('toast-container'),
    lobbyView: document.getElementById('lobby-view'),
    roomView: document.getElementById('room-view'),

    tabCreate: document.getElementById('tab-create'),
    tabJoin: document.getElementById('tab-join'),
    createForm: document.getElementById('create-form'),
    joinForm: document.getElementById('join-form'),
    inviteBanner: document.getElementById('invite-banner'),
    lobbyError: document.getElementById('lobby-error'),

    createName: document.getElementById('create-name'),
    createRoomCode: document.getElementById('create-room-code'),
    createPassword: document.getElementById('create-password'),
    btnRegenCode: document.getElementById('btn-regen-code'),
    btnCreateSubmit: document.getElementById('btn-create-submit'),

    joinName: document.getElementById('join-name'),
    joinRoomCode: document.getElementById('join-room-code'),
    joinPassword: document.getElementById('join-password'),
    btnJoinSubmit: document.getElementById('btn-join-submit'),

    roomCodeDisplay: document.getElementById('room-code-display'),
    roomLockBadge: document.getElementById('room-lock-badge'),
    connectionDot: document.getElementById('connection-dot'),
    btnCopyLink: document.getElementById('btn-copy-link'),
    btnToggleSidebar: document.getElementById('btn-toggle-sidebar'),
    participantCountBadge: document.getElementById('participant-count-badge'),
    unreadBadge: document.getElementById('unread-badge'),
    btnLeaveRoom: document.getElementById('btn-leave-room'),

    stageEmpty: document.getElementById('stage-empty'),
    stageVideoWrapper: document.getElementById('stage-video-wrapper'),
    screenVideo: document.getElementById('screen-video'),
    presenterName: document.getElementById('presenter-name'),
    streamMeta: document.getElementById('stream-meta'),
    streamVolumeWrap: document.getElementById('stream-volume-wrap'),
    streamVolume: document.getElementById('stream-volume'),
    btnMuteStream: document.getElementById('btn-mute-stream'),
    btnPip: document.getElementById('btn-pip'),
    btnFullscreen: document.getElementById('btn-fullscreen'),
    btnEmptyShare: document.getElementById('btn-empty-share'),
    btnEmptyCopy: document.getElementById('btn-empty-copy'),

    btnMic: document.getElementById('btn-mic'),
    btnShareScreen: document.getElementById('btn-share-screen'),
    qualitySelect: document.getElementById('quality-select'),
    systemAudioToggle: document.getElementById('system-audio-toggle'),

    roomSidebar: document.getElementById('room-sidebar'),
    sidebarTabChat: document.getElementById('sidebar-tab-chat'),
    sidebarTabPeople: document.getElementById('sidebar-tab-people'),
    chatTabBadge: document.getElementById('chat-tab-badge'),
    peopleTabCount: document.getElementById('people-tab-count'),
    panelChat: document.getElementById('panel-chat'),
    panelPeople: document.getElementById('panel-people'),
    chatMessages: document.getElementById('chat-messages'),
    chatForm: document.getElementById('chat-form'),
    chatInput: document.getElementById('chat-input'),
    participantsList: document.getElementById('participants-list'),
    remoteAudios: document.getElementById('remote-audios')
  };

  // ==================== HELPERS ====================
  function refreshIcons() {
    if (window.lucide) {
      window.lucide.createIcons();
    }
  }

  function generateRoomCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let part1 = '';
    let part2 = '';
    for (let i = 0; i < 3; i++) {
      part1 += chars[Math.floor(Math.random() * chars.length)];
      part2 += chars[Math.floor(Math.random() * chars.length)];
    }
    return `${part1}-${part2}`;
  }

  function normalizeRoomCode(code) {
    return code.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
  }

  function getHostPeerId(roomCode) {
    return PEER_PREFIX + roomCode.replace(/-/g, '').toLowerCase();
  }

  function pickColor(str) {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      hash = str.charCodeAt(i) + ((hash << 5) - hash);
    }
    return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
  }

  function getInitials(name) {
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  }

  function formatTime(ts) {
    const d = new Date(ts);
    return d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
  }

  function showToast(message, type = 'info') {
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;
    el.toastContainer.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(-6px)';
      toast.style.transition = 'all 0.2s ease';
      setTimeout(() => toast.remove(), 220);
    }, 3200);
  }

  function showLobbyError(msg) {
    if (!msg) {
      el.lobbyError.classList.add('hidden');
      el.lobbyError.textContent = '';
      return;
    }
    el.lobbyError.textContent = msg;
    el.lobbyError.classList.remove('hidden');
  }

  function setLobbyLoading(loading) {
    el.btnCreateSubmit.disabled = loading;
    el.btnJoinSubmit.disabled = loading;
    el.btnCreateSubmit.querySelector('span').textContent = loading ? 'Oda kuruluyor...' : 'Odayı Başlat';
    el.btnJoinSubmit.querySelector('span').textContent = loading ? 'Bağlanılıyor...' : 'Odaya Katıl';
  }

  function getInviteUrl() {
    const url = new URL(window.location.href);
    url.search = '';
    url.hash = '';
    url.searchParams.set('room', state.roomCode);
    return url.toString();
  }

  async function copyInviteLink() {
    const link = getInviteUrl();
    try {
      await navigator.clipboard.writeText(link);
      showToast('Davet linki panoya kopyalandı!', 'success');
    } catch {
      window.prompt('Davet linkini kopyalayın:', link);
    }
  }

  // ==================== LOBBY INIT ====================
  function switchLobbyTab(tab) {
    showLobbyError('');
    if (tab === 'create') {
      el.tabCreate.classList.add('active');
      el.tabCreate.setAttribute('aria-selected', 'true');
      el.tabJoin.classList.remove('active');
      el.tabJoin.setAttribute('aria-selected', 'false');
      el.createForm.classList.remove('hidden');
      el.joinForm.classList.add('hidden');
    } else {
      el.tabJoin.classList.add('active');
      el.tabJoin.setAttribute('aria-selected', 'true');
      el.tabCreate.classList.remove('active');
      el.tabCreate.setAttribute('aria-selected', 'false');
      el.joinForm.classList.remove('hidden');
      el.createForm.classList.add('hidden');
    }
  }

  function initFromUrl() {
    el.createRoomCode.value = generateRoomCode();
    const savedName = localStorage.getItem('shareroom_name');
    if (savedName) {
      el.createName.value = savedName;
      el.joinName.value = savedName;
    }

    const params = new URLSearchParams(window.location.search);
    const roomParam = params.get('room');
    if (roomParam) {
      const normalized = normalizeRoomCode(roomParam);
      if (normalized) {
        el.joinRoomCode.value = normalized;
        el.inviteBanner.classList.remove('hidden');
        switchLobbyTab('join');
        el.joinName.focus();
      }
    }
  }

  // ==================== PEERJS CREATION ====================
  function createPeerInstance(customId) {
    return new Promise((resolve, reject) => {
      if (typeof Peer === 'undefined') {
        reject(new Error('PeerJS kütüphanesi yüklenemedi. İnternet bağlantınızı kontrol edin.'));
        return;
      }

      const config = {
        debug: 1,
        config: { iceServers: ICE_SERVERS }
      };

      const peer = customId ? new Peer(customId, config) : new Peer(config);
      let settled = false;

      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          peer.destroy();
          reject(new Error('Sinyal sunucusuna bağlanırken zaman aşımı oluştu.'));
        }
      }, 15000);

      peer.on('open', (id) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve({ peer, id });
        }
      });

      peer.on('error', (err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          if (err.type === 'unavailable-id') {
            reject(new Error('Bu oda kodu şu anda kullanımda. Farklı bir kod deneyin veya odaya katılın.'));
          } else if (err.type === 'peer-unavailable') {
            reject(new Error('Oda bulunamadı. Oda kodunu kontrol edin veya oda sahibinin odayı başlattığından emin olun.'));
          } else {
            reject(new Error(`Bağlantı hatası: ${err.message || err.type}`));
          }
        } else {
          if (err.type === 'peer-unavailable') {
            showToast('Hedef katılımcıya ulaşılamadı.', 'error');
          }
        }
      });
    });
  }

  // ==================== ENTER / LEAVE ROOM ====================
  function enterRoomUI() {
    el.lobbyView.classList.add('hidden');
    el.roomView.classList.remove('hidden');
    el.roomCodeDisplay.textContent = state.roomCode;
    el.roomLockBadge.classList.toggle('hidden', !state.hasPassword);

    // Update browser URL cleanly without reload
    const url = new URL(window.location.href);
    url.searchParams.set('room', state.roomCode);
    window.history.replaceState({}, '', url.toString());

    renderParticipants();
    updateControlButtons();
    refreshIcons();
  }

  function leaveRoom(reasonMsg) {
    stopScreenShare(false);
    stopMicrophone(false);

    for (const audio of state.incomingMicAudios.values()) {
      audio.srcObject = null;
      audio.remove();
    }
    state.incomingMicAudios.clear();

    if (state.activeScreenCall) {
      state.activeScreenCall.close();
      state.activeScreenCall = null;
    }

    if (state.hostConnection) {
      state.hostConnection.close();
      state.hostConnection = null;
    }

    for (const conn of state.guestConnections.values()) {
      conn.close();
    }
    state.guestConnections.clear();

    if (state.peer) {
      state.peer.destroy();
      state.peer = null;
    }

    state.participants.clear();
    state.chatHistory = [];
    state.activeSharerId = null;
    state.activeShareMeta = '';
    state.unreadCount = 0;

    el.chatMessages.innerHTML = '';
    el.participantsList.innerHTML = '';
    clearStageVideo();

    el.roomView.classList.add('hidden');
    el.lobbyView.classList.remove('hidden');
    setLobbyLoading(false);

    if (reasonMsg) {
      showToast(reasonMsg, 'info');
    }
  }

  // ==================== HOST FLOW ====================
  async function startHostRoom(name, roomCode, password) {
    setLobbyLoading(true);
    showLobbyError('');

    try {
      const hostId = getHostPeerId(roomCode);
      const { peer, id } = await createPeerInstance(hostId);

      state.peer = peer;
      state.myPeerId = id;
      state.myName = name;
      state.isHost = true;
      state.roomCode = roomCode;
      state.roomPassword = password;
      state.hasPassword = Boolean(password);

      state.participants.set(id, {
        id,
        name,
        isHost: true,
        micOn: false,
        isSharing: false,
        color: pickColor(name + id)
      });

      setupCommonPeerHandlers(peer);
      setupHostDataHandlers(peer);

      enterRoomUI();
      addSystemMessage(`"${roomCode}" odası oluşturuldu. Davet linkini paylaşarak başkalarını çağırabilirsin.`);
      showToast('Özel oda hazır!', 'success');
    } catch (err) {
      showLobbyError(err.message);
      setLobbyLoading(false);
    }
  }

  function setupHostDataHandlers(peer) {
    peer.on('connection', (conn) => {
      let authenticated = false;

      conn.on('data', (data) => {
        if (!data || typeof data !== 'object') return;

        if (!authenticated) {
          if (data.type !== 'auth') return;
          const providedPass = typeof data.password === 'string' ? data.password : '';
          if (state.hasPassword && providedPass !== state.roomPassword) {
            conn.send({ type: 'auth_error', message: 'Oda şifresi hatalı!' });
            setTimeout(() => conn.close(), 250);
            return;
          }

          authenticated = true;
          const guestName = (data.name || 'Misafir').trim().slice(0, 24);
          const participant = {
            id: conn.peer,
            name: guestName,
            isHost: false,
            micOn: false,
            isSharing: false,
            color: pickColor(guestName + conn.peer)
          };

          state.guestConnections.set(conn.peer, conn);
          state.participants.set(conn.peer, participant);

          // Send welcome snapshot to new guest
          conn.send({
            type: 'auth_ok',
            roomCode: state.roomCode,
            hasPassword: state.hasPassword,
            participants: Array.from(state.participants.values()),
            chatHistory: state.chatHistory.slice(-60),
            activeSharerId: state.activeSharerId,
            activeShareMeta: state.activeShareMeta
          });

          // Notify everyone else
          broadcastFromHost({
            type: 'peer_joined',
            participant
          }, conn.peer);

          renderParticipants();
          addSystemMessage(`${guestName} odaya katıldı.`);
          showToast(`${guestName} odaya katıldı`, 'info');

          // If someone is currently sharing screen, ask them to call the new guest
          if (state.activeSharerId) {
            if (state.activeSharerId === state.myPeerId && state.localScreenStream) {
              callPeerWithScreen(conn.peer);
            } else {
              const sharerConn = state.guestConnections.get(state.activeSharerId);
              if (sharerConn && sharerConn.open) {
                sharerConn.send({ type: 'request_screen_for', targetPeerId: conn.peer });
              }
            }
          }

          // If host has mic on, call the new guest
          if (state.micEnabled && state.localMicStream) {
            callPeerWithMic(conn.peer);
          }
          // Ask other guests with active mic to call the new guest
          for (const [pId, p] of state.participants.entries()) {
            if (p.micOn && pId !== state.myPeerId && pId !== conn.peer) {
              const pConn = state.guestConnections.get(pId);
              if (pConn && pConn.open) {
                pConn.send({ type: 'request_mic_for', targetPeerId: conn.peer });
              }
            }
          }
          return;
        }

        // Authenticated messages from guest
        handleHostReceivedMessage(conn.peer, data);
      });

      conn.on('close', () => {
        if (!authenticated) return;
        handleGuestDisconnected(conn.peer);
      });

      conn.on('error', () => {
        if (!authenticated) return;
        handleGuestDisconnected(conn.peer);
      });
    });
  }

  function handleHostReceivedMessage(senderId, data) {
    const sender = state.participants.get(senderId);
    if (!sender) return;

    switch (data.type) {
      case 'chat': {
        const text = String(data.text || '').trim().slice(0, 500);
        if (!text) return;
        const msg = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          senderId,
          senderName: sender.name,
          color: sender.color,
          text,
          ts: Date.now()
        };
        state.chatHistory.push(msg);
        renderChatMessage(msg);
        broadcastFromHost({ type: 'chat', msg });
        break;
      }

      case 'mic_state': {
        sender.micOn = Boolean(data.micOn);
        renderParticipants();
        broadcastFromHost({ type: 'mic_state', peerId: senderId, micOn: sender.micOn });
        break;
      }

      case 'share_started': {
        // Clear previous sharer flag if any
        if (state.activeSharerId && state.participants.has(state.activeSharerId)) {
          state.participants.get(state.activeSharerId).isSharing = false;
        }
        if (state.activeSharerId === state.myPeerId && state.localScreenStream) {
          stopScreenShare(false);
        }

        state.activeSharerId = senderId;
        state.activeShareMeta = data.meta || '';
        sender.isSharing = true;
        renderParticipants();
        broadcastFromHost({
          type: 'share_started',
          peerId: senderId,
          name: sender.name,
          meta: state.activeShareMeta
        });
        addSystemMessage(`${sender.name} ekran paylaşmaya başladı.`);
        break;
      }

      case 'share_stopped': {
        if (state.activeSharerId === senderId) {
          state.activeSharerId = null;
          state.activeShareMeta = '';
          sender.isSharing = false;
          clearStageVideo();
          renderParticipants();
          broadcastFromHost({ type: 'share_stopped', peerId: senderId });
          addSystemMessage(`${sender.name} ekran paylaşımını durdurdu.`);
        }
        break;
      }
    }
  }

  function handleGuestDisconnected(peerId) {
    const p = state.participants.get(peerId);
    if (!p) return;

    state.guestConnections.delete(peerId);
    state.participants.delete(peerId);
    cleanupPeerMedia(peerId);

    if (state.activeSharerId === peerId) {
      state.activeSharerId = null;
      state.activeShareMeta = '';
      clearStageVideo();
      broadcastFromHost({ type: 'share_stopped', peerId });
    }

    broadcastFromHost({ type: 'peer_left', peerId, name: p.name });
    renderParticipants();
    addSystemMessage(`${p.name} odadan ayrıldı.`);
  }

  function broadcastFromHost(payload, excludePeerId = null) {
    for (const [peerId, conn] of state.guestConnections.entries()) {
      if (peerId !== excludePeerId && conn.open) {
        conn.send(payload);
      }
    }
  }

  // ==================== GUEST FLOW ====================
  async function joinGuestRoom(name, roomCode, password) {
    setLobbyLoading(true);
    showLobbyError('');

    try {
      const { peer, id } = await createPeerInstance(null);
      state.peer = peer;
      state.myPeerId = id;
      state.myName = name;
      state.isHost = false;
      state.roomCode = roomCode;
      state.roomPassword = password;

      setupCommonPeerHandlers(peer);

      const hostId = getHostPeerId(roomCode);
      const conn = peer.connect(hostId, { reliable: true });
      state.hostConnection = conn;

      await new Promise((resolve, reject) => {
        let done = false;
        const timeout = setTimeout(() => {
          if (!done) {
            done = true;
            reject(new Error('Odaya bağlanılamadı. Oda kodunu kontrol edin veya oda sahibinin çevrimiçi olduğundan emin olun.'));
          }
        }, 12000);

        conn.on('open', () => {
          conn.send({ type: 'auth', name, password });
        });

        conn.on('data', (data) => {
          if (!data || typeof data !== 'object') return;

          if (!done) {
            if (data.type === 'auth_error') {
              done = true;
              clearTimeout(timeout);
              reject(new Error(data.message || 'Odaya giriş reddedildi.'));
              return;
            }
            if (data.type === 'auth_ok') {
              done = true;
              clearTimeout(timeout);
              handleGuestAuthOk(data);
              resolve();
              return;
            }
          } else {
            handleGuestReceivedMessage(data);
          }
        });

        conn.on('error', (err) => {
          if (!done) {
            done = true;
            clearTimeout(timeout);
            reject(new Error(`Bağlantı hatası: ${err.message || 'Oda bulunamadı.'}`));
          }
        });

        conn.on('close', () => {
          if (!done) {
            done = true;
            clearTimeout(timeout);
            reject(new Error('Oda bağlantısı kapandı.'));
          } else {
            leaveRoom('Oda sahibi bağlantıyı kapattı.');
          }
        });
      });
    } catch (err) {
      if (state.peer) {
        state.peer.destroy();
        state.peer = null;
      }
      showLobbyError(err.message);
      setLobbyLoading(false);
    }
  }

  function handleGuestAuthOk(data) {
    state.hasPassword = Boolean(data.hasPassword);
    state.activeSharerId = data.activeSharerId || null;
    state.activeShareMeta = data.activeShareMeta || '';

    state.participants.clear();
    for (const p of data.participants || []) {
      state.participants.set(p.id, p);
    }

    enterRoomUI();
    addSystemMessage(`"${state.roomCode}" odasına katıldın.`);

    for (const msg of data.chatHistory || []) {
      state.chatHistory.push(msg);
      renderChatMessage(msg, true);
    }
    showToast('Odaya bağlandın!', 'success');
  }

  function handleGuestReceivedMessage(data) {
    switch (data.type) {
      case 'peer_joined': {
        state.participants.set(data.participant.id, data.participant);
        renderParticipants();
        addSystemMessage(`${data.participant.name} odaya katıldı.`);
        showToast(`${data.participant.name} odaya katıldı`, 'info');
        break;
      }

      case 'peer_left': {
        state.participants.delete(data.peerId);
        cleanupPeerMedia(data.peerId);
        renderParticipants();
        addSystemMessage(`${data.name} odadan ayrıldı.`);
        break;
      }

      case 'chat': {
        state.chatHistory.push(data.msg);
        renderChatMessage(data.msg);
        break;
      }

      case 'mic_state': {
        const p = state.participants.get(data.peerId);
        if (p) {
          p.micOn = Boolean(data.micOn);
          renderParticipants();
        }
        break;
      }

      case 'share_started': {
        for (const p of state.participants.values()) p.isSharing = false;
        if (state.localScreenStream && data.peerId !== state.myPeerId) {
          stopScreenShare(false);
        }
        state.activeSharerId = data.peerId;
        state.activeShareMeta = data.meta || '';
        const sharer = state.participants.get(data.peerId);
        if (sharer) sharer.isSharing = true;
        renderParticipants();
        if (data.peerId !== state.myPeerId) {
          addSystemMessage(`${data.name} ekran paylaşmaya başladı.`);
        }
        break;
      }

      case 'share_stopped': {
        if (state.activeSharerId === data.peerId) {
          const sharer = state.participants.get(data.peerId);
          if (sharer) sharer.isSharing = false;
          state.activeSharerId = null;
          state.activeShareMeta = '';
          clearStageVideo();
          renderParticipants();
          if (sharer && data.peerId !== state.myPeerId) {
            addSystemMessage(`${sharer.name} ekran paylaşımını durdurdu.`);
          }
        }
        break;
      }

      case 'request_screen_for': {
        if (state.localScreenStream && data.targetPeerId) {
          callPeerWithScreen(data.targetPeerId);
        }
        break;
      }

      case 'request_mic_for': {
        if (state.micEnabled && state.localMicStream && data.targetPeerId) {
          callPeerWithMic(data.targetPeerId);
        }
        break;
      }
    }
  }

  // ==================== MEDIA (SCREEN + MIC) ====================
  function setupCommonPeerHandlers(peer) {
    peer.on('call', (call) => {
      const meta = call.metadata || {};
      call.answer(); // receive-only answer

      call.on('stream', (remoteStream) => {
        if (meta.kind === 'screen') {
          if (state.activeScreenCall && state.activeScreenCall !== call) {
            state.activeScreenCall.close();
          }
          state.activeScreenCall = call;
          const sharer = state.participants.get(call.peer);
          const presenter = meta.name || (sharer ? sharer.name : 'Katılımcı');
          showStageVideo(remoteStream, presenter, meta.quality || state.activeShareMeta, false);
        } else if (meta.kind === 'mic') {
          attachRemoteMicAudio(call.peer, remoteStream);
        }
      });

      call.on('close', () => {
        if (meta.kind === 'screen' && state.activeScreenCall === call) {
          state.activeScreenCall = null;
          if (!state.localScreenStream) {
            clearStageVideo();
          }
        } else if (meta.kind === 'mic') {
          removeRemoteMicAudio(call.peer);
        }
      });
    });
  }

  async function startScreenShare() {
    const presetKey = el.qualitySelect.value;
    const preset = QUALITY_PRESETS[presetKey] || QUALITY_PRESETS['1080p30'];
    const includeAudio = el.systemAudioToggle.checked;

    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          width: { ideal: preset.width },
          height: { ideal: preset.height },
          frameRate: { ideal: preset.frameRate }
        },
        audio: includeAudio
          ? { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
          : false
      });

      // Stop previous share if any
      if (state.localScreenStream) {
        stopScreenShare(false);
      }

      state.localScreenStream = stream;
      state.activeSharerId = state.myPeerId;
      state.activeShareMeta = preset.label;

      const me = state.participants.get(state.myPeerId);
      if (me) me.isSharing = true;

      // Handle native browser "Stop sharing" button
      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.onended = () => stopScreenShare(true);
      }

      showStageVideo(stream, `${state.myName} (Sen)`, preset.label, true);
      updateControlButtons();
      renderParticipants();

      // Notify room
      if (state.isHost) {
        for (const p of state.participants.values()) {
          if (p.id !== state.myPeerId) p.isSharing = false;
        }
        broadcastFromHost({
          type: 'share_started',
          peerId: state.myPeerId,
          name: state.myName,
          meta: preset.label
        });
        addSystemMessage('Ekran paylaşımını başlattın.');
      } else if (state.hostConnection && state.hostConnection.open) {
        state.hostConnection.send({
          type: 'share_started',
          meta: preset.label
        });
        addSystemMessage('Ekran paylaşımını başlattın.');
      }

      // Call all other participants with screen stream
      for (const peerId of state.participants.keys()) {
        if (peerId !== state.myPeerId) {
          callPeerWithScreen(peerId);
        }
      }

      showToast(`Ekran paylaşımı başladı (${preset.label})`, 'success');
    } catch (err) {
      if (err.name !== 'NotAllowedError') {
        showToast('Ekran paylaşımı başlatılamadı: ' + err.message, 'error');
      }
    }
  }

  function callPeerWithScreen(targetPeerId) {
    if (!state.peer || !state.localScreenStream) return;
    const existing = state.outgoingScreenCalls.get(targetPeerId);
    if (existing) existing.close();

    const call = state.peer.call(targetPeerId, state.localScreenStream, {
      metadata: {
        kind: 'screen',
        name: state.myName,
        quality: state.activeShareMeta
      }
    });
    if (call) {
      state.outgoingScreenCalls.set(targetPeerId, call);
    }
  }

  function stopScreenShare(notify = true) {
    if (!state.localScreenStream) return;

    state.localScreenStream.getTracks().forEach((t) => {
      t.onended = null;
      t.stop();
    });
    state.localScreenStream = null;

    for (const call of state.outgoingScreenCalls.values()) {
      call.close();
    }
    state.outgoingScreenCalls.clear();

    const me = state.participants.get(state.myPeerId);
    if (me) me.isSharing = false;

    if (state.activeSharerId === state.myPeerId) {
      state.activeSharerId = null;
      state.activeShareMeta = '';
      clearStageVideo();
    }

    updateControlButtons();
    renderParticipants();

    if (notify) {
      if (state.isHost) {
        broadcastFromHost({ type: 'share_stopped', peerId: state.myPeerId });
      } else if (state.hostConnection && state.hostConnection.open) {
        state.hostConnection.send({ type: 'share_stopped' });
      }
      addSystemMessage('Ekran paylaşımını durdurdun.');
    }
  }

  async function toggleMicrophone() {
    if (!state.localMicStream) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          video: false
        });
        state.localMicStream = stream;
        state.micEnabled = true;

        // Call all peers with mic
        for (const peerId of state.participants.keys()) {
          if (peerId !== state.myPeerId) {
            callPeerWithMic(peerId);
          }
        }
        showToast('Mikrofon açıldı', 'success');
      } catch (err) {
        showToast('Mikrofon izni alınamadı: ' + err.message, 'error');
        return;
      }
    } else {
      state.micEnabled = !state.micEnabled;
      state.localMicStream.getAudioTracks().forEach((t) => {
        t.enabled = state.micEnabled;
      });
      showToast(state.micEnabled ? 'Mikrofon açıldı' : 'Mikrofon kapatıldı', 'info');
    }

    const me = state.participants.get(state.myPeerId);
    if (me) me.micOn = state.micEnabled;

    if (state.isHost) {
      broadcastFromHost({ type: 'mic_state', peerId: state.myPeerId, micOn: state.micEnabled });
    } else if (state.hostConnection && state.hostConnection.open) {
      state.hostConnection.send({ type: 'mic_state', micOn: state.micEnabled });
    }

    updateControlButtons();
    renderParticipants();
  }

  function callPeerWithMic(targetPeerId) {
    if (!state.peer || !state.localMicStream) return;
    const existing = state.outgoingMicCalls.get(targetPeerId);
    if (existing) existing.close();

    const call = state.peer.call(targetPeerId, state.localMicStream, {
      metadata: { kind: 'mic', name: state.myName }
    });
    if (call) {
      state.outgoingMicCalls.set(targetPeerId, call);
    }
  }

  function stopMicrophone(notify = false) {
    if (state.localMicStream) {
      state.localMicStream.getTracks().forEach((t) => t.stop());
      state.localMicStream = null;
    }
    state.micEnabled = false;
    for (const call of state.outgoingMicCalls.values()) {
      call.close();
    }
    state.outgoingMicCalls.clear();
    if (notify) {
      updateControlButtons();
    }
  }

  function attachRemoteMicAudio(peerId, stream) {
    removeRemoteMicAudio(peerId);
    const audio = document.createElement('audio');
    audio.autoplay = true;
    audio.playsInline = true;
    audio.srcObject = stream;
    el.remoteAudios.appendChild(audio);
    state.incomingMicAudios.set(peerId, audio);
    audio.play().catch(() => {});
  }

  function removeRemoteMicAudio(peerId) {
    const existing = state.incomingMicAudios.get(peerId);
    if (existing) {
      existing.srcObject = null;
      existing.remove();
      state.incomingMicAudios.delete(peerId);
    }
  }

  function cleanupPeerMedia(peerId) {
    const sc = state.outgoingScreenCalls.get(peerId);
    if (sc) { sc.close(); state.outgoingScreenCalls.delete(peerId); }
    const mc = state.outgoingMicCalls.get(peerId);
    if (mc) { mc.close(); state.outgoingMicCalls.delete(peerId); }
    removeRemoteMicAudio(peerId);
  }

  // ==================== STAGE VIDEO UI ====================
  function showStageVideo(stream, presenterName, metaLabel, isLocalPreview) {
    el.stageEmpty.classList.add('hidden');
    el.stageVideoWrapper.classList.remove('hidden');
    el.screenVideo.srcObject = stream;
    // Always mute own local screen preview to prevent audio feedback
    el.screenVideo.muted = isLocalPreview;
    el.streamVolumeWrap.classList.toggle('hidden', isLocalPreview);
    if (!isLocalPreview) {
      el.screenVideo.volume = parseFloat(el.streamVolume.value);
    }

    el.presenterName.textContent = presenterName;
    el.streamMeta.textContent = metaLabel ? `• ${metaLabel}` : '';
    el.screenVideo.play().catch(() => {});
  }

  function clearStageVideo() {
    el.screenVideo.srcObject = null;
    el.stageVideoWrapper.classList.add('hidden');
    el.stageEmpty.classList.remove('hidden');
  }

  function updateControlButtons() {
    // Mic button
    const micIcon = state.micEnabled ? 'mic' : 'mic-off';
    el.btnMic.classList.toggle('active-mic', state.micEnabled);
    el.btnMic.innerHTML = `<i data-lucide="${micIcon}"></i><span>${state.micEnabled ? 'Mikrofon Açık' : 'Mikrofon'}</span>`;

    // Screen share button
    const sharing = Boolean(state.localScreenStream);
    el.btnShareScreen.classList.toggle('sharing', sharing);
    el.btnShareScreen.classList.toggle('dock-btn-accent', !sharing);
    el.btnShareScreen.innerHTML = sharing
      ? `<i data-lucide="monitor-off"></i><span>Paylaşımı Durdur</span>`
      : `<i data-lucide="monitor-up"></i><span>Ekran Paylaş</span>`;

    refreshIcons();
  }

  // ==================== CHAT & PARTICIPANTS UI ====================
  function sendChatMessage(text) {
    const clean = text.trim().slice(0, 500);
    if (!clean) return;

    if (state.isHost) {
      const me = state.participants.get(state.myPeerId);
      const msg = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        senderId: state.myPeerId,
        senderName: state.myName,
        color: me ? me.color : '#6366f1',
        text: clean,
        ts: Date.now()
      };
      state.chatHistory.push(msg);
      renderChatMessage(msg);
      broadcastFromHost({ type: 'chat', msg });
    } else if (state.hostConnection && state.hostConnection.open) {
      state.hostConnection.send({ type: 'chat', text: clean });
    }
  }

  function addSystemMessage(text) {
    const div = document.createElement('div');
    div.className = 'chat-system-msg';
    div.textContent = text;
    el.chatMessages.appendChild(div);
    el.chatMessages.scrollTop = el.chatMessages.scrollHeight;
  }

  function renderTextWithSafeLinks(container, text) {
    const urlRegex = /(https?:\/\/[^\s]+)/g;
    const parts = text.split(urlRegex);
    for (const part of parts) {
      if (/^https?:\/\/[^\s]+$/.test(part)) {
        const a = document.createElement('a');
        a.href = part;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.textContent = part;
        container.appendChild(a);
      } else {
        container.appendChild(document.createTextNode(part));
      }
    }
  }

  function renderChatMessage(msg, isHistory = false) {
    const isSelf = msg.senderId === state.myPeerId;
    const wrap = document.createElement('div');
    wrap.className = `chat-msg ${isSelf ? 'self' : ''}`;

    const meta = document.createElement('div');
    meta.className = 'chat-msg-meta';

    const author = document.createElement('span');
    author.className = 'chat-msg-author';
    author.textContent = isSelf ? 'Sen' : msg.senderName;

    const time = document.createElement('span');
    time.textContent = formatTime(msg.ts);

    meta.appendChild(author);
    meta.appendChild(time);

    const bubble = document.createElement('div');
    bubble.className = 'chat-msg-bubble';
    renderTextWithSafeLinks(bubble, msg.text);

    wrap.appendChild(meta);
    wrap.appendChild(bubble);
    el.chatMessages.appendChild(wrap);
    el.chatMessages.scrollTop = el.chatMessages.scrollHeight;

    if (!isHistory && !isSelf && (!state.sidebarOpen || state.activeSidebarTab !== 'chat')) {
      state.unreadCount++;
      updateUnreadBadges();
    }
  }

  function updateUnreadBadges() {
    if (state.unreadCount > 0) {
      el.chatTabBadge.textContent = state.unreadCount > 99 ? '99+' : String(state.unreadCount);
      el.chatTabBadge.classList.remove('hidden');
      if (!state.sidebarOpen) {
        el.unreadBadge.classList.remove('hidden');
      }
    } else {
      el.chatTabBadge.classList.add('hidden');
      el.unreadBadge.classList.add('hidden');
    }
  }

  function renderParticipants() {
    const count = state.participants.size;
    el.participantCountBadge.textContent = String(count);
    el.peopleTabCount.textContent = String(count);
    el.participantsList.innerHTML = '';

    const sorted = Array.from(state.participants.values()).sort((a, b) => {
      if (a.isHost !== b.isHost) return a.isHost ? -1 : 1;
      if (a.id === state.myPeerId) return -1;
      if (b.id === state.myPeerId) return 1;
      return a.name.localeCompare(b.name, 'tr');
    });

    for (const p of sorted) {
      const item = document.createElement('div');
      item.className = 'participant-item';

      const left = document.createElement('div');
      left.className = 'participant-left';

      const avatar = document.createElement('div');
      avatar.className = 'avatar';
      avatar.style.background = p.color || '#6366f1';
      avatar.textContent = getInitials(p.name);

      const info = document.createElement('div');
      info.className = 'participant-info';

      const nameEl = document.createElement('div');
      nameEl.className = 'participant-name';
      nameEl.textContent = p.id === state.myPeerId ? `${p.name} (Sen)` : p.name;

      const roleEl = document.createElement('div');
      roleEl.className = 'participant-role';
      if (p.isHost) {
        const hostSpan = document.createElement('span');
        hostSpan.className = 'badge-host';
        hostSpan.textContent = 'Oda Sahibi';
        roleEl.appendChild(hostSpan);
      }
      if (p.isSharing) {
        const shareSpan = document.createElement('span');
        shareSpan.className = 'badge-sharing';
        shareSpan.textContent = p.isHost ? '• Ekran Paylaşıyor' : 'Ekran Paylaşıyor';
        roleEl.appendChild(shareSpan);
      }
      if (!p.isHost && !p.isSharing) {
        roleEl.textContent = 'Katılımcı';
      }

      info.appendChild(nameEl);
      info.appendChild(roleEl);
      left.appendChild(avatar);
      left.appendChild(info);

      const icons = document.createElement('div');
      icons.className = 'participant-icons';
      if (p.isSharing) {
        icons.innerHTML += `<i data-lucide="monitor" class="screen-on" title="Ekran paylaşıyor"></i>`;
      }
      icons.innerHTML += p.micOn
        ? `<i data-lucide="mic" class="mic-on" title="Mikrofon açık"></i>`
        : `<i data-lucide="mic-off" title="Mikrofon kapalı"></i>`;

      item.appendChild(left);
      item.appendChild(icons);
      el.participantsList.appendChild(item);
    }

    refreshIcons();
  }

  // ==================== EVENT LISTENERS ====================
  function bindEvents() {
    el.tabCreate.addEventListener('click', () => switchLobbyTab('create'));
    el.tabJoin.addEventListener('click', () => switchLobbyTab('join'));

    el.btnRegenCode.addEventListener('click', () => {
      el.createRoomCode.value = generateRoomCode();
    });

    el.createForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = el.createName.value.trim();
      const code = normalizeRoomCode(el.createRoomCode.value);
      const pass = el.createPassword.value;
      if (!name || code.length < 3) {
        showLobbyError('Lütfen geçerli bir isim ve en az 3 karakterli oda kodu girin.');
        return;
      }
      localStorage.setItem('shareroom_name', name);
      startHostRoom(name, code, pass);
    });

    el.joinForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = el.joinName.value.trim();
      const code = normalizeRoomCode(el.joinRoomCode.value);
      const pass = el.joinPassword.value;
      if (!name || code.length < 3) {
        showLobbyError('Lütfen adınızı ve geçerli bir oda kodunu girin.');
        return;
      }
      localStorage.setItem('shareroom_name', name);
      joinGuestRoom(name, code, pass);
    });

    el.btnCopyLink.addEventListener('click', copyInviteLink);
    el.btnEmptyCopy.addEventListener('click', copyInviteLink);
    el.btnLeaveRoom.addEventListener('click', () => leaveRoom('Odadan ayrıldın.'));

    el.btnShareScreen.addEventListener('click', () => {
      if (state.localScreenStream) {
        stopScreenShare(true);
      } else {
        startScreenShare();
      }
    });
    el.btnEmptyShare.addEventListener('click', startScreenShare);
    el.btnMic.addEventListener('click', toggleMicrophone);

    // Stream volume & fullscreen & PiP
    el.streamVolume.addEventListener('input', () => {
      const val = parseFloat(el.streamVolume.value);
      el.screenVideo.volume = val;
      el.screenVideo.muted = val === 0;
    });

    el.btnMuteStream.addEventListener('click', () => {
      el.screenVideo.muted = !el.screenVideo.muted;
      el.btnMuteStream.innerHTML = el.screenVideo.muted
        ? '<i data-lucide="volume-x"></i>'
        : '<i data-lucide="volume-2"></i>';
      refreshIcons();
    });

    el.btnFullscreen.addEventListener('click', () => {
      if (!document.fullscreenElement) {
        el.stageVideoWrapper.requestFullscreen?.().catch(() => {});
      } else {
        document.exitFullscreen?.().catch(() => {});
      }
    });

    el.btnPip.addEventListener('click', async () => {
      try {
        if (document.pictureInPictureElement) {
          await document.exitPictureInPicture();
        } else if (el.screenVideo.requestPictureInPicture) {
          await el.screenVideo.requestPictureInPicture();
        }
      } catch {
        showToast('Resim İçinde Resim bu tarayıcıda desteklenmiyor.', 'info');
      }
    });

    // Sidebar toggle & tabs
    el.btnToggleSidebar.addEventListener('click', () => {
      state.sidebarOpen = !state.sidebarOpen;
      el.roomSidebar.classList.toggle('collapsed', !state.sidebarOpen);
      if (state.sidebarOpen && state.activeSidebarTab === 'chat') {
        state.unreadCount = 0;
        updateUnreadBadges();
      }
    });

    el.sidebarTabChat.addEventListener('click', () => {
      state.activeSidebarTab = 'chat';
      state.unreadCount = 0;
      updateUnreadBadges();
      el.sidebarTabChat.classList.add('active');
      el.sidebarTabPeople.classList.remove('active');
      el.panelChat.classList.remove('hidden');
      el.panelPeople.classList.add('hidden');
    });

    el.sidebarTabPeople.addEventListener('click', () => {
      state.activeSidebarTab = 'people';
      el.sidebarTabPeople.classList.add('active');
      el.sidebarTabChat.classList.remove('active');
      el.panelPeople.classList.remove('hidden');
      el.panelChat.classList.add('hidden');
    });

    // Chat submit
    el.chatForm.addEventListener('submit', (e) => {
      e.preventDefault();
      sendChatMessage(el.chatInput.value);
      el.chatInput.value = '';
    });

    window.addEventListener('beforeunload', () => {
      if (state.peer) {
        state.peer.destroy();
      }
    });
  }

  // ==================== BOOT ====================
  document.addEventListener('DOMContentLoaded', () => {
    initFromUrl();
    bindEvents();
    refreshIcons();
  });
})();
