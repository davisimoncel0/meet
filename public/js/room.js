/**
 * Room Orchestrator
 * Connects all components: Socket.io, WebRTC, Chat, UI
 */
document.addEventListener('DOMContentLoaded', async () => {
  // Extract room ID from URL
  const pathParts = window.location.pathname.split('/');
  const roomId = pathParts[pathParts.length - 1];
  const userName = sessionStorage.getItem('meetflow-username') || 'Anônimo';

  if (!roomId) {
    window.location.href = '/';
    return;
  }

  // =============== PRE-JOIN SCREEN ===============

  const prejoinOverlay = document.getElementById('prejoin-overlay');
  const roomContainer = document.getElementById('room-container');
  const prejoinVideo = document.getElementById('prejoin-video');
  const prejoinMicBtn = document.getElementById('prejoin-mic');
  const prejoinCameraBtn = document.getElementById('prejoin-camera');
  const prejoinJoinBtn = document.getElementById('prejoin-join');
  const prejoinCameraOff = document.getElementById('prejoin-camera-off');
  const prejoinAvatar = document.getElementById('prejoin-avatar');
  const prejoinRoomId = document.getElementById('prejoin-room-id');

  let prejoinMicEnabled = true;
  let prejoinCameraEnabled = true;
  let prejoinStream = null;

  // Set room ID display
  prejoinRoomId.textContent = roomId;
  prejoinAvatar.textContent = userName.charAt(0).toUpperCase();

  // Get preview stream
  try {
    prejoinStream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
    });
    prejoinVideo.srcObject = prejoinStream;
  } catch (err) {
    console.warn('Could not get media for preview:', err);
    prejoinCameraEnabled = false;
    prejoinMicEnabled = false;
    prejoinCameraOff.style.display = 'flex';
    prejoinCameraBtn.classList.add('off');
    prejoinMicBtn.classList.add('off');
    togglePrejoinIcons(prejoinCameraBtn, false);
    togglePrejoinIcons(prejoinMicBtn, false);
  }

  // Pre-join mic toggle
  prejoinMicBtn.addEventListener('click', () => {
    if (!prejoinStream) return;
    prejoinMicEnabled = !prejoinMicEnabled;
    const audioTrack = prejoinStream.getAudioTracks()[0];
    if (audioTrack) audioTrack.enabled = prejoinMicEnabled;
    prejoinMicBtn.classList.toggle('off', !prejoinMicEnabled);
    togglePrejoinIcons(prejoinMicBtn, prejoinMicEnabled);
  });

  // Pre-join camera toggle
  prejoinCameraBtn.addEventListener('click', () => {
    if (!prejoinStream) return;
    prejoinCameraEnabled = !prejoinCameraEnabled;
    const videoTrack = prejoinStream.getVideoTracks()[0];
    if (videoTrack) videoTrack.enabled = prejoinCameraEnabled;
    prejoinCameraBtn.classList.toggle('off', !prejoinCameraEnabled);
    prejoinCameraOff.style.display = prejoinCameraEnabled ? 'none' : 'flex';
    togglePrejoinIcons(prejoinCameraBtn, prejoinCameraEnabled);
  });

  function togglePrejoinIcons(btn, showOn) {
    const iconOn = btn.querySelector('.icon-on');
    const iconOff = btn.querySelector('.icon-off');
    if (iconOn) iconOn.style.display = showOn ? 'block' : 'none';
    if (iconOff) iconOff.style.display = showOn ? 'none' : 'block';
  }

  // Join button
  prejoinJoinBtn.addEventListener('click', () => {
    // Stop preview stream (room.js will get its own)
    if (prejoinStream) {
      prejoinStream.getTracks().forEach(t => t.stop());
    }

    // Store preferences
    sessionStorage.setItem('meetflow-mic', prejoinMicEnabled ? '1' : '0');
    sessionStorage.setItem('meetflow-camera', prejoinCameraEnabled ? '1' : '0');

    // Transition to room
    prejoinOverlay.style.opacity = '0';
    prejoinOverlay.style.transition = 'opacity 0.4s ease';
    setTimeout(() => {
      prejoinOverlay.style.display = 'none';
      roomContainer.style.display = 'flex';
      initRoom();
    }, 400);
  });

  // =============== ROOM INITIALIZATION ===============

  async function initRoom() {
    const startMicEnabled = sessionStorage.getItem('meetflow-mic') !== '0';
    const startCameraEnabled = sessionStorage.getItem('meetflow-camera') !== '0';

    // --- DOM Elements ---
    const localVideo = document.getElementById('local-video');
    const videoGrid = document.getElementById('video-grid');
    const roomIdDisplay = document.getElementById('room-id-display');
    const participantCountEl = document.getElementById('participant-count').querySelector('span');
    const localNameEl = document.getElementById('local-name');
    const localCameraOff = document.getElementById('local-camera-off');
    const localAvatar = document.getElementById('local-avatar');
    const localMicIndicator = document.getElementById('local-mic-indicator');

    // Control buttons
    const btnMic = document.getElementById('btn-mic');
    const btnCamera = document.getElementById('btn-camera');
    const btnScreen = document.getElementById('btn-screen');
    const btnChat = document.getElementById('btn-chat');
    const btnParticipants = document.getElementById('btn-participants');
    const btnLeave = document.getElementById('btn-leave');
    const btnCopyLink = document.getElementById('btn-copy-link');

    // Panels
    const chatPanel = document.getElementById('chat-panel');
    const participantsPanel = document.getElementById('participants-panel');
    const btnCloseChat = document.getElementById('btn-close-chat');
    const btnCloseParticipants = document.getElementById('btn-close-participants');
    const participantsList = document.getElementById('participants-list');

    // Timer
    const timerEl = document.getElementById('meeting-timer');

    // --- Initialize ---
    roomIdDisplay.textContent = roomId;
    localNameEl.textContent = userName;
    localAvatar.textContent = userName.charAt(0).toUpperCase();
    document.title = `MeetFlow — ${roomId}`;

    // Connect Socket.io
    const socket = io();

    // Initialize WebRTC
    const webrtc = new WebRTCManager(socket, roomId, userName);
    const localStream = await webrtc.initLocalStream();

    // Apply pre-join preferences
    if (!startMicEnabled) {
      const audioTrack = localStream.getAudioTracks()[0];
      if (audioTrack) audioTrack.enabled = false;
      webrtc.isMuted = true;
      localMicIndicator.classList.add('muted');
      btnMic.classList.add('off');
      toggleButtonIcons(btnMic, false);
    }

    if (!startCameraEnabled) {
      const videoTrack = localStream.getVideoTracks()[0];
      if (videoTrack) videoTrack.enabled = false;
      webrtc.isCameraOff = true;
      localCameraOff.style.display = 'flex';
      btnCamera.classList.add('off');
      toggleButtonIcons(btnCamera, false);
    }

    // Set local video
    localVideo.srcObject = localStream;
    updateVideoGridLayout();

    // If camera was not available at all
    if (webrtc.isCameraOff && startCameraEnabled) {
      localCameraOff.style.display = 'flex';
      btnCamera.classList.add('off');
      toggleButtonIcons(btnCamera, false);
    }

    if (webrtc.isMuted && startMicEnabled) {
      localMicIndicator.classList.add('muted');
      btnMic.classList.add('off');
      toggleButtonIcons(btnMic, false);
    }

    // Initialize Chat
    const chat = new ChatManager(socket, roomId, socket.id, userName);

    // Join room
    socket.emit('join-room', { roomId, userName });

    // Notify server of initial media state
    socket.emit('media-state-change', {
      roomId,
      isMuted: webrtc.isMuted,
      isCameraOff: webrtc.isCameraOff
    });

    // --- Meeting Timer ---
    const startTime = Date.now();
    setInterval(() => {
      const elapsed = Date.now() - startTime;
      const mins = Math.floor(elapsed / 60000);
      const secs = Math.floor((elapsed % 60000) / 1000);
      timerEl.textContent =
        String(mins).padStart(2, '0') + ':' + String(secs).padStart(2, '0');
    }, 1000);

    // --- WebRTC Callbacks ---
    webrtc.onRemoteStream = (peerId, stream, peerName) => {
      addRemoteVideo(peerId, stream, peerName);
    };

    webrtc.onPeerDisconnect = (peerId) => {
      removeRemoteVideo(peerId);
    };

    // --- Socket Events ---
    socket.on('user-joined', ({ userId, userName: name }) => {
      showToast(`${name} entrou na reunião`, 'success');
    });

    socket.on('user-left', ({ userId, userName: name }) => {
      removeRemoteVideo(userId);
      showToast(`${name} saiu da reunião`, 'info');
    });

    socket.on('participants-update', (participants) => {
      participantCountEl.textContent = participants.length;
      renderParticipantsList(participants);
    });

    socket.on('user-media-state', ({ userId, isMuted, isCameraOff }) => {
      updateRemoteMediaState(userId, isMuted, isCameraOff);
    });

    socket.on('user-screen-sharing', ({ userId, userName: name, isSharing }) => {
      if (isSharing) {
        showToast(`${name} está compartilhando a tela`, 'info');
      }
    });

    // --- Control Handlers ---

    // Track active panel: null, 'chat', 'participants'
    let activePanel = null;

    function openPanel(panelName) {
      // Close any open panel first
      chatPanel.classList.remove('open');
      participantsPanel.classList.remove('open');
      btnChat.classList.remove('active');
      btnParticipants.classList.remove('active');
      chat.setOpen(false);

      if (panelName === activePanel) {
        // Toggle off — was already open
        activePanel = null;
        return;
      }

      // Open requested panel
      if (panelName === 'chat') {
        chatPanel.classList.add('open');
        btnChat.classList.add('active');
        chat.setOpen(true);
      } else if (panelName === 'participants') {
        participantsPanel.classList.add('open');
        btnParticipants.classList.add('active');
      }
      activePanel = panelName;
    }

    // Mic toggle
    btnMic.addEventListener('click', () => {
      const muted = webrtc.toggleMic();
      btnMic.classList.toggle('off', muted);
      localMicIndicator.classList.toggle('muted', muted);
      toggleButtonIcons(btnMic, !muted);
    });

    // Camera toggle
    btnCamera.addEventListener('click', () => {
      const off = webrtc.toggleCamera();
      btnCamera.classList.toggle('off', off);
      localCameraOff.style.display = off ? 'flex' : 'none';
      toggleButtonIcons(btnCamera, !off);
    });

    // Screen share — creates a separate tile
    btnScreen.addEventListener('click', async () => {
      if (webrtc.isScreenSharing) {
        webrtc.stopScreenShare();
        return;
      }

      const sharing = await webrtc.toggleScreenShare();
      btnScreen.classList.toggle('active', sharing);

      if (sharing && webrtc.screenStream) {
        addScreenShareTile(webrtc.screenStream);
      }
    });

    // Handle screen share stopped externally (browser stop button)
    webrtc.onScreenShareStopped = () => {
      btnScreen.classList.remove('active');
      removeScreenShareTile();
    };

    function addScreenShareTile(stream) {
      // Remove existing if any
      removeScreenShareTile();

      const tile = document.createElement('div');
      tile.className = 'video-tile screen-share-tile';
      tile.id = 'screen-share-tile';

      tile.innerHTML = `
        <video autoplay playsinline></video>
        <div class="video-label">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--accent-emerald)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <rect x="2" y="3" width="20" height="14" rx="2" ry="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/>
          </svg>
          <span>Sua tela</span>
        </div>
        <div class="screen-share-actions">
          <button class="screen-action-btn btn-fullscreen" title="Tela cheia">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/>
              <line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/>
            </svg>
          </button>
          <button class="screen-action-btn btn-stop-share" title="Parar compartilhamento">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
            </svg>
            Parar
          </button>
        </div>
      `;

      const video = tile.querySelector('video');
      video.srcObject = stream;

      // Fullscreen button
      tile.querySelector('.btn-fullscreen').addEventListener('click', () => {
        requestFullscreen(tile);
      });

      // Stop sharing button
      tile.querySelector('.btn-stop-share').addEventListener('click', () => {
        webrtc.stopScreenShare();
      });

      // Double-click for fullscreen
      tile.addEventListener('dblclick', () => {
        requestFullscreen(tile);
      });

      // Insert as first child (prominent position)
      videoGrid.insertBefore(tile, videoGrid.firstChild);
      updateVideoGridLayout();
    }

    function removeScreenShareTile() {
      const tile = document.getElementById('screen-share-tile');
      if (tile) {
        tile.style.animation = 'fadeOut 0.3s ease forwards';
        setTimeout(() => {
          tile.remove();
          updateVideoGridLayout();
        }, 300);
      }
    }

    function requestFullscreen(element) {
      if (document.fullscreenElement || document.webkitFullscreenElement) {
        // Already in fullscreen — exit
        if (document.exitFullscreen) {
          document.exitFullscreen();
        } else if (document.webkitExitFullscreen) {
          document.webkitExitFullscreen();
        }
      } else {
        // Enter fullscreen
        if (element.requestFullscreen) {
          element.requestFullscreen();
        } else if (element.webkitRequestFullscreen) {
          element.webkitRequestFullscreen();
        }
      }
    }

    // Double click on any video tile for fullscreen
    videoGrid.addEventListener('dblclick', (e) => {
      const tile = e.target.closest('.video-tile');
      if (tile && !tile.classList.contains('screen-share-tile')) {
        requestFullscreen(tile);
      }
    });

    // Chat toggle (fixed: only one panel at a time)
    btnChat.addEventListener('click', () => {
      openPanel('chat');
    });

    btnCloseChat.addEventListener('click', () => {
      openPanel(null);
      activePanel = null;
    });

    // Participants toggle (fixed: only one panel at a time)
    btnParticipants.addEventListener('click', () => {
      openPanel('participants');
    });

    btnCloseParticipants.addEventListener('click', () => {
      openPanel(null);
      activePanel = null;
    });

    // Copy link
    btnCopyLink.addEventListener('click', () => {
      const link = window.location.href;
      navigator.clipboard.writeText(link).then(() => {
        showToast('Link copiado!', 'success');
      });
    });

    // Leave meeting
    btnLeave.addEventListener('click', () => {
      if (confirm('Deseja sair da reunião?')) {
        webrtc.destroy();
        socket.disconnect();
        window.location.href = '/';
      }
    });

    // --- Helper Functions ---

    function addRemoteVideo(peerId, stream, peerName) {
      const existing = document.getElementById(`tile-${peerId}`);
      if (existing) existing.remove();

      const tile = document.createElement('div');
      tile.className = 'video-tile';
      tile.id = `tile-${peerId}`;

      const initial = (peerName || '?').charAt(0).toUpperCase();

      tile.innerHTML = `
        <video autoplay playsinline></video>
        <div class="video-label">
          <div class="mic-indicator" id="mic-${peerId}">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/>
              <path d="M19 10v2a7 7 0 0 1-14 0v-2"/>
            </svg>
          </div>
          <span>${escapeHtml(peerName || 'Anônimo')}</span>
        </div>
        <div class="camera-off-overlay" id="cam-off-${peerId}" style="display:none;">
          <div class="avatar-circle">${initial}</div>
        </div>
      `;

      tile.querySelector('video').srcObject = stream;
      videoGrid.appendChild(tile);
      updateVideoGridLayout();
    }

    function removeRemoteVideo(peerId) {
      const tile = document.getElementById(`tile-${peerId}`);
      if (tile) {
        tile.style.animation = 'fadeOut 0.3s ease forwards';
        setTimeout(() => {
          tile.remove();
          updateVideoGridLayout();
        }, 300);
      }
    }

    function updateRemoteMediaState(peerId, isMuted, isCameraOff) {
      const mic = document.getElementById(`mic-${peerId}`);
      const camOff = document.getElementById(`cam-off-${peerId}`);
      if (mic) mic.classList.toggle('muted', isMuted);
      if (camOff) camOff.style.display = isCameraOff ? 'flex' : 'none';
    }

    function updateVideoGridLayout() {
      const hasScreenShare = !!videoGrid.querySelector('.screen-share-tile');
      videoGrid.classList.toggle('has-screen-share', hasScreenShare);
      const tiles = videoGrid.querySelectorAll('.video-tile');
      videoGrid.setAttribute('data-count', tiles.length);
    }

    function renderParticipantsList(participants) {
      participantsList.innerHTML = '';
      participants.forEach(p => {
        const initial = (p.userName || '?').charAt(0).toUpperCase();
        const item = document.createElement('div');
        item.className = 'participant-item';
        item.innerHTML = `
          <div class="participant-avatar">${initial}</div>
          <div class="participant-name">
            ${escapeHtml(p.userName)}
            ${p.id === socket.id ? ' <span style="color: var(--text-muted); font-size: 11px;">(Você)</span>' : ''}
          </div>
          <div class="participant-status">
            ${p.isMuted ? '<svg class="muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="1" y1="1" x2="23" y2="23"/><path d="M9 9v3a3 3 0 0 0 5.12 2.12M15 9.34V4a3 3 0 0 0-5.94-.6"/></svg>' : ''}
            ${p.isCameraOff ? '<svg class="muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 16v1a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h2m5.66 0H14a2 2 0 0 1 2 2v3.34l1 1L23 7v10"/><line x1="1" y1="1" x2="23" y2="23"/></svg>' : ''}
          </div>
        `;
        participantsList.appendChild(item);
      });
    }

    function toggleButtonIcons(btn, showOn) {
      const iconOn = btn.querySelector('.icon-on');
      const iconOff = btn.querySelector('.icon-off');
      if (iconOn) iconOn.style.display = showOn ? 'block' : 'none';
      if (iconOff) iconOff.style.display = showOn ? 'none' : 'block';
    }

    function showToast(message, type = 'info') {
      const container = document.getElementById('toast-container');
      const toast = document.createElement('div');
      toast.className = `toast ${type}`;
      toast.textContent = message;
      container.appendChild(toast);
      setTimeout(() => {
        toast.remove();
      }, 3000);
    }

    function escapeHtml(text) {
      const div = document.createElement('div');
      div.textContent = text;
      return div.innerHTML;
    }

    // --- Handle page unload ---
    window.addEventListener('beforeunload', () => {
      webrtc.destroy();
      socket.disconnect();
    });
  }
});
