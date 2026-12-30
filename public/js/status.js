(function () {
  const { API, utils } = window.ChatX;

  const STATUS_GRADIENTS = [
    'linear-gradient(135deg, #00a884 0%, #025144 100%)',
    'linear-gradient(135deg, #2563eb 0%, #7c3aed 100%)',
    'linear-gradient(135deg, #ec4899 0%, #f43f5e 100%)',
    'linear-gradient(135deg, #f59e0b 0%, #ea580c 100%)',
    'linear-gradient(135deg, #0f172a 0%, #334155 100%)',
    'linear-gradient(135deg, #06b6d4 0%, #0d9488 100%)'
  ];

  const StatusManager = {
    data: { own: null, others: [] },
    viewerGroup: null,
    viewerIndex: 0,
    progressRaf: null,
    elapsedMs: 0,
    lastTick: 0,
    durationMs: 5500,
    paused: false,
    hooks: {
      getCurrentUser: () => null,
      openModal: () => {},
      closeModal: () => {},
      replyToStatus: () => {}
    },

    init(hooks) {
      this.hooks = Object.assign(this.hooks, hooks);
      document.getElementById('add-text-status-btn').addEventListener('click', () => this.openTextStatusModal());
      document.getElementById('add-media-status-btn').addEventListener('click', () => this.openMediaStatusModal());
      document.getElementById('sv-close-btn').addEventListener('click', () => this.closeViewer());
      document.getElementById('sv-prev-btn').addEventListener('click', () => this.prevSlide());
      document.getElementById('sv-next-btn').addEventListener('click', () => this.nextSlide());
      document.getElementById('sv-pause-btn').addEventListener('click', () => this.togglePause());
      document.getElementById('sv-delete-btn').addEventListener('click', () => this.deleteCurrent());

      document.getElementById('status-viewer').addEventListener('click', (e) => {
        if (e.target.id === 'status-viewer' || e.target.classList.contains('status-viewer-bg')) {
          this.closeViewer();
        }
      });
    },

    async load() {
      try {
        const res = await API.request('/api/statuses');
        this.setData(res);
      } catch (err) {
        console.warn('Status load failed:', err.message);
      }
    },

    setData(payload) {
      this.data = {
        own: payload.own || null,
        others: Array.isArray(payload.others) ? payload.others : []
      };
      this.renderList();
      const dot = document.getElementById('rail-status-dot');
      if (dot) {
        const hasUnviewed = this.data.others.some((g) => g.hasUnviewed);
        dot.classList.toggle('hidden', !hasUnviewed);
      }
    },

    renderList() {
      const container = document.getElementById('status-list');
      if (!container) return;
      const me = this.hooks.getCurrentUser();
      const own = this.data.own;
      const others = this.data.others;
      const recent = others.filter((g) => g.hasUnviewed);
      const viewed = others.filter((g) => !g.hasUnviewed);

      let html = '';
      if (me) {
        const hasOwn = own && own.items.length > 0;
        const avatarBlock = hasOwn
          ? `<div class="status-ring">${utils.avatarHtml(me)}</div>`
          : `<div class="avatar-wrap">${utils.avatarHtml(me)}<span class="my-status-plus">+</span></div>`;
        const subText = hasOwn
          ? `${own.items.length} update${own.items.length > 1 ? 's' : ''} • ${utils.formatChatListTime(own.latestAt)}`
          : 'Tap to add status update';
        html += `
          <div class="status-item" id="my-status-row">
            ${avatarBlock}
            <div class="conv-meta">
              <div class="conv-name">My Status</div>
              <div class="conv-preview">${utils.escapeHtml(subText)}</div>
            </div>
          </div>
        `;
      }

      if (recent.length > 0) {
        html += `<div class="list-section-label">Recent updates</div>`;
        for (const g of recent) html += this._renderGroupRow(g, false);
      }
      if (viewed.length > 0) {
        html += `<div class="list-section-label">Viewed updates</div>`;
        for (const g of viewed) html += this._renderGroupRow(g, true);
      }
      if (recent.length === 0 && viewed.length === 0) {
        html += `<div class="list-empty">No status updates from others yet.<br/>Post a text or photo status — it stays visible for 24 hours!</div>`;
      }

      container.innerHTML = html;

      const myRow = document.getElementById('my-status-row');
      if (myRow) {
        myRow.addEventListener('click', () => {
          if (own && own.items.length > 0) this.openViewer(own);
          else this.openTextStatusModal();
        });
      }

      container.querySelectorAll('[data-status-user]').forEach((el) => {
        el.addEventListener('click', () => {
          const uid = el.getAttribute('data-status-user');
          const group = this.data.others.find((g) => g.user.id === uid);
          if (group) this.openViewer(group);
        });
      });
    },

    _renderGroupRow(g, viewed) {
      return `
        <div class="status-item" data-status-user="${utils.escapeHtml(g.user.id)}">
          <div class="status-ring ${viewed ? 'viewed' : ''}">
            ${utils.avatarHtml(g.user)}
          </div>
          <div class="conv-meta">
            <div class="conv-name">${utils.escapeHtml(g.user.name)}</div>
            <div class="conv-preview">${utils.formatChatListTime(g.latestAt)} • ${g.items.length} update${g.items.length > 1 ? 's' : ''}</div>
          </div>
        </div>
      `;
    },

    openTextStatusModal() {
      let chosenBg = STATUS_GRADIENTS[0];
      const body = `
        <div class="status-text-preview" id="status-preview-box" style="background:${chosenBg}">
          <textarea id="status-text-input" placeholder="Type a status..." maxlength="500"></textarea>
        </div>
        <div class="color-swatches" id="status-bg-swatches">
          ${STATUS_GRADIENTS.map((g, i) => `<button type="button" class="swatch ${i === 0 ? 'selected' : ''}" data-bg="${utils.escapeHtml(g)}" style="background:${g}"></button>`).join('')}
        </div>
        <div style="display:flex;gap:8px;justify-content:flex-end">
          <button type="button" class="btn-secondary" id="switch-to-media-status">Use Photo/Video</button>
          <button type="button" class="btn-primary" id="post-text-status-btn">Post Status</button>
        </div>
      `;
      this.hooks.openModal('New Text Status', body);

      const preview = document.getElementById('status-preview-box');
      document.querySelectorAll('#status-bg-swatches .swatch').forEach((btn) => {
        btn.addEventListener('click', () => {
          document.querySelectorAll('#status-bg-swatches .swatch').forEach((s) => s.classList.remove('selected'));
          btn.classList.add('selected');
          chosenBg = btn.getAttribute('data-bg');
          preview.style.background = chosenBg;
        });
      });

      document.getElementById('switch-to-media-status').addEventListener('click', () => this.openMediaStatusModal());

      document.getElementById('post-text-status-btn').addEventListener('click', async () => {
        const text = document.getElementById('status-text-input').value.trim();
        if (!text) return utils.showToast('Please write something first', 'error');
        try {
          await API.request('/api/statuses', {
            method: 'POST',
            body: { type: 'text', text, bgColor: chosenBg }
          });
          this.hooks.closeModal();
          utils.showToast('Status posted!', 'success');
          this.load();
        } catch (err) {
          utils.showToast(err.message, 'error');
        }
      });
    },

    openMediaStatusModal() {
      let selectedFile = null;
      const body = `
        <label class="field">
          <span>Choose Photo or Video</span>
          <input type="file" id="status-media-file" accept="image/*,video/*" />
        </label>
        <div id="status-media-preview" class="media-preview-box hidden"></div>
        <label class="field">
          <span>Caption (optional)</span>
          <input type="text" id="status-media-caption" placeholder="Add a caption..." maxlength="240" />
        </label>
        <button type="button" class="btn-primary btn-block" id="post-media-status-btn">Upload & Post Status</button>
      `;
      this.hooks.openModal('New Photo / Video Status', body);

      const fileInput = document.getElementById('status-media-file');
      const preview = document.getElementById('status-media-preview');
      fileInput.addEventListener('change', () => {
        selectedFile = fileInput.files[0] || null;
        if (!selectedFile) {
          preview.classList.add('hidden');
          return;
        }
        const url = URL.createObjectURL(selectedFile);
        preview.classList.remove('hidden');
        preview.innerHTML = selectedFile.type.startsWith('video/')
          ? `<video src="${url}" controls></video>`
          : `<img src="${url}" alt="Status preview" />`;
      });

      document.getElementById('post-media-status-btn').addEventListener('click', async () => {
        if (!selectedFile) return utils.showToast('Please select an image or video', 'error');
        const btn = document.getElementById('post-media-status-btn');
        btn.disabled = true;
        btn.textContent = 'Uploading...';
        try {
          const uploaded = await API.uploadFile(selectedFile);
          const type = selectedFile.type.startsWith('video/') ? 'video' : 'image';
          const caption = document.getElementById('status-media-caption').value.trim();
          await API.request('/api/statuses', {
            method: 'POST',
            body: { type, mediaUrl: uploaded.url, mimeType: uploaded.mimeType, caption }
          });
          this.hooks.closeModal();
          utils.showToast('Status posted!', 'success');
          this.load();
        } catch (err) {
          utils.showToast(err.message, 'error');
          btn.disabled = false;
          btn.textContent = 'Upload & Post Status';
        }
      });
    },

    openViewer(group, startIndex = 0) {
      if (!group || !group.items || group.items.length === 0) return;
      this.viewerGroup = group;
      this.viewerIndex = Math.max(0, Math.min(startIndex, group.items.length - 1));
      this.paused = false;
      document.getElementById('status-viewer').classList.remove('hidden');
      this.renderSlide();
    },

    closeViewer() {
      cancelAnimationFrame(this.progressRaf);
      this.viewerGroup = null;
      document.getElementById('status-viewer').classList.add('hidden');
    },

    renderSlide() {
      if (!this.viewerGroup) return;
      cancelAnimationFrame(this.progressRaf);
      const group = this.viewerGroup;
      const item = group.items[this.viewerIndex];
      if (!item) return this.closeViewer();

      const bars = document.getElementById('status-progress-bars');
      bars.innerHTML = group.items
        .map((_, idx) => `<div class="sp-track"><div class="sp-fill" id="sp-fill-${idx}" style="width:${idx < this.viewerIndex ? '100%' : '0%'}"></div></div>`)
        .join('');

      utils.renderAvatarInto(document.getElementById('sv-avatar'), group.user);
      document.getElementById('sv-name').textContent = group.isOwn ? 'My Status' : group.user.name;
      document.getElementById('sv-time').textContent = `${utils.formatDateLabel(item.createdAt)}, ${utils.formatTime(item.createdAt)}`;
      document.getElementById('sv-delete-btn').classList.toggle('hidden', !group.isOwn);

      const stage = document.getElementById('sv-stage');
      if (item.type === 'text') {
        stage.style.background = item.bgColor || STATUS_GRADIENTS[0];
        stage.innerHTML = `<div class="sv-text-content">${utils.escapeHtml(item.text)}</div>`;
      } else if (item.type === 'video') {
        stage.style.background = '#000';
        stage.innerHTML = `<video src="${utils.escapeHtml(item.mediaUrl)}" autoplay playsinline controls></video>${item.caption ? `<div class="sv-caption">${utils.escapeHtml(item.caption)}</div>` : ''}`;
      } else {
        stage.style.background = '#000';
        stage.innerHTML = `<img src="${utils.escapeHtml(item.mediaUrl)}" alt="Status" />${item.caption ? `<div class="sv-caption">${utils.escapeHtml(item.caption)}</div>` : ''}`;
      }

      const footer = document.getElementById('sv-footer');
      if (group.isOwn) {
        footer.innerHTML = `<button class="sv-viewers-btn" id="sv-viewers-btn">👁 Viewed by ${item.viewerCount || 0}</button>`;
        document.getElementById('sv-viewers-btn').addEventListener('click', () => this.showViewers(item));
      } else {
        footer.innerHTML = `
          <form class="sv-reply-form" id="sv-reply-form">
            <input type="text" id="sv-reply-input" placeholder="Reply to ${utils.escapeHtml(group.user.name)}..." />
            <button type="submit" class="btn-primary">Send</button>
          </form>
        `;
        document.getElementById('sv-reply-input').addEventListener('focus', () => { this.paused = true; });
        document.getElementById('sv-reply-form').addEventListener('submit', (e) => {
          e.preventDefault();
          const val = document.getElementById('sv-reply-input').value.trim();
          if (!val) return;
          this.hooks.replyToStatus(group.user, item, val);
          this.closeViewer();
        });
      }

      if (!group.isOwn && !item.viewedByMe) {
        item.viewedByMe = true;
        API.request(`/api/statuses/${item.id}/view`, { method: 'POST' }).catch(() => {});
        this.load();
      }

      this.elapsedMs = 0;
      this.durationMs = item.type === 'video' ? 12000 : 5500;
      this.lastTick = performance.now();
      this._tick();
    },

    _tick() {
      if (!this.viewerGroup) return;
      const now = performance.now();
      if (!this.paused) this.elapsedMs += now - this.lastTick;
      this.lastTick = now;
      const pct = Math.min(100, (this.elapsedMs / this.durationMs) * 100);
      const fill = document.getElementById(`sp-fill-${this.viewerIndex}`);
      if (fill) fill.style.width = `${pct}%`;
      if (pct >= 100) {
        this.nextSlide();
        return;
      }
      this.progressRaf = requestAnimationFrame(() => this._tick());
    },

    togglePause() {
      this.paused = !this.paused;
      utils.showToast(this.paused ? 'Status paused' : 'Status resumed');
    },

    prevSlide() {
      if (!this.viewerGroup) return;
      if (this.viewerIndex > 0) {
        this.viewerIndex--;
        this.renderSlide();
      }
    },

    nextSlide() {
      if (!this.viewerGroup) return;
      if (this.viewerIndex < this.viewerGroup.items.length - 1) {
        this.viewerIndex++;
        this.renderSlide();
      } else {
        this.closeViewer();
      }
    },

    showViewers(item) {
      this.paused = true;
      const list = item.viewers || [];
      const body = list.length === 0
        ? `<div class="list-empty">No views yet.</div>`
        : list.map((v) => `
            <div class="member-row">
              ${utils.avatarHtml(v.user, 'avatar-sm')}
              <div class="member-meta">
                <div class="member-name">${utils.escapeHtml(v.user.name)}</div>
                <div class="member-sub">${utils.formatDateLabel(v.viewedAt)}, ${utils.formatTime(v.viewedAt)}</div>
              </div>
            </div>
          `).join('');
      this.hooks.openModal(`Viewed by (${list.length})`, body);
    },

    async deleteCurrent() {
      if (!this.viewerGroup) return;
      const item = this.viewerGroup.items[this.viewerIndex];
      if (!item) return;
      try {
        await API.request(`/api/statuses/${item.id}`, { method: 'DELETE' });
        utils.showToast('Status deleted');
        this.closeViewer();
        this.load();
      } catch (err) {
        utils.showToast(err.message, 'error');
      }
    }
  };

  window.ChatX.StatusManager = StatusManager;
})();
