# ChatX

A WhatsApp-inspired real-time messaging & calling web app built with **Node.js**, **Express**, **Socket.io**, and **WebRTC**.

## Features

- **Signup / Login Authentication** — Name, Email & Password with `crypto.scrypt` password hashing, signed session tokens, and profile/avatar editing.
- **Real-Time 1-on-1 & Group Chat** — Instant messages via Socket.io, online/last-seen presence, live typing indicators, reply/quote, emoji reactions, delete for me / everyone, and double-tick receipts (`Sent`, `Delivered`, `Read`).
- **Group Management** — Create groups, view participants, admin badges, add/remove members, leave group, and system activity messages.
- **Status / Stories** — Post text statuses (gradient backgrounds) or photo/video statuses with 24-hour expiry, segmented progress bar viewer, pause/resume, viewed-by list, and direct DM replies.
- **Media, Files & Voice Notes** — Share photos, videos, PDFs/documents with preview & download, plus real browser `MediaRecorder` voice notes with a custom audio player (`1x` / `1.5x` / `2x`).
- **1-on-1 & Group Voice/Video Calls** — WebRTC mesh calling over Socket.io signaling with mute, camera toggle, screen sharing, invite-to-group-call, ringtone, minimize pill, and call history logs.
- **Search, Emoji Picker & Themes** — Chat list search/filter (`All`, `Unread`, `Groups`), in-chat highlighted message search, categorized emoji picker, Dark / Light mode toggle, and responsive desktop + mobile layout.
- **ChatX Assistant** — Built-in instant demo contact so you can test messages, double ticks, typing indicators, voice notes, and attachments even before opening a second tab.

## Quick Start

1. Make sure **Node.js 18+** is installed.
2. Install dependencies:
   ```bash
   npm install
   ```
3. Start the server:
   ```bash
   npm start
   ```
4. Open [http://localhost:3000](http://localhost:3000) in your browser.
5. **Test live multi-user chat & calls:** Open a second browser tab or incognito window, sign up a second account, and start a 1-on-1 chat, group chat, status update, or group voice/video call!
