(function () {
  const { utils } = window.ChatX;

  const RTC_CONFIG = {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:stun2.l.google.com:19302' },
      { urls: 'stun:stun3.l.google.com:19302' },
      { urls: 'stun:stun.cloudflare.com:3478' }
    ],
    iceCandidatePoolSize: 4
  };

  class TonePlayer {
    constructor() {
      this.timer = null;
      this.ctx = null;
    }
    start(type = 'incoming') {
      this.stop();
      const playBurst = () => {
        try {
          const AudioCtx = window.AudioContext || window.webkitAudioContext;
          if (!AudioCtx) return;
          if (!this.ctx) this.ctx = new AudioCtx();
          if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
          const now = this.ctx.currentTime;
          const osc = this.ctx.createOscillator();
          const gain = this.ctx.createGain();
          osc.type = 'sine';
          if (type === 'incoming') {
            osc.frequency.setValueAtTime(523.25, now);
            osc.frequency.setValueAtTime(659.25, now + 0.16);
            osc.frequency.setValueAtTime(783.99, now + 0.32);
            gain.gain.setValueAtTime(0.06, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
            osc.connect(gain);
            gain.connect(this.ctx.destination);
            osc.start(now);
            osc.stop(now + 0.58);
          } else {
            osc.frequency.setValueAtTime(440, now);
            gain.gain.setValueAtTime(0.035, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.7);
            osc.connect(gain);
            gain.connect(this.ctx.destination);
            osc.start(now);
            osc.stop(now + 0.72);
          }
        } catch {
          // ignore autoplay block
        }
      };
      playBurst();
      this.timer = setInterval(playBurst, type === 'incoming' ? 1800 : 2600);
    }
    stop() {
      if (this.timer) {
        clearInterval(this.timer);
        this.timer = null;
      }
    }
  }

  function ensureAudioContainer() {
    let box = document.getElementById('call-audio-elements');
    if (!box) {
      box = document.createElement('div');
      box.id = 'call-audio-elements';
      box.style.display = 'none';
      document.body.appendChild(box);
    }
    return box;
  }

  const CallManager = {
    socket: null,
    tone: new TonePlayer(),
    activeCall: null,
    incomingData: null,
    localStream: null,
    screenStream: null,
    // peerUserId -> { pc, stream, pendingCandidates, audioEl, videoEl, tileEl }
    peers: new Map(),
    muted: false,
    videoOff: true,
    screenSharing: false,
    facingMode: 'user',
    currentVideoDeviceId: null,
    splitView: false,
    durationTimer: null,
    minimized: false,
    _uiBound: false,
    _socketBoundFor: null,
    hooks: {
      getCurrentUser: () => null,
      getUsers: () => [],
      openModal: () => {},
      closeModal: () => {},
      openConversation: () => {}
    },

    init(socket, hooks) {
      this.socket = socket;
      this.hooks = Object.assign(this.hooks, hooks);
      if (!this._uiBound) {
        this._bindUI();
        this._uiBound = true;
      }
      if (this._socketBoundFor !== socket) {
        this._bindSocket();
        this._socketBoundFor = socket;
      }
    },

    _bindUI() {
      document.getElementById('icb-accept-btn').addEventListener('click', () => this.acceptIncoming());
      document.getElementById('icb-decline-btn').addEventListener('click', () => this.declineIncoming());
      document.getElementById('call-mute-btn').addEventListener('click', () => this.toggleMute());
      document.getElementById('call-video-btn').addEventListener('click', () => this.toggleVideo());
      document.getElementById('call-flip-btn').addEventListener('click', () => this.switchCamera());
      document.getElementById('call-split-btn').addEventListener('click', () => this.toggleSplitView());
      document.getElementById('call-split-top-btn').addEventListener('click', () => this.toggleSplitView());
      document.getElementById('call-screen-btn').addEventListener('click', () => this.toggleScreenShare());
      document.getElementById('call-end-btn').addEventListener('click', () => this.leaveCall());
      document.getElementById('call-minimize-btn').addEventListener('click', () => this.setMinimized(true));
      document.getElementById('call-minimized-pill').addEventListener('click', () => this.setMinimized(false));
      document.getElementById('call-invite-btn').addEventListener('click', () => this.openInviteModal());
    },

    _bindSocket() {
      if (!this.socket) return;

      this.socket.on('call:incoming', (data) => {
        if (this.activeCall) {
          this.socket.emit('call:decline', { callId: data.call.id });
          return;
        }
        this.incomingData = data;
        this._showIncomingBanner(data);
        this.tone.start('incoming');
      });

      this.socket.on('call:state', ({ call }) => {
        if (!this.activeCall || this.activeCall.id !== call.id) return;
        this.activeCall = call;
        if (call.connectedAt) {
          this.tone.stop();
          this._startDurationTimer();
        }
        this._renderGrid();
      });

      this.socket.on('call:peer-joined', async ({ callId, userId, call }) => {
        if (!this.activeCall || this.activeCall.id !== callId) return;
        this.activeCall = call;
        this.tone.stop();
        if (call.connectedAt) this._startDurationTimer();
        this._renderGrid();
        await this._createOfferForPeer(userId);
      });

      this.socket.on('call:signal', async ({ callId, fromUserId, signal }) => {
        if (!this.activeCall || this.activeCall.id !== callId) return;
        await this._handleSignal(fromUserId, signal);
      });

      this.socket.on('call:peer-declined', ({ callId, userName }) => {
        if (!this.activeCall || this.activeCall.id !== callId) return;
        utils.showToast(`${userName || 'User'} declined the call`);
      });

      this.socket.on('call:peer-left', ({ callId, userId }) => {
        if (!this.activeCall || this.activeCall.id !== callId) return;
        this._closePeer(userId);
        this._renderGrid();
      });

      this.socket.on('call:ended', ({ callId, status }) => {
        if (this.incomingData && this.incomingData.call.id === callId) {
          this._hideIncomingBanner();
          this.incomingData = null;
          this.tone.stop();
        }
        if (this.activeCall && this.activeCall.id === callId) {
          utils.showToast(
            status === 'declined' ? 'Call declined' :
              status === 'missed' ? 'Call missed' : 'Call ended'
          );
          this._cleanup();
        }
      });
    },

    async startCall(conversation, callType = 'voice') {
      if (!conversation || !this.socket) return;
      if (this.activeCall) {
        this.setMinimized(false);
        return;
      }

      const wantVideo = callType === 'video';
      this.muted = false;
      this.videoOff = !wantVideo;
      this.screenSharing = false;
      this.facingMode = 'user';
      this.currentVideoDeviceId = null;
      await this._acquireLocalMedia(wantVideo);

      this.socket.emit('call:start', {
        conversationId: conversation.id,
        callType,
        muted: this.muted,
        videoOff: this.videoOff
      }, (res) => {
        if (!res || res.error) {
          utils.showToast((res && res.error) || 'Could not start call', 'error');
          this._cleanup();
          return;
        }
        this.activeCall = res.call;
        this._openOverlay(conversation.name, res.isBotCall ? `Personal AI Call • ${conversation.name}` : 'Calling...');
        this.tone.start('outgoing');
        if (res.isBotCall) {
          this._showNotice('Tip: Live face & voice calls work between 2 real user accounts (try opening another tab/device)! Or tap 🔊 on AI messages.');
        }
        this._renderGrid();
      });
    },

    async acceptIncoming() {
      if (!this.incomingData || !this.socket) return;
      const data = this.incomingData;
      this.incomingData = null;
      this._hideIncomingBanner();
      this.tone.stop();

      const wantVideo = data.call.callType === 'video';
      this.muted = false;
      this.videoOff = !wantVideo;
      this.screenSharing = false;
      this.facingMode = 'user';
      this.currentVideoDeviceId = null;
      await this._acquireLocalMedia(wantVideo);

      this.socket.emit('call:join', {
        callId: data.call.id,
        muted: this.muted,
        videoOff: this.videoOff
      }, (res) => {
        if (!res || res.error) {
          utils.showToast((res && res.error) || 'Call already ended', 'error');
          this._cleanup();
          return;
        }
        this.activeCall = res.call;
        this._openOverlay(data.conversationName || data.caller.name, 'Connecting...');
        if (res.call.connectedAt) this._startDurationTimer();
        this._renderGrid();
      });
    },

    declineIncoming() {
      if (!this.incomingData || !this.socket) return;
      this.socket.emit('call:decline', { callId: this.incomingData.call.id });
      this.incomingData = null;
      this._hideIncomingBanner();
      this.tone.stop();
    },

    leaveCall() {
      if (!this.activeCall) return this._cleanup();
      const callId = this.activeCall.id;
      this.socket.emit('call:leave', { callId });
      this._cleanup();
    },

    async _acquireLocalMedia(wantVideo) {
      this._clearNotice();
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        this._showNotice('Camera/Mic requires HTTPS or localhost! Open the https:// site and allow permissions.');
        this.localStream = null;
        this.muted = true;
        this.videoOff = true;
        return;
      }

      const audioConstraints = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
      const videoConstraints = { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: this.facingMode || 'user' };

      try {
        this.localStream = await navigator.mediaDevices.getUserMedia({
          audio: audioConstraints,
          video: wantVideo ? videoConstraints : false
        });
        this.localStream.getTracks().forEach((t) => { t.enabled = true; });
        const vTrack = this.localStream.getVideoTracks()[0];
        if (vTrack && vTrack.getSettings) {
          this.currentVideoDeviceId = vTrack.getSettings().deviceId || null;
        }
        this.muted = this.localStream.getAudioTracks().length === 0;
        this.videoOff = !wantVideo || this.localStream.getVideoTracks().length === 0;
      } catch (err) {
        if (wantVideo) {
          try {
            this.localStream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints, video: false });
            this.localStream.getTracks().forEach((t) => { t.enabled = true; });
            this.muted = false;
            this.videoOff = true;
            this._showNotice('Camera blocked or busy — joined with Voice only. Check browser camera permission.');
            return;
          } catch {
            // Try video only if mic failed
            try {
              this.localStream = await navigator.mediaDevices.getUserMedia({ audio: false, video: videoConstraints });
              this.localStream.getTracks().forEach((t) => { t.enabled = true; });
              this.muted = true;
              this.videoOff = false;
              this._showNotice('Microphone blocked or unavailable — joined with Camera only.');
              return;
            } catch {
              // Both unavailable
            }
          }
        }
        this.localStream = null;
        this.muted = true;
        this.videoOff = true;
        this._showNotice(`Mic/Camera permission denied (${err.name || 'blocked'}). Click the lock icon in browser address bar to allow!`);
      }
    },

    _ensurePeer(peerUserId) {
      if (this.peers.has(peerUserId)) return this.peers.get(peerUserId);

      const pc = new RTCPeerConnection(RTC_CONFIG);
      const remoteStream = new MediaStream();
      const audioEl = document.createElement('audio');
      audioEl.autoplay = true;
      audioEl.playsInline = true;
      audioEl.srcObject = remoteStream;
      ensureAudioContainer().appendChild(audioEl);

      const entry = {
        pc,
        stream: remoteStream,
        pendingCandidates: [],
        audioEl,
        hasRemoteVideo: false
      };
      this.peers.set(peerUserId, entry);

      // Add local tracks OR recvonly transceivers so remote audio/video ALWAYS flows
      let hasAudioSender = false;
      let hasVideoSender = false;
      if (this.localStream) {
        for (const track of this.localStream.getTracks()) {
          pc.addTrack(track, this.localStream);
          if (track.kind === 'audio') hasAudioSender = true;
          if (track.kind === 'video') hasVideoSender = true;
        }
      }
      if (!hasAudioSender) {
        try { pc.addTransceiver('audio', { direction: 'recvonly' }); } catch {}
      }
      if (!hasVideoSender) {
        try { pc.addTransceiver('video', { direction: 'recvonly' }); } catch {}
      }

      pc.onicecandidate = (event) => {
        if (event.candidate && this.activeCall) {
          this.socket.emit('call:signal', {
            callId: this.activeCall.id,
            targetUserId: peerUserId,
            signal: { type: 'ice-candidate', candidate: event.candidate }
          });
        }
      };

      pc.ontrack = (event) => {
        const track = event.track;
        if (!entry.stream.getTracks().some((t) => t.id === track.id)) {
          entry.stream.addTrack(track);
        }
        if (event.streams && event.streams[0]) {
          for (const st of event.streams[0].getTracks()) {
            if (!entry.stream.getTracks().some((t) => t.id === st.id)) {
              entry.stream.addTrack(st);
            }
          }
        }
        if (track.kind === 'audio') {
          entry.audioEl.srcObject = entry.stream;
          entry.audioEl.play().catch(() => {});
        }
        if (track.kind === 'video') {
          entry.hasRemoteVideo = true;
          track.onunmute = () => this._renderGrid();
          track.onended = () => this._renderGrid();
        }
        this._renderGrid();
      };

      pc.onconnectionstatechange = () => {
        const st = pc.connectionState;
        if (st === 'connected') {
          this.tone.stop();
          this._clearNotice();
          this._startDurationTimer();
          entry.audioEl.play().catch(() => {});
        } else if (st === 'connecting') {
          document.getElementById('call-status-text').textContent = 'Connecting...';
        } else if (st === 'failed') {
          this._showNotice('Direct network connection failed (NAT/firewall). Try same Wi-Fi or reload call.');
        }
      };

      return entry;
    },

    async _flushCandidates(entry) {
      while (entry.pendingCandidates.length > 0) {
        const cand = entry.pendingCandidates.shift();
        try {
          await entry.pc.addIceCandidate(new RTCIceCandidate(cand));
        } catch (err) {
          console.warn('Queued ICE candidate error:', err);
        }
      }
    },

    async _createOfferForPeer(peerUserId) {
      try {
        const entry = this._ensurePeer(peerUserId);
        const offer = await entry.pc.createOffer();
        await entry.pc.setLocalDescription(offer);
        this.socket.emit('call:signal', {
          callId: this.activeCall.id,
          targetUserId: peerUserId,
          signal: { type: 'offer', sdp: entry.pc.localDescription }
        });
      } catch (err) {
        console.warn('Offer error:', err);
      }
    },

    async _handleSignal(fromUserId, signal) {
      try {
        const entry = this._ensurePeer(fromUserId);
        const pc = entry.pc;

        if (signal.type === 'offer') {
          await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
          await this._flushCandidates(entry);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          this.socket.emit('call:signal', {
            callId: this.activeCall.id,
            targetUserId: fromUserId,
            signal: { type: 'answer', sdp: pc.localDescription }
          });
        } else if (signal.type === 'answer') {
          await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
          await this._flushCandidates(entry);
        } else if (signal.type === 'ice-candidate' && signal.candidate) {
          if (pc.remoteDescription && pc.remoteDescription.type) {
            await pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
          } else {
            // Queue ICE candidate until remoteDescription is set!
            entry.pendingCandidates.push(signal.candidate);
          }
        }
      } catch (err) {
        console.warn('Signal handling error:', err);
      }
    },

    _closePeer(peerUserId) {
      const entry = this.peers.get(peerUserId);
      if (entry) {
        try { entry.pc.close(); } catch {}
        try { entry.audioEl.srcObject = null; entry.audioEl.remove(); } catch {}
        this.peers.delete(peerUserId);
      }
      const tile = document.querySelector(`#call-grid .call-tile[data-peer-id="${peerUserId}"]`);
      if (tile) tile.remove();
    },

    toggleMute() {
      if (!this.localStream || this.localStream.getAudioTracks().length === 0) {
        utils.showToast('No microphone available.', 'error');
        return;
      }
      this.muted = !this.muted;
      this.localStream.getAudioTracks().forEach((t) => { t.enabled = !this.muted; });
      this._syncControls();
      this._emitMediaState();
      this._renderGrid();
    },

    async toggleVideo() {
      const nextOff = !this.videoOff;
      if (!nextOff && (!this.localStream || this.localStream.getVideoTracks().length === 0)) {
        try {
          const camStream = await navigator.mediaDevices.getUserMedia({
            video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: this.facingMode || 'user' }
          });
          const track = camStream.getVideoTracks()[0];
          if (track && track.getSettings) {
            this.currentVideoDeviceId = track.getSettings().deviceId || null;
          }
          if (!this.localStream) this.localStream = new MediaStream();
          this.localStream.addTrack(track);
          for (const entry of this.peers.values()) {
            const videoTrans = entry.pc.getTransceivers().find((tr) => tr.receiver?.track?.kind === 'video' || tr.sender?.track?.kind === 'video');
            if (videoTrans && videoTrans.sender) {
              await videoTrans.sender.replaceTrack(track);
              videoTrans.direction = 'sendrecv';
            } else {
              entry.pc.addTrack(track, this.localStream);
            }
          }
          for (const peerId of this.peers.keys()) await this._createOfferForPeer(peerId);
          this.videoOff = false;
        } catch {
          utils.showToast('Camera permission denied or unavailable.', 'error');
          return;
        }
      } else {
        this.videoOff = nextOff;
        if (this.localStream) {
          this.localStream.getVideoTracks().forEach((t) => { t.enabled = !this.videoOff; });
        }
      }
      this._syncControls();
      this._emitMediaState();
      this._renderGrid();
    },

    async switchCamera() {
      if (this.screenSharing) {
        utils.showToast('Screen sharing band karke camera switch karein.');
        return;
      }
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        utils.showToast('Camera switching is not supported in this browser.', 'error');
        return;
      }

      const flipBtn = document.getElementById('call-flip-btn');
      if (flipBtn) {
        flipBtn.classList.remove('is-flipping');
        void flipBtn.offsetWidth;
        flipBtn.classList.add('is-flipping');
      }

      const prevFacing = this.facingMode || 'user';
      const nextFacing = prevFacing === 'user' ? 'environment' : 'user';
      const oldTrack = this.localStream ? this.localStream.getVideoTracks()[0] : null;
      const oldDeviceId = (oldTrack && oldTrack.getSettings && oldTrack.getSettings().deviceId) || this.currentVideoDeviceId;

      const tryAcquire = async (videoConstraint) => {
        return navigator.mediaDevices.getUserMedia({ audio: false, video: videoConstraint });
      };

      const acquireNextStream = async () => {
        // 1) Try exact facingMode first (best for phones)
        try {
          return await tryAcquire({
            width: { ideal: 640 },
            height: { ideal: 480 },
            facingMode: { exact: nextFacing }
          });
        } catch (err) {
          // 2) On devices with 2+ cameras, fall back to deviceId switching
          let videoDevices = [];
          try {
            const all = await navigator.mediaDevices.enumerateDevices();
            videoDevices = all.filter((d) => d.kind === 'videoinput');
          } catch {}

          if (videoDevices.length >= 2) {
            const idx = videoDevices.findIndex((d) => d.deviceId && d.deviceId === oldDeviceId);
            const nextDev = videoDevices[(idx + 1) % videoDevices.length];
            if (nextDev && nextDev.deviceId) {
              return await tryAcquire({
                width: { ideal: 640 },
                height: { ideal: 480 },
                deviceId: { exact: nextDev.deviceId }
              });
            }
          }

          if (videoDevices.length <= 1) {
            const singleErr = new Error('ONLY_ONE_CAMERA');
            singleErr.code = 'ONLY_ONE_CAMERA';
            throw singleErr;
          }
          throw err;
        }
      };

      let newStream = null;
      try {
        newStream = await acquireNextStream();
      } catch (err) {
        if (err && err.code === 'ONLY_ONE_CAMERA') {
          utils.showToast('Is device me sirf 1 camera available hai.');
          return;
        }
        // Many mobile browsers require stopping the active camera track before opening the other lens
        if (oldTrack && (err.name === 'NotReadableError' || err.name === 'AbortError' || err.name === 'OverconstrainedError')) {
          try { oldTrack.stop(); } catch {}
          try {
            newStream = await acquireNextStream();
          } catch (retryErr) {
            // Re-open previous camera so the call doesn't stay black
            try {
              newStream = await tryAcquire({ width: { ideal: 640 }, height: { ideal: 480 }, facingMode: prevFacing });
              utils.showToast('Back/Front camera switch nahi ho paya — wahi camera active hai.', 'error');
              if (newStream) {
                const recTrack = newStream.getVideoTracks()[0];
                if (recTrack) {
                  await this._replaceLocalVideoTrack(recTrack, oldTrack);
                  this.currentVideoDeviceId = (recTrack.getSettings && recTrack.getSettings().deviceId) || oldDeviceId;
                }
              }
              return;
            } catch {
              utils.showToast(`Camera switch failed (${retryErr.name || 'blocked'}).`, 'error');
              this.videoOff = true;
              this._syncControls();
              this._emitMediaState();
              this._renderGrid();
              return;
            }
          }
        } else {
          utils.showToast('Back/Front camera switch nahi ho paya.', 'error');
          return;
        }
      }

      const newTrack = newStream && newStream.getVideoTracks()[0];
      if (!newTrack) {
        utils.showToast('Camera track nahi mila.', 'error');
        return;
      }

      const newSettings = newTrack.getSettings ? newTrack.getSettings() : {};
      const actualFacing = newSettings.facingMode || nextFacing;
      this.facingMode = actualFacing === 'environment' ? 'environment' : (actualFacing === 'user' ? 'user' : nextFacing);
      this.currentVideoDeviceId = newSettings.deviceId || null;

      await this._replaceLocalVideoTrack(newTrack, oldTrack);
      this.videoOff = false;
      this._syncControls();
      this._emitMediaState();
      this._renderGrid();
      utils.showToast(this.facingMode === 'environment' ? '📷 Back Camera ON' : '🤳 Front Camera ON');
    },

    async _replaceLocalVideoTrack(newTrack, oldTrack) {
      if (!this.localStream) this.localStream = new MediaStream();
      if (oldTrack) {
        try { this.localStream.removeTrack(oldTrack); } catch {}
        try { oldTrack.stop(); } catch {}
      }
      this.localStream.addTrack(newTrack);
      newTrack.enabled = true;

      let needsRenegotiate = false;
      for (const entry of this.peers.values()) {
        const videoTrans = entry.pc.getTransceivers().find(
          (tr) => tr.receiver?.track?.kind === 'video' || tr.sender?.track?.kind === 'video'
        );
        if (videoTrans && videoTrans.sender) {
          await videoTrans.sender.replaceTrack(newTrack);
          if (videoTrans.direction !== 'sendrecv') {
            videoTrans.direction = 'sendrecv';
            needsRenegotiate = true;
          }
        } else {
          entry.pc.addTrack(newTrack, this.localStream);
          needsRenegotiate = true;
        }
      }
      if (needsRenegotiate) {
        for (const peerId of this.peers.keys()) await this._createOfferForPeer(peerId);
      }
    },

    toggleSplitView() {
      this.setSplitView(!this.splitView);
    },

    setSplitView(val) {
      this.splitView = Boolean(val);
      const overlay = document.getElementById('call-overlay');
      if (!this.activeCall) {
        this.splitView = false;
        document.body.classList.remove('call-split-active', 'split-show-list');
        if (overlay) overlay.classList.remove('is-split');
        return;
      }

      if (this.splitView) {
        this.minimized = false;
        if (overlay) {
          overlay.classList.remove('hidden');
          overlay.classList.add('is-split');
        }
        document.getElementById('call-minimized-pill').classList.add('hidden');
        document.body.classList.add('call-split-active');
        document.body.classList.remove('split-show-list');
        if (this.activeCall.conversationId && typeof this.hooks.openConversation === 'function') {
          this.hooks.openConversation(this.activeCall.conversationId);
        }
      } else {
        document.body.classList.remove('call-split-active', 'split-show-list');
        if (overlay) overlay.classList.remove('is-split');
      }
      this._syncControls();
      this._renderGrid();
    },

    async toggleScreenShare() {
      if (this.screenSharing) {
        await this._stopScreenShare();
        return;
      }
      if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
        utils.showToast('Screen sharing is not supported in this browser', 'error');
        return;
      }
      try {
        this.screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
        const screenTrack = this.screenStream.getVideoTracks()[0];
        this.screenSharing = true;
        this.videoOff = false;
        for (const entry of this.peers.values()) {
          const sender = entry.pc.getSenders().find((s) => s.track && s.track.kind === 'video');
          if (sender) await sender.replaceTrack(screenTrack);
          else entry.pc.addTrack(screenTrack, this.screenStream);
        }
        screenTrack.onended = () => this._stopScreenShare();
        this._syncControls();
        this._emitMediaState();
        this._renderGrid();
      } catch {
        // cancelled by user
      }
    },

    async _stopScreenShare() {
      if (this.screenStream) {
        this.screenStream.getTracks().forEach((t) => t.stop());
        this.screenStream = null;
      }
      this.screenSharing = false;
      const camTrack = this.localStream ? this.localStream.getVideoTracks()[0] : null;
      for (const entry of this.peers.values()) {
        const sender = entry.pc.getSenders().find((s) => s.track && s.track.kind === 'video');
        if (sender && camTrack) await sender.replaceTrack(camTrack);
      }
      this._syncControls();
      this._emitMediaState();
      this._renderGrid();
    },

    _emitMediaState() {
      if (this.activeCall && this.socket) {
        this.socket.emit('call:media-state', {
          callId: this.activeCall.id,
          muted: this.muted,
          videoOff: this.videoOff,
          screenSharing: this.screenSharing
        });
      }
    },

    openInviteModal() {
      if (!this.activeCall) return;
      const me = this.hooks.getCurrentUser();
      const inCallIds = new Set(this.activeCall.participants.map((p) => p.userId));
      const candidates = this.hooks.getUsers().filter((u) => !u.isBot && u.id !== me.id && !inCallIds.has(u.id));

      const body = candidates.length === 0
        ? `<div class="list-empty">No other users available to invite right now.</div>`
        : `
          <div class="pick-user-list">
            ${candidates.map((u) => `
              <label class="pick-user-row">
                <input type="checkbox" value="${utils.escapeHtml(u.id)}" />
                ${utils.avatarHtml(u, 'avatar-sm')}
                <div class="member-meta">
                  <div class="member-name">${utils.escapeHtml(u.name)}</div>
                  <div class="member-sub">${u.online ? 'Online' : 'Offline'}</div>
                </div>
              </label>
            `).join('')}
          </div>
          <button type="button" class="btn-primary btn-block" id="invite-call-confirm">Invite to Group Call</button>
        `;
      this.hooks.openModal('Add to Group Call', body);
      const confirmBtn = document.getElementById('invite-call-confirm');
      if (confirmBtn) {
        confirmBtn.addEventListener('click', () => {
          const checked = Array.from(document.querySelectorAll('#modal-body input[type="checkbox"]:checked')).map((i) => i.value);
          if (checked.length === 0) return utils.showToast('Select at least one user', 'error');
          this.socket.emit('call:invite', { callId: this.activeCall.id, userIds: checked });
          this.hooks.closeModal();
          utils.showToast(`Invited ${checked.length} user(s) to call`, 'success');
        });
      }
    },

    _openOverlay(title, statusText) {
      document.getElementById('call-title').textContent = title || 'Call';
      document.getElementById('call-status-text').textContent = statusText || 'Calling...';
      document.getElementById('call-overlay').classList.remove('hidden');
      document.getElementById('call-minimized-pill').classList.add('hidden');
      this.minimized = false;
      this._syncControls();
    },

    setMinimized(val) {
      this.minimized = Boolean(val);
      if (!this.activeCall) return;
      const overlay = document.getElementById('call-overlay');
      if (this.minimized) {
        document.body.classList.remove('call-split-active', 'split-show-list');
        if (overlay) overlay.classList.remove('is-split');
      } else if (this.splitView) {
        document.body.classList.add('call-split-active');
        if (overlay) overlay.classList.add('is-split');
      }
      overlay.classList.toggle('hidden', this.minimized);
      document.getElementById('call-minimized-pill').classList.toggle('hidden', !this.minimized);
      this._syncControls();
    },

    _syncControls() {
      document.getElementById('call-mute-btn').classList.toggle('active', this.muted);
      document.getElementById('call-video-btn').classList.toggle('active', !this.videoOff);
      document.getElementById('call-screen-btn').classList.toggle('active', this.screenSharing);
      const flipBtn = document.getElementById('call-flip-btn');
      if (flipBtn) {
        flipBtn.classList.toggle('active-cam-back', this.facingMode === 'environment' && !this.videoOff);
        flipBtn.classList.toggle('dimmed', this.videoOff || this.screenSharing);
        flipBtn.title = this.facingMode === 'environment' ? 'Switch to Front Camera' : 'Switch to Back Camera';
      }
      const splitBtn = document.getElementById('call-split-btn');
      const splitTopBtn = document.getElementById('call-split-top-btn');
      if (splitBtn) {
        splitBtn.classList.toggle('active-split', this.splitView);
        splitBtn.title = this.splitView ? 'Expand Full Video Call' : 'Split Window: Call + Chat together';
      }
      if (splitTopBtn) {
        splitTopBtn.classList.toggle('active-split', this.splitView);
        splitTopBtn.title = this.splitView ? 'Expand Full Video Call' : 'Split View: Video Call + Chat together';
      }
    },

    // Reuse existing video tiles so streams NEVER freeze/flicker/restart!
    _renderGrid() {
      const grid = document.getElementById('call-grid');
      if (!grid || !this.activeCall) return;
      const me = this.hooks.getCurrentUser();
      const participants = this.activeCall.participants || [];
      const count = participants.length;

      grid.className = 'call-grid ' + (
        count <= 1 ? 'count-1' :
          count === 2 ? 'count-2' :
            count <= 4 ? 'count-4' : 'count-many'
      );

      const activeIds = new Set(participants.map((p) => p.userId));
      grid.querySelectorAll('.call-tile[data-peer-id]').forEach((el) => {
        if (!activeIds.has(el.getAttribute('data-peer-id'))) el.remove();
      });

      const isConnecting = !this.activeCall.connectedAt;

      for (const p of participants) {
        const isMe = me && p.userId === me.id;
        const peerEntry = !isMe ? this.peers.get(p.userId) : null;
        const stream = isMe
          ? (this.screenSharing ? this.screenStream : this.localStream)
          : (peerEntry ? peerEntry.stream : null);

        const videoTracks = stream ? stream.getVideoTracks().filter((t) => t.readyState === 'live') : [];
        const showVideo = videoTracks.length > 0 && !(isMe ? this.videoOff : p.videoOff);

        let tile = grid.querySelector(`.call-tile[data-peer-id="${p.userId}"]`);
        if (!tile) {
          tile = document.createElement('div');
          tile.setAttribute('data-peer-id', p.userId);
          tile.innerHTML = `
            <video autoplay playsinline></video>
            <div class="call-tile-fallback"></div>
            <div class="call-tile-label"></div>
          `;
          grid.appendChild(tile);
        }

        tile.className = `call-tile ${isMe && !this.screenSharing && this.facingMode === 'user' ? 'mirror' : ''} ${isConnecting ? 'connecting' : ''}`;

        const videoEl = tile.querySelector('video');
        const fallbackEl = tile.querySelector('.call-tile-fallback');
        const labelEl = tile.querySelector('.call-tile-label');

        // Always mute local self video to avoid echo; remote audio plays via dedicated audioEl
        videoEl.muted = true;
        if (showVideo) {
          videoEl.style.display = 'block';
          fallbackEl.style.display = 'none';
          if (videoEl.srcObject !== stream) {
            videoEl.srcObject = stream;
          }
          videoEl.play().catch(() => {});
        } else {
          videoEl.style.display = 'none';
          fallbackEl.style.display = 'flex';
          const user = p.user || { name: 'User', avatarColor: '#7c3aed' };
          const wantedKey = `${user.name}|${user.avatarColor}|${user.avatarUrl || ''}`;
          if (fallbackEl.dataset.key !== wantedKey) {
            fallbackEl.dataset.key = wantedKey;
            fallbackEl.innerHTML = `
              <div class="call-tile-avatar" style="background:${utils.escapeHtml(user.avatarColor || '#7c3aed')}">
                ${user.avatarUrl ? `<img src="${utils.escapeHtml(user.avatarUrl)}" alt=""/>` : utils.escapeHtml(utils.getInitials(user.name))}
              </div>
              <div style="font-weight:600;font-size:15px">${utils.escapeHtml(isMe ? 'You' : user.name)}</div>
            `;
          }
        }

        // Ensure remote audio keeps playing reliably
        if (!isMe && peerEntry && peerEntry.audioEl) {
          peerEntry.audioEl.play().catch(() => {});
        }

        const mutedIcon = (isMe ? this.muted : p.muted) ? '🔇 ' : '';
        const shareIcon = (isMe ? this.screenSharing : p.screenSharing) ? '🖥️ ' : '';
        labelEl.textContent = `${mutedIcon}${shareIcon}${isMe ? 'You' : (p.user ? p.user.name : 'Participant')}`;
      }

      if (count > 1) {
        const label = `${this.activeCall.isGroup ? 'Group call' : 'Call'} • ${count} participants`;
        document.getElementById('call-pill-text').textContent = label;
      }
    },

    _startDurationTimer() {
      if (this.durationTimer) return;
      const update = () => {
        if (!this.activeCall || !this.activeCall.connectedAt) return;
        const secs = Math.floor((Date.now() - this.activeCall.connectedAt) / 1000);
        const text = utils.formatDuration(secs);
        document.getElementById('call-status-text').textContent = text;
        document.getElementById('call-pill-text').textContent = `Ongoing call • ${text}`;
      };
      update();
      this.durationTimer = setInterval(update, 1000);
    },

    _showIncomingBanner(data) {
      utils.renderAvatarInto(document.getElementById('icb-avatar'), {
        name: data.conversationName || data.caller.name,
        avatarColor: data.avatarColor,
        avatarUrl: data.avatarUrl
      });
      document.getElementById('icb-name').textContent = data.conversationName || data.caller.name;
      const label = data.call.isGroup
        ? `Incoming group ${data.call.callType} call from ${data.caller.name}`
        : `Incoming ${data.call.callType} call...`;
      document.getElementById('icb-sub').textContent = label;
      document.getElementById('incoming-call-banner').classList.remove('hidden');
    },

    _hideIncomingBanner() {
      document.getElementById('incoming-call-banner').classList.add('hidden');
    },

    _showNotice(text) {
      const el = document.getElementById('call-notice');
      el.textContent = text;
      el.classList.remove('hidden');
    },

    _clearNotice() {
      document.getElementById('call-notice').classList.add('hidden');
    },

    _cleanup() {
      this.tone.stop();
      clearInterval(this.durationTimer);
      this.durationTimer = null;
      if (this.localStream) {
        this.localStream.getTracks().forEach((t) => t.stop());
        this.localStream = null;
      }
      if (this.screenStream) {
        this.screenStream.getTracks().forEach((t) => t.stop());
        this.screenStream = null;
      }
      for (const peerId of Array.from(this.peers.keys())) this._closePeer(peerId);
      const grid = document.getElementById('call-grid');
      if (grid) grid.innerHTML = '';
      this.activeCall = null;
      this.minimized = false;
      this.screenSharing = false;
      this.splitView = false;
      this.facingMode = 'user';
      this.currentVideoDeviceId = null;
      document.body.classList.remove('call-split-active', 'split-show-list');
      const overlay = document.getElementById('call-overlay');
      overlay.classList.remove('is-split');
      overlay.classList.add('hidden');
      document.getElementById('call-minimized-pill').classList.add('hidden');
      this._clearNotice();
    }
  };

  window.ChatX.CallManager = CallManager;
})();
