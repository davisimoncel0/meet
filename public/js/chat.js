/**
 * Chat Manager
 * Handles sending and receiving chat messages
 */
class ChatManager {
  constructor(socket, roomId, userId, userName) {
    this.socket = socket;
    this.roomId = roomId;
    this.userId = userId;
    this.userName = userName;
    this.unreadCount = 0;
    this.isOpen = false;

    this.messagesEl = document.getElementById('chat-messages');
    this.inputEl = document.getElementById('chat-input');
    this.sendBtn = document.getElementById('btn-send-chat');
    this.badgeEl = document.getElementById('chat-badge');

    this.onUnreadChange = null; // callback(count)

    this._setupListeners();
  }

  _setupListeners() {
    // Send message
    this.sendBtn.addEventListener('click', () => this._sendMessage());
    this.inputEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        this._sendMessage();
      }
    });

    // Receive message
    this.socket.on('chat-message', (data) => {
      this._renderMessage(data);
      if (!this.isOpen && data.userId !== this.userId) {
        this.unreadCount++;
        this._updateBadge();
      }
    });
  }

  _sendMessage() {
    const text = this.inputEl.value.trim();
    if (!text) return;

    this.socket.emit('chat-message', {
      roomId: this.roomId,
      message: text
    });

    this.inputEl.value = '';
    this.inputEl.focus();
  }

  _renderMessage({ userId, userName, message, timestamp }) {
    const isSelf = userId === this.userId;
    const time = new Date(timestamp);
    const timeStr = time.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

    const msgEl = document.createElement('div');
    msgEl.className = `chat-msg ${isSelf ? 'self' : ''}`;
    msgEl.innerHTML = `
      <div class="chat-msg-sender">${isSelf ? 'Você' : this._escapeHtml(userName)}</div>
      <div class="chat-msg-text">${this._escapeHtml(message)}</div>
      <div class="chat-msg-time">${timeStr}</div>
    `;

    this.messagesEl.appendChild(msgEl);
    this.messagesEl.scrollTop = this.messagesEl.scrollHeight;
  }

  _updateBadge() {
    if (this.unreadCount > 0) {
      this.badgeEl.textContent = this.unreadCount > 99 ? '99+' : this.unreadCount;
      this.badgeEl.style.display = 'flex';
    } else {
      this.badgeEl.style.display = 'none';
    }
    if (this.onUnreadChange) {
      this.onUnreadChange(this.unreadCount);
    }
  }

  setOpen(isOpen) {
    this.isOpen = isOpen;
    if (isOpen) {
      this.unreadCount = 0;
      this._updateBadge();
      this.inputEl.focus();
    }
  }

  _escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }
}

window.ChatManager = ChatManager;
