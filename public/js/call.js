(function () {
  const { utils } = window.ChatX;

  const RTC_CONFIG = {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' }
    ]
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

  const CallManager = {
    socket: null,
    tone: new TonePlayer(),
    activeCall: null,
    incomingData: null,
    localStream: null,
    screenStream: null,
    peers: new Map(),
    muted: false,
    videoOff: true,
    screenSharing: false,
    durationTimer: null,
    minimized: false,
    _uiBound: false,
    hooks: {
      getCurrentUser: () => null,
      getUsers: () => [],
      openModal: () => {},
      closeModal: () => {}
    },

    init(socket, hooks) {
      this.socket = socket;
      this.hooks = Object.assign(this.hooks, hooks);
      if (!this._uiBound) {
        this._bindUI();
        this._uiBound = true;
      }
      this._bindSocket();
    },

    _bindUI() {
      document.getElementById('icb-accept-btn').addEventListener('click', () => this.acceptIncoming());
      document.getElementById('icb-decline-btn').addEventListener('click', () => this.declineIncoming());
      document.getElementById('call-mute-btn').addEventListener('click', () => this.toggleMute());
      document.getElementById('call-video-btn').addEventListener('click', () => this.toggleVideo());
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
          this._showNotice('Tip: Open a second browser tab with another account to test live audio/video WebRTC calls! Or tap 🔊 on AI messages to hear their voice.');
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
        this._openOverlay(data.conversationName || data.caller.name, 'Connected');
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
        this._showNotice('Camera/Mic unavailable in this browser context — joining in listen/demo mode.');
        this.localStream = null;
        this.videoOff = true;
        return;
      }
      try {
        this.localStream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: wantVideo ? { width: { ideal: 640 }, height: { ideal: 480 } } : false
        });
      } catch {
        if (wantVideo) {
          try {
            this.localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
            this.videoOff = true;
            this._showNotice('Camera unavailable — joined with audio only.');
            return;
          } catch {
            // fall through
          }
        }
        this.localStream = null;
        this.muted = true;
        this.videoOff = true;
        this._showNotice('No mic/camera permission granted — joined in view-only mode.');
      }
    },

    _getOrCreatePeerConnection(peerUserId) {
      if (this.peers.has(peerUserId)) return this.peers.get(peerUserId).pc;

      const pc = new RTCPeerConnection(RTC_CONFIG);
      const remoteStream = new MediaStream();
      this.peers.set(peerUserId, { pc, stream: remoteStream });

      if (this.localStream) {
        for (const track of this.localStream.getTracks()) {
          pc.addTrack(track, this.localStream);
        }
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
        const entry = this.peers.get(peerUserId);
        if (!entry) return;
        event.streams[0]?.getTracks().forEach((t) => {
          if (!entry.stream.getTracks().some((et) => et.id === t.id)) {
            entry.stream.addTrack(t);
          }
        });
        if (!event.streams[0] && event.track) entry.stream.addTrack(event.track);
        this._renderGrid();
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') {
          this.tone.stop();
          this._startDurationTimer();
        }
      };

      return pc;
    },

    async _createOfferForPeer(peerUserId) {
      try {
        const pc = this._getOrCreatePeerConnection(peerUserId);
        const offer = await pc.createOffer({
          offerToReceiveAudio: true,
          offerToReceiveVideo: true
        });
        await pc.setLocalDescription(offer);
        this.socket.emit('call:signal', {
          callId: this.activeCall.id,
          targetUserId: peerUserId,
          signal: { type: 'offer', sdp: offer }
        });
      } catch (err) {
        console.warn('Offer error:', err);
      }
    },

    async _handleSignal(fromUserId, signal) {
      try {
        const pc = this._getOrCreatePeerConnection(fromUserId);
        if (signal.type === 'offer') {
          await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          this.socket.emit('call:signal', {
            callId: this.activeCall.id,
            targetUserId: fromUserId,
            signal: { type: 'answer', sdp: answer }
          });
        } else if (signal.type === 'answer') {
          await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
        } else if (signal.type === 'ice-candidate' && signal.candidate) {
          await pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
        }
      } catch (err) {
        console.warn('Signal handling error:', err);
      }
    },

    _closePeer(peerUserId) {
      const entry = this.peers.get(peerUserId);
      if (entry) {
        try { entry.pc.close(); } catch {}
        this.peers.delete(peerUserId);
      }
    },

    toggleMute() {
      this.muted = !this.muted;
      if (this.localStream) {
        this.localStream.getAudioTracks().forEach((t) => { t.enabled = !this.muted; });
      }
      this._syncControls();
      this._emitMediaState();
    },

    async toggleVideo() {
      const nextOff = !this.videoOff;
      if (!nextOff && (!this.localStream || this.localStream.getVideoTracks().length === 0)) {
        try {
          const camStream = await navigator.mediaDevices.getUserMedia({ video: true });
          const track = camStream.getVideoTracks()[0];
          if (!this.localStream) this.localStream = new MediaStream();
          this.localStream.addTrack(track);
          for (const { pc } of this.peers.values()) {
            const sender = pc.getSenders().find((s) => s.track && s.track.kind === 'video');
            if (sender) sender.replaceTrack(track);
            else pc.addTrack(track, this.localStream);
          }
          for (const peerId of this.peers.keys()) await this._createOfferForPeer(peerId);
          this.videoOff = false;
        } catch {
          utils.showToast('Camera could not be started', 'error');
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
        for (const { pc } of this.peers.values()) {
          const sender = pc.getSenders().find((s) => s.track && s.track.kind === 'video');
          if (sender) sender.replaceTrack(screenTrack);
          else pc.addTrack(screenTrack, this.screenStream);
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
      for (const { pc } of this.peers.values()) {
        const sender = pc.getSenders().find((s) => s.track && s.track.kind === 'video');
        if (sender && camTrack) sender.replaceTrack(camTrack);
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
        ? `<div class="list-empty">No other users available to invite right now. Open another tab and sign up a friend to test group calls!</div>`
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
      document.getElementById('call-overlay').classList.toggle('hidden', this.minimized);
      document.getElementById('call-minimized-pill').classList.toggle('hidden', !this.minimized);
    },

    _syncControls() {
      document.getElementById('call-mute-btn').classList.toggle('active', this.muted);
      document.getElementById('call-video-btn').classList.toggle('active', !this.videoOff);
      document.getElementById('call-screen-btn').classList.toggle('active', this.screenSharing);
    },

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

      grid.innerHTML = '';
      const isConnecting = !this.activeCall.connectedAt;
      for (const p of participants) {
        const isMe = me && p.userId === me.id;
        const tile = document.createElement('div');
        tile.className = `call-tile ${isMe && !this.screenSharing ? 'mirror' : ''} ${isConnecting ? 'connecting' : ''}`;

        const stream = isMe
          ? (this.screenSharing ? this.screenStream : this.localStream)
          : (this.peers.get(p.userId)?.stream || null);

        const hasVideo = stream && stream.getVideoTracks().some((t) => t.readyState === 'live' && t.enabled !== false) && !(isMe ? this.videoOff : p.videoOff);

        if (hasVideo) {
          const video = document.createElement('video');
          video.autoplay = true;
          video.playsInline = true;
          video.muted = isMe;
          video.srcObject = stream;
          tile.appendChild(video);
        } else {
          if (!isMe && stream) {
            const audio = document.createElement('audio');
            audio.autoplay = true;
            audio.srcObject = stream;
            tile.appendChild(audio);
          }
          const user = p.user || { name: 'User', avatarColor: '#00a884' };
          const fallback = document.createElement('div');
          fallback.className = 'call-tile-fallback';
          fallback.innerHTML = `
            <div class="call-tile-avatar" style="background:${utils.escapeHtml(user.avatarColor || '#00a884')}">
              ${user.avatarUrl ? `<img src="${utils.escapeHtml(user.avatarUrl)}" alt=""/>` : utils.escapeHtml(utils.getInitials(user.name))}
            </div>
            <div style="font-weight:600;font-size:15px">${utils.escapeHtml(isMe ? 'You' : user.name)}</div>
          `;
          tile.appendChild(fallback);
        }

        const label = document.createElement('div');
        label.className = 'call-tile-label';
        const mutedIcon = (isMe ? this.muted : p.muted) ? '🔇 ' : '';
        const shareIcon = (isMe ? this.screenSharing : p.screenSharing) ? '🖥️ ' : '';
        label.textContent = `${mutedIcon}${shareIcon}${isMe ? 'You' : (p.user ? p.user.name : 'Participant')}`;
        tile.appendChild(label);
        grid.appendChild(tile);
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
      this.activeCall = null;
      this.minimized = false;
      this.screenSharing = false;
      document.getElementById('call-overlay').classList.add('hidden');
      document.getElementById('call-minimized-pill').classList.add('hidden');
      this._clearNotice();
    }
  };

  window.ChatX.CallManager = CallManager;
})();
