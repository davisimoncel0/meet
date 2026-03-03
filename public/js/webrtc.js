/**
 * WebRTC Connection Manager
 * Handles peer-to-peer video/audio connections
 */
class WebRTCManager {
  constructor(socket, roomId, userName) {
    this.socket = socket;
    this.roomId = roomId;
    this.userName = userName;
    this.localStream = null;
    this.screenStream = null;
    this.peers = new Map(); // peerId -> { connection, stream, userName }
    this.isMuted = false;
    this.isCameraOff = false;
    this.isScreenSharing = false;

    this.iceServers = {
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' },
        { urls: 'stun:stun2.l.google.com:19302' },
        { urls: 'stun:stun3.l.google.com:19302' },
      ]
    };

    this.onRemoteStream = null;    // callback(peerId, stream, userName)
    this.onPeerDisconnect = null;  // callback(peerId)
    this.onSpeaking = null;        // callback(peerId, isSpeaking)
    this.onScreenShareStopped = null; // callback()

    this._setupSocketListeners();
  }

  /**
   * Initialize local media stream
   */
  async initLocalStream() {
    try {
      this.localStream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          facingMode: 'user'
        },
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        }
      });
      return this.localStream;
    } catch (err) {
      console.error('Failed to get local media:', err);
      // Try audio only
      try {
        this.localStream = await navigator.mediaDevices.getUserMedia({
          video: false,
          audio: true
        });
        this.isCameraOff = true;
        return this.localStream;
      } catch (audioErr) {
        console.error('Failed to get any media:', audioErr);
        // Create empty stream
        this.localStream = new MediaStream();
        this.isMuted = true;
        this.isCameraOff = true;
        return this.localStream;
      }
    }
  }

  /**
   * Setup socket event listeners for WebRTC signaling
   */
  _setupSocketListeners() {
    this.socket.on('user-joined', async ({ userId, userName }) => {
      console.log(`🔗 Creating offer for ${userName} (${userId})`);
      await this._createPeerConnection(userId, userName, true);
    });

    this.socket.on('offer', async ({ from, userName, offer }) => {
      console.log(`📥 Received offer from ${userName} (${from})`);
      await this._createPeerConnection(from, userName, false);
      const pc = this.peers.get(from)?.connection;
      if (pc) {
        await pc.setRemoteDescription(new RTCSessionDescription(offer));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        this.socket.emit('answer', { to: from, answer });
      }
    });

    this.socket.on('answer', async ({ from, answer }) => {
      const pc = this.peers.get(from)?.connection;
      if (pc) {
        await pc.setRemoteDescription(new RTCSessionDescription(answer));
      }
    });

    this.socket.on('ice-candidate', async ({ from, candidate }) => {
      const pc = this.peers.get(from)?.connection;
      if (pc && candidate) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch (err) {
          console.error('Error adding ICE candidate:', err);
        }
      }
    });

    this.socket.on('user-left', ({ userId }) => {
      this._removePeer(userId);
    });
  }

  /**
   * Create a peer connection
   */
  async _createPeerConnection(peerId, peerName, isInitiator) {
    if (this.peers.has(peerId)) {
      this._removePeer(peerId);
    }

    const pc = new RTCPeerConnection(this.iceServers);
    this.peers.set(peerId, { connection: pc, stream: null, userName: peerName });

    // Add local tracks
    if (this.localStream) {
      this.localStream.getTracks().forEach(track => {
        pc.addTrack(track, this.localStream);
      });
    }

    // Handle ICE candidates
    pc.onicecandidate = (event) => {
      if (event.candidate) {
        this.socket.emit('ice-candidate', {
          to: peerId,
          candidate: event.candidate
        });
      }
    };

    // Handle remote stream
    pc.ontrack = (event) => {
      const stream = event.streams[0];
      const peer = this.peers.get(peerId);
      if (peer) {
        peer.stream = stream;
      }
      if (this.onRemoteStream) {
        this.onRemoteStream(peerId, stream, peerName);
      }
    };

    // Handle connection state
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        this._removePeer(peerId);
      }
    };

    // Create offer if initiator
    if (isInitiator) {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      this.socket.emit('offer', { to: peerId, offer });
    }
  }

  /**
   * Remove a peer connection
   */
  _removePeer(peerId) {
    const peer = this.peers.get(peerId);
    if (peer) {
      if (peer.connection) {
        peer.connection.close();
      }
      this.peers.delete(peerId);
      if (this.onPeerDisconnect) {
        this.onPeerDisconnect(peerId);
      }
    }
  }

  /**
   * Toggle microphone
   */
  toggleMic() {
    if (this.localStream) {
      const audioTrack = this.localStream.getAudioTracks()[0];
      if (audioTrack) {
        audioTrack.enabled = !audioTrack.enabled;
        this.isMuted = !audioTrack.enabled;
      }
    }
    this.socket.emit('media-state-change', {
      roomId: this.roomId,
      isMuted: this.isMuted,
      isCameraOff: this.isCameraOff
    });
    return this.isMuted;
  }

  /**
   * Toggle camera
   */
  toggleCamera() {
    if (this.localStream) {
      const videoTrack = this.localStream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.enabled = !videoTrack.enabled;
        this.isCameraOff = !videoTrack.enabled;
      }
    }
    this.socket.emit('media-state-change', {
      roomId: this.roomId,
      isMuted: this.isMuted,
      isCameraOff: this.isCameraOff
    });
    return this.isCameraOff;
  }

  /**
   * Start screen sharing — separate from camera
   */
  async startScreenShare() {
    try {
      this.screenStream = await navigator.mediaDevices.getDisplayMedia({
        video: { cursor: 'always' },
        audio: false
      });

      const screenTrack = this.screenStream.getVideoTracks()[0];

      this.isScreenSharing = true;
      this.socket.emit('screen-share-started', { roomId: this.roomId });

      // Handle user stopping screen share via browser UI
      screenTrack.onended = () => {
        this.stopScreenShare();
      };

      return this.screenStream;
    } catch (err) {
      console.error('Screen share failed:', err);
      return null;
    }
  }

  /**
   * Stop screen sharing
   */
  stopScreenShare() {
    if (this.screenStream) {
      this.screenStream.getTracks().forEach(t => t.stop());
      this.screenStream = null;
    }

    this.isScreenSharing = false;
    this.socket.emit('screen-share-stopped', { roomId: this.roomId });

    if (this.onScreenShareStopped) {
      this.onScreenShareStopped();
    }
  }

  /**
   * Toggle screen sharing
   */
  async toggleScreenShare() {
    if (this.isScreenSharing) {
      this.stopScreenShare();
      return false;
    } else {
      const stream = await this.startScreenShare();
      return stream !== null;
    }
  }

  /**
   * Cleanup all connections
   */
  destroy() {
    this.peers.forEach((peer, peerId) => {
      this._removePeer(peerId);
    });

    if (this.localStream) {
      this.localStream.getTracks().forEach(t => t.stop());
    }

    if (this.screenStream) {
      this.screenStream.getTracks().forEach(t => t.stop());
    }
  }
}

// Make globally available
window.WebRTCManager = WebRTCManager;
