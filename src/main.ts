import './styles.css';
import { EMPIRE_LIST, EmpireKey, PieceColor, PieceType } from './data/empires';
import { CHESS_SKIN_CATALOG, ChessSkinId, getSkinInfo, ONLINE_REWARDS } from './data/skins';
import { ChessEngine, ChessMove, MoveResult, SquareCoord } from './engine/chessEngine';
import { SoundEngine } from './audio/soundEngine';
import { CameraPreset, ChessSceneController } from './scene/sceneController';
import { PieceUserData } from './scene/chibiBuilder';
import { MatchStartPayload, OnlineChessClient, PublicRoomItem } from './net/onlineClient';

type MatchKind = 'online' | 'ai';
type AppScreen = 'lobby' | 'playing';

interface OnlineProfile {
  nickname: string;
  elo: number;
  coins: number;
  onlineWins: number;
  activeSkin: ChessSkinId;
  unlockedSkins: ChessSkinId[];
}

const SAVE_KEY = 'chibi_chess_online_v1';
const RAPID_SECONDS = 10 * 60;

const QUICK_EMOTES = [
  '👋 Chào kỳ thủ!',
  '👏 Nước đi cao tay!',
  '🤔 Căng thẳng quá...',
  '🔥 Giao tranh kịch tính!',
  '😅 Suýt nữa thì toang!',
  '🤝 Ván cờ hay lắm!',
];

const CAMERA_CYCLE: { preset: CameraPreset; label: string }[] = [
  { preset: 'white', label: '🎥 Góc Trắng' },
  { preset: 'black', label: '🎥 Góc Đen' },
  { preset: 'top', label: '🦅 Toàn Cảnh' },
];

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

class ChibiChessOnlineApp {
  private engine = new ChessEngine();
  private sound = new SoundEngine();
  private sceneCtrl: ChessSceneController;
  private net: OnlineChessClient;

  private profile: OnlineProfile = this.loadProfile();
  private screen: AppScreen = 'lobby';
  private matchKind: MatchKind = 'online';
  private aiDepth = 2;
  private aiBlunder = 0.08;
  private myColor: PieceColor = 'w';
  private whiteName = 'Quân Trắng';
  private blackName = 'Quân Đen';
  private whiteSkin: ChessSkinId = 'classic';
  private blackSkin: ChessSkinId = 'classic';
  private activeRoomCode = '';
  private activeRoomName = '';
  private publicRooms: PublicRoomItem[] = [];

  private whiteClock = RAPID_SECONDS;
  private blackClock = RAPID_SECONDS;
  private clockTimer: number | null = null;

  private camCycleIdx = 0;
  private selectedSq: SquareCoord | null = null;
  private selectedMoves: ChessMove[] = [];
  private isBusy = false;
  private isGameOver = false;
  private pendingPromoMove: ChessMove | null = null;
  private rematchVoted = false;

  // DOM elements
  private lobbyScreen!: HTMLElement;
  private gameHud!: HTMLElement;
  private createRoomModal!: HTMLElement;
  private botRoomModal!: HTMLElement;
  private queueModal!: HTMLElement;
  private roomHostModal!: HTMLElement;
  private pauseModal!: HTMLElement;
  private promoModal!: HTMLElement;
  private resultModal!: HTMLElement;
  private skinModal!: HTMLElement;
  private tooltip!: HTMLElement;
  private toastEl!: HTMLElement;
  private emotePopover!: HTMLElement;

  private liveDot!: HTMLElement;
  private liveCountText!: HTMLElement;
  private eloTagText!: HTMLElement;
  private nickInput!: HTMLInputElement;
  private roomNameInput!: HTMLInputElement;
  private joinCodeInput!: HTMLInputElement;
  private publicRoomListEl!: HTMLElement;
  private skinBarName!: HTMLElement;
  private skinBarCoins!: HTMLElement;
  private hostRoomCodeDisplay!: HTMLElement;
  private hostRoomTitleDisplay!: HTMLElement;

  private hudRoomTag!: HTMLElement;
  private chipWhite!: HTMLElement;
  private chipBlack!: HTMLElement;
  private chipWhiteLabel!: HTMLElement;
  private chipBlackLabel!: HTMLElement;
  private clockWhiteEl!: HTMLElement;
  private clockBlackEl!: HTMLElement;
  private statusPill!: HTMLElement;
  private moveLog!: HTMLElement;
  private logCount!: HTMLElement;
  private historyDrawer!: HTMLElement;
  private btnLobbySound!: HTMLButtonElement;
  private btnHudSound!: HTMLButtonElement;
  private btnEmote!: HTMLButtonElement;
  private btnCamCycle!: HTMLButtonElement;
  private btnCamLock!: HTMLButtonElement;
  private btnRematch!: HTMLButtonElement;

  private toastTimer: number | null = null;

  constructor() {
    this.mountUI();

    const container = document.getElementById('canvas-container')!;
    this.sceneCtrl = new ChessSceneController(container, this.sound, {
      onClickSquare: (r, c) => void this.handleSquareClick(r, c),
      onHoverPiece: (data, x, y) => this.updateTooltip(data, x, y),
    });

    this.net = new OnlineChessClient({
      onConnectionChange: (ok) => this.updateConnectionBadge(ok),
      onLobbyStats: (stats) => {
        this.liveDot.classList.remove('offline');
        const waitingRooms = stats.rooms.filter((r) => r.status === 'waiting').length;
        this.liveCountText.textContent = `${stats.onlinePlayers} online • ${waitingRooms} phòng chờ • ${stats.activeRooms} bàn`;
        this.publicRooms = stats.rooms;
        this.renderPublicRoomList();
      },
      onQueueWaiting: () => {
        this.queueModal.classList.add('open');
      },
      onRoomCreated: (code, roomName) => {
        this.activeRoomCode = code;
        this.activeRoomName = roomName;
        this.createRoomModal.classList.remove('open');
        this.hostRoomTitleDisplay.textContent = `🏠 ${roomName}`;
        this.hostRoomCodeDisplay.textContent = code;
        this.roomHostModal.classList.add('open');
      },
      onMatchStart: (payload) => this.startOnlineMatch(payload),
      onOpponentMove: (move, promo) => void this.applyOpponentOnlineMove(move, promo),
      onOpponentEmote: (text) => this.showToast(`💬 Đối thủ: ${text}`),
      onOpponentResigned: (winnerColor) => {
        if (this.screen === 'playing' && !this.isGameOver) {
          const didWin = winnerColor === this.myColor;
          this.finishMatch(
            didWin ? 'win' : 'loss',
            didWin ? 'Đối thủ đã xin đầu hàng!' : 'Bạn đã đầu hàng ván đấu.'
          );
        }
      },
      onOpponentLeft: () => {
        if (this.screen === 'playing' && !this.isGameOver) {
          this.finishMatch('win', 'Đối thủ đã rời phòng — Bạn thắng!');
        } else if (this.screen === 'playing') {
          this.showToast('⚠️ Đối thủ đã rời phòng.');
        }
      },
      onRematchOffered: () => {
        this.showToast('⚔️ Đối thủ muốn Tái Đấu! Bấm "Tái Đấu" để bắt đầu.');
      },
      onErrorMsg: (message) => {
        this.queueModal.classList.remove('open');
        this.showToast(`⚠️ ${message}`);
      },
    });

    this.syncSoundButtons();
    this.enterLobby();
    this.checkAutoJoinRoomFromUrl();
  }

  private loadProfile(): OnlineProfile {
    const fallback: OnlineProfile = {
      nickname: `Kỳ Thủ ${Math.floor(100 + Math.random() * 899)}`,
      elo: 1000,
      coins: 0,
      onlineWins: 0,
      activeSkin: 'classic',
      unlockedSkins: ['classic'],
    };
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw) as Partial<OnlineProfile>;
      const unlocked: ChessSkinId[] = Array.isArray(parsed.unlockedSkins)
        ? (parsed.unlockedSkins as ChessSkinId[])
        : ['classic'];
      if (!unlocked.includes('classic')) unlocked.unshift('classic');
      const active: ChessSkinId =
        parsed.activeSkin && unlocked.includes(parsed.activeSkin) ? parsed.activeSkin : 'classic';
      return {
        nickname: String(parsed.nickname || fallback.nickname).slice(0, 20),
        elo: typeof parsed.elo === 'number' ? parsed.elo : 1000,
        coins: typeof parsed.coins === 'number' ? parsed.coins : 0,
        onlineWins: typeof parsed.onlineWins === 'number' ? parsed.onlineWins : 0,
        activeSkin: active,
        unlockedSkins: unlocked,
      };
    } catch {
      return fallback;
    }
  }

  private saveProfile(): void {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(this.profile));
    } catch {
      // Ignore storage errors
    }
  }

  private autoUnlockByWins(): string[] {
    const newlyUnlocked: string[] = [];
    for (const s of CHESS_SKIN_CATALOG) {
      if (!this.profile.unlockedSkins.includes(s.id) && s.winMilestone > 0 && this.profile.onlineWins >= s.winMilestone) {
        this.profile.unlockedSkins.push(s.id);
        newlyUnlocked.push(`${s.icon} ${s.name}`);
      }
    }
    return newlyUnlocked;
  }

  private getCleanNickname(): string {
    const val = this.nickInput.value.trim().slice(0, 20);
    if (val) {
      this.profile.nickname = val;
      this.saveProfile();
      return val;
    }
    return this.profile.nickname;
  }

  private checkAutoJoinRoomFromUrl(): void {
    const params = new URLSearchParams(window.location.search);
    const room = (params.get('room') || '').trim().toUpperCase();
    if (room && room.length >= 3) {
      this.joinCodeInput.value = room;
      const cleanUrl = `${window.location.origin}${window.location.pathname}`;
      window.history.replaceState({}, document.title, cleanUrl);
      setTimeout(() => {
        this.net.joinRoom(room, this.getCleanNickname(), this.profile.activeSkin, this.profile.elo);
      }, 350);
    }
  }

  private updateConnectionBadge(connected: boolean): void {
    if (connected) {
      this.liveDot.classList.remove('offline');
      this.net.requestRooms();
    } else {
      this.liveDot.classList.add('offline');
      this.liveCountText.textContent = 'Đang kết nối Cloud Server...';
    }
  }

  private showToast(msg: string): void {
    this.toastEl.textContent = msg;
    this.toastEl.classList.add('show');
    if (this.toastTimer !== null) clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.remove('show');
    }, 3200);
  }

  // ==================== MOUNT UI ====================
  private mountUI(): void {
    const app = document.getElementById('app')!;
    app.innerHTML = `
      <div id="canvas-container"></div>

      <!-- ONLINE LOBBY SCREEN -->
      <div id="lobby-screen" class="lobby-backdrop">
        <div class="lobby-card">
          <div class="lobby-top-row">
            <div class="lobby-badge">🌐 CLOUD SERVER ONLINE (ĐA THIẾT BỊ • ĐA IP)</div>
            <button id="btn-lobby-sound" class="icon-circle-btn" title="Âm thanh">🔊</button>
          </div>

          <h1 class="lobby-title">ĐẠI CHIẾN CỜ VUA 3D</h1>
          <p class="lobby-subtitle">Tạo phòng đặt tên trực tuyến — người chơi ở điện thoại / máy tính khác (4G hoặc Wi-Fi khác) thấy phòng là vào đấu ngay!</p>

          <div class="online-live-bar">
            <div><span id="live-dot" class="online-dot"></span><span id="live-count-text">Đang kết nối máy chủ...</span></div>
            <div id="elo-tag-text" class="online-elo-tag">🏆 1000 Elo</div>
          </div>

          <div class="nick-row">
            <input id="nick-input" class="nick-input" type="text" maxlength="20" placeholder="Đặt tên kỳ thủ của bạn..." />
          </div>

          <!-- EQUIPPED SKIN BAR (LOBBY ONLY — ZERO SKIN UI IN MATCH!) -->
          <div class="skin-bar">
            <div class="skin-bar-info">
              <div class="skin-bar-label">Skin Quân Cờ Của Bạn</div>
              <div id="skin-bar-name" class="skin-bar-name">♟️ Quân Cờ Cổ Điển (Mặc Định)</div>
            </div>
            <div id="skin-bar-coins" class="skin-bar-coins">🪙 0 Xu</div>
            <button id="btn-open-skins" class="hud-btn secondary skin-open-btn">🎭 Kho Skin</button>
          </div>

          <!-- LIVE PUBLIC ROOM BROWSER -->
          <div class="room-browser-box">
            <div class="room-browser-header">
              <span>📋 SẢNH PHÒNG ONLINE ĐANG MỞ</span>
              <button id="btn-refresh-rooms" class="room-refresh-btn">🔄 Làm mới</button>
            </div>
            <div id="public-room-list" class="room-list-scroll">
              <div class="room-empty-hint">Đang tải danh sách phòng từ Cloud Server...</div>
            </div>
          </div>

          <div class="online-actions-grid">
            <div style="display:flex;gap:8px;">
              <button id="btn-open-create-room" class="cta-play-btn" style="flex:1.15;padding:12px 10px;font-size:13.5px;">➕ TẠO PHÒNG ONLINE</button>
              <button id="btn-quick-match" class="hud-btn studio" style="flex:1;padding:12px 10px;font-size:13.5px;">⚡ GHÉP RANK NHANH</button>
            </div>
            <div class="room-join-row">
              <input id="join-code-input" class="room-code-input" type="text" maxlength="6" placeholder="MÃ PHÒNG" />
              <button id="btn-join-room" class="hud-btn" style="font-size: 13px;">🔑 VÀO BẰNG MÃ</button>
              <button id="btn-open-bot-modal" class="hud-btn secondary" style="font-size: 13px;">🤖 PHÒNG ĐẤU BOT</button>
            </div>
          </div>
        </div>
      </div>

      <!-- IN-GAME CLEAN HUD (NO SKIN BUTTONS IN MATCH) -->
      <div id="game-hud" class="hud-layer hidden">
        <div class="hud-top-left">
          <button id="btn-pause" class="hud-icon-btn" title="Tạm dừng / Tùy chọn">⏸️</button>
          <button id="btn-hud-sound" class="hud-icon-btn" title="Bật/Tắt âm thanh">🔊</button>
        </div>

        <div class="hud-top-center">
          <div id="hud-room-tag" class="rank-hud-tag">🌐 ONLINE</div>
          <div id="chip-white" class="faction-chip active-turn">
            <span class="chip-dot white-dot"></span>
            <span id="chip-white-label">Trắng</span>
            <span id="clock-white" class="clock-pill">10:00</span>
          </div>
          <div id="turn-status-pill" class="status-pill">Lượt Quân Trắng</div>
          <div id="chip-black" class="faction-chip">
            <span class="chip-dot black-dot"></span>
            <span id="chip-black-label">Đen</span>
            <span id="clock-black" class="clock-pill">10:00</span>
          </div>
        </div>

        <div class="hud-top-right">
          <button id="btn-toggle-log" class="hud-pill-btn" title="Biên bản nước đi">
            📜 <span id="log-count">0</span>
          </button>
        </div>

        <div id="history-drawer" class="history-drawer">
          <div class="drawer-header">
            <span>📜 Biên Bản Trận Đấu</span>
            <button id="btn-close-log" class="drawer-close">✕</button>
          </div>
          <div id="move-log" class="move-log">Chưa có nước đi nào.</div>
        </div>

        <div id="emote-popover" class="emote-popover"></div>

        <div class="hud-bottom-bar">
          <button id="btn-emote" class="action-btn">💬 Biểu Cảm</button>
          <button id="btn-cam-cycle" class="action-btn">🎥 Góc Trắng</button>
          <button id="btn-cam-lock" class="action-btn active-toggle" title="Khóa bàn cờ đứng yên không bị xoay nhầm">🔒 Cố Định Góc</button>
        </div>
      </div>

      <div id="floating-toast" class="floating-toast"></div>
      <div id="piece-tooltip"></div>

      <!-- CREATE NAMED ROOM MODAL -->
      <div id="create-room-modal" class="modal-backdrop">
        <div class="modal-card">
          <div class="modal-title">➕ Tạo Phòng Cờ Online Mới</div>
          <div class="modal-desc">Đặt tên phòng để kỳ thủ ở máy khác / địa chỉ IP khác thấy trên Sảnh Online và bấm vào thi đấu:</div>
          <div style="margin-bottom:14px;">
            <input id="room-name-input" class="nick-input" style="width:100%;" type="text" maxlength="28" placeholder="VD: Phòng giao lưu cao thủ..." />
          </div>
          <div class="modal-stack">
            <button id="btn-confirm-create-room" class="hud-btn">🚀 Mở Phòng Công Khai Trên Server</button>
            <button id="btn-close-create-room" class="hud-btn secondary">Đóng</button>
          </div>
        </div>
      </div>

      <!-- BOT PRACTICE ROOM MODAL -->
      <div id="bot-room-modal" class="modal-backdrop">
        <div class="modal-card">
          <div class="modal-title">🤖 Tạo Bàn Đấu Với Bot AI</div>
          <div class="modal-desc">Chọn cấp độ Bot Chiến Thuật để luyện cờ và tích Xu mở khóa Skin:</div>
          <div class="modal-stack">
            <button class="hud-btn secondary" data-bot-lv="1">🌱 Bot Tập Sự (Nhẹ nhàng • +30 Xu)</button>
            <button class="hud-btn" data-bot-lv="2">⚔️ Bot Chiến Thuật (Chuẩn • +45 Xu)</button>
            <button class="hud-btn studio" data-bot-lv="3">👑 Bot Đại Kiện Tướng (Khó • +70 Xu)</button>
            <button id="btn-close-bot-modal" class="hud-btn secondary">Đóng</button>
          </div>
        </div>
      </div>

      <!-- QUICK MATCHMAKING QUEUE MODAL -->
      <div id="queue-modal" class="modal-backdrop">
        <div class="modal-card">
          <div class="modal-title">⚡ Đang Tìm Kỳ Thủ Online</div>
          <div class="spinner-ring"></div>
          <div class="modal-desc">Máy chủ Cloud đang ghép bạn với kỳ thủ trực tuyến từ thiết bị khác...</div>
          <div class="modal-stack">
            <button id="btn-cancel-queue" class="hud-btn secondary">✕ Hủy Tìm Trận</button>
          </div>
        </div>
      </div>

      <!-- WAITING ROOM HOST MODAL -->
      <div id="room-host-modal" class="modal-backdrop">
        <div class="modal-card">
          <div id="host-room-title" class="modal-title">🏠 Phòng Đã Mở!</div>
          <div class="modal-desc">✅ Phòng của bạn đang hiện trực tiếp trên <b>Sảnh Phòng Online</b>! Người chơi ở điện thoại / máy tính khác (4G hoặc Wi-Fi khác) bấm <b>Vào Chơi</b> hoặc nhập mã dưới đây là trận đấu bắt đầu:</div>
          <div id="host-room-code" class="room-code-display">----</div>
          <div class="modal-stack">
            <button id="btn-copy-invite" class="hud-btn">📋 Copy Link Gửi Bạn Bè</button>
            <button id="btn-cancel-room" class="hud-btn secondary">✕ Đóng Phòng</button>
          </div>
        </div>
      </div>

      <!-- SKIN VAULT MODAL (LOBBY ONLY) -->
      <div id="skin-modal" class="modal-backdrop">
        <div class="modal-card skin-modal-card">
          <div class="modal-title">🎭 Kho Quân Cờ & Đế Chế Chibi</div>
          <div class="modal-desc">Mặc định dùng Quân Cờ Cổ Điển. Thắng Online hoặc tích Xu (🪙) để mở khóa Chibi!</div>
          <div id="skin-wallet-banner" class="skin-wallet">🪙 Xu hiện có: 0 • 🏆 Thắng Online: 0</div>
          <div id="skin-list" class="skin-list"></div>
          <button id="btn-close-skins" class="hud-btn secondary" style="width:100%">Đóng Kho Skin</button>
        </div>
      </div>

      <!-- PAUSE / MATCH OPTIONS MODAL -->
      <div id="pause-modal" class="modal-backdrop">
        <div class="modal-card">
          <div class="modal-title">⏸️ Tùy Chọn Trận Đấu</div>
          <div class="modal-desc">Lưu ý: Trong đấu Online, đồng hồ vẫn chạy theo thời gian thực.</div>
          <div class="modal-stack">
            <button id="btn-resume" class="hud-btn">▶️ Tiếp Tục Chiến Đấu</button>
            <button id="btn-resign" class="hud-btn secondary">🏳️ Xin Đầu Hàng</button>
            <button id="btn-back-lobby" class="hud-btn secondary">🏠 Rời Phòng Về Sảnh</button>
          </div>
        </div>
      </div>

      <!-- PAWN PROMOTION MODAL -->
      <div id="promo-modal" class="modal-backdrop">
        <div class="modal-card">
          <div class="modal-title">👑 Phong Cấp Quân Tốt</div>
          <div class="modal-desc">Chiến binh Tốt đã áp sát doanh trại địch! Chọn binh chủng thăng cấp:</div>
          <div class="promo-grid">
            <button class="promo-card" data-promo="q"><div class="promo-icon">♕</div><div class="promo-label">Hậu</div></button>
            <button class="promo-card" data-promo="r"><div class="promo-icon">♖</div><div class="promo-label">Xe</div></button>
            <button class="promo-card" data-promo="b"><div class="promo-icon">♗</div><div class="promo-label">Tượng</div></button>
            <button class="promo-card" data-promo="n"><div class="promo-icon">♘</div><div class="promo-label">Mã</div></button>
          </div>
        </div>
      </div>

      <!-- RESULT MODAL -->
      <div id="result-modal" class="modal-backdrop">
        <div class="modal-card">
          <div id="result-trophy" class="result-trophy">🏆</div>
          <div id="result-title" class="modal-title">Chiến Thắng!</div>
          <div id="result-desc" class="modal-desc">Chiếu bí hoàn hảo!</div>
          <div id="result-stats" class="result-stats"></div>
          <div class="modal-stack">
            <button id="btn-rematch" class="hud-btn">⚔️ Tái Đấu</button>
            <button id="btn-result-lobby" class="hud-btn secondary">🏠 Về Sảnh Online</button>
          </div>
        </div>
      </div>
    `;

    this.lobbyScreen = document.getElementById('lobby-screen')!;
    this.gameHud = document.getElementById('game-hud')!;
    this.createRoomModal = document.getElementById('create-room-modal')!;
    this.botRoomModal = document.getElementById('bot-room-modal')!;
    this.queueModal = document.getElementById('queue-modal')!;
    this.roomHostModal = document.getElementById('room-host-modal')!;
    this.pauseModal = document.getElementById('pause-modal')!;
    this.promoModal = document.getElementById('promo-modal')!;
    this.resultModal = document.getElementById('result-modal')!;
    this.skinModal = document.getElementById('skin-modal')!;
    this.tooltip = document.getElementById('piece-tooltip')!;
    this.toastEl = document.getElementById('floating-toast')!;
    this.emotePopover = document.getElementById('emote-popover')!;

    this.liveDot = document.getElementById('live-dot')!;
    this.liveCountText = document.getElementById('live-count-text')!;
    this.eloTagText = document.getElementById('elo-tag-text')!;
    this.nickInput = document.getElementById('nick-input') as HTMLInputElement;
    this.roomNameInput = document.getElementById('room-name-input') as HTMLInputElement;
    this.joinCodeInput = document.getElementById('join-code-input') as HTMLInputElement;
    this.publicRoomListEl = document.getElementById('public-room-list')!;
    this.skinBarName = document.getElementById('skin-bar-name')!;
    this.skinBarCoins = document.getElementById('skin-bar-coins')!;
    this.hostRoomCodeDisplay = document.getElementById('host-room-code')!;
    this.hostRoomTitleDisplay = document.getElementById('host-room-title')!;

    this.hudRoomTag = document.getElementById('hud-room-tag')!;
    this.chipWhite = document.getElementById('chip-white')!;
    this.chipBlack = document.getElementById('chip-black')!;
    this.chipWhiteLabel = document.getElementById('chip-white-label')!;
    this.chipBlackLabel = document.getElementById('chip-black-label')!;
    this.clockWhiteEl = document.getElementById('clock-white')!;
    this.clockBlackEl = document.getElementById('clock-black')!;
    this.statusPill = document.getElementById('turn-status-pill')!;
    this.moveLog = document.getElementById('move-log')!;
    this.logCount = document.getElementById('log-count')!;
    this.historyDrawer = document.getElementById('history-drawer')!;
    this.btnLobbySound = document.getElementById('btn-lobby-sound') as HTMLButtonElement;
    this.btnHudSound = document.getElementById('btn-hud-sound') as HTMLButtonElement;
    this.btnEmote = document.getElementById('btn-emote') as HTMLButtonElement;
    this.btnCamCycle = document.getElementById('btn-cam-cycle') as HTMLButtonElement;
    this.btnCamLock = document.getElementById('btn-cam-lock') as HTMLButtonElement;
    this.btnRematch = document.getElementById('btn-rematch') as HTMLButtonElement;

    this.nickInput.value = this.profile.nickname;

    this.emotePopover.innerHTML = QUICK_EMOTES.map(
      (em) => `<button class="emote-chip" data-emote="${em}">${em}</button>`
    ).join('');

    this.bindUIEvents();
  }

  private renderPublicRoomList(): void {
    if (this.publicRooms.length === 0) {
      this.publicRoomListEl.innerHTML = `
        <div class="room-empty-hint">
          Chưa có phòng nào đang chờ trên Server.<br/>
          Bấm <b>➕ TẠO PHÒNG ONLINE</b> đặt tên phòng để bạn bè hoặc người chơi ở máy khác bấm vào đấu ngay!
        </div>
      `;
      return;
    }

    this.publicRoomListEl.innerHTML = this.publicRooms
      .map((r) => {
        const hostSkin = getSkinInfo(r.hostSkin);
        if (r.status === 'waiting') {
          return `
            <div class="room-row-card">
              <div class="room-row-meta">
                <div class="room-row-title">🏠 ${escapeHtml(r.roomName)} <span style="color:#facc15;font-size:11px;">#${escapeHtml(r.code)}</span></div>
                <div class="room-row-sub">Chủ phòng: ${hostSkin.icon} <b>${escapeHtml(r.hostName)}</b> (${r.hostElo} Elo) • 1/2 người</div>
              </div>
              <button class="room-join-pill" data-join-code="${escapeHtml(r.code)}">⚔️ Vào Chơi</button>
            </div>
          `;
        }
        return `
          <div class="room-row-card playing">
            <div class="room-row-meta">
              <div class="room-row-title">🔥 ${escapeHtml(r.roomName)}</div>
              <div class="room-row-sub">${escapeHtml(r.hostName)} vs ${escapeHtml(r.guestName || 'Kỳ thủ')} • 2/2</div>
            </div>
            <span class="room-busy-tag">Đang Đấu</span>
          </div>
        `;
      })
      .join('');

    this.publicRoomListEl.querySelectorAll<HTMLButtonElement>('[data-join-code]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const code = btn.dataset.joinCode || '';
        if (!code) return;
        if (code === this.activeRoomCode && this.roomHostModal.classList.contains('open')) {
          this.showToast('Đây là phòng bạn đang mở chờ đối thủ!');
          return;
        }
        this.sound.playSelect();
        this.net.joinRoom(code, this.getCleanNickname(), this.profile.activeSkin, this.profile.elo);
      });
    });
  }

  private bindUIEvents(): void {
    const toggleSound = () => {
      this.sound.enabled = !this.sound.enabled;
      this.syncSoundButtons();
      if (this.sound.enabled) this.sound.playSelect();
    };
    this.btnLobbySound.addEventListener('click', toggleSound);
    this.btnHudSound.addEventListener('click', toggleSound);

    this.nickInput.addEventListener('change', () => {
      this.getCleanNickname();
    });

    document.getElementById('btn-refresh-rooms')!.addEventListener('click', () => {
      this.sound.playSelect();
      this.net.requestRooms();
    });

    document.getElementById('btn-open-skins')!.addEventListener('click', () => {
      this.sound.playSelect();
      this.renderSkinModal();
      this.skinModal.classList.add('open');
    });
    document.getElementById('btn-close-skins')!.addEventListener('click', () => {
      this.skinModal.classList.remove('open');
    });

    document.getElementById('btn-open-create-room')!.addEventListener('click', () => {
      this.sound.playSelect();
      const nick = this.getCleanNickname();
      if (!this.roomNameInput.value.trim()) {
        this.roomNameInput.value = `Phòng của ${nick}`;
      }
      this.createRoomModal.classList.add('open');
      this.roomNameInput.focus();
    });

    document.getElementById('btn-close-create-room')!.addEventListener('click', () => {
      this.createRoomModal.classList.remove('open');
    });

    document.getElementById('btn-confirm-create-room')!.addEventListener('click', () => {
      const nick = this.getCleanNickname();
      const rName = this.roomNameInput.value.trim() || `Phòng của ${nick}`;
      this.sound.playSelect();
      this.net.createRoom(nick, rName, this.profile.activeSkin, this.profile.elo);
    });

    this.roomNameInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        document.getElementById('btn-confirm-create-room')!.click();
      }
    });

    document.getElementById('btn-quick-match')!.addEventListener('click', () => {
      this.sound.playSelect();
      this.net.quickMatch(this.getCleanNickname(), this.profile.activeSkin, this.profile.elo);
    });

    document.getElementById('btn-cancel-queue')!.addEventListener('click', () => {
      this.net.cancelQueue();
      this.queueModal.classList.remove('open');
    });

    document.getElementById('btn-copy-invite')!.addEventListener('click', async () => {
      const link = `${window.location.origin}${window.location.pathname}?room=${this.activeRoomCode}`;
      try {
        await navigator.clipboard.writeText(link);
        this.showToast(`✅ Đã copy link phòng ${this.activeRoomCode}!`);
      } catch {
        this.showToast(`Mã phòng của bạn: ${this.activeRoomCode}`);
      }
    });

    document.getElementById('btn-cancel-room')!.addEventListener('click', () => {
      this.net.leaveRoom();
      this.activeRoomCode = '';
      this.roomHostModal.classList.remove('open');
    });

    document.getElementById('btn-join-room')!.addEventListener('click', () => {
      const code = this.joinCodeInput.value.trim().toUpperCase();
      if (code.length < 3) {
        this.showToast('⚠️ Vui lòng nhập mã phòng 4 ký tự hoặc bấm trực tiếp vào phòng trên danh sách!');
        return;
      }
      this.sound.playSelect();
      this.net.joinRoom(code, this.getCleanNickname(), this.profile.activeSkin, this.profile.elo);
    });

    this.joinCodeInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        document.getElementById('btn-join-room')!.click();
      }
    });

    document.getElementById('btn-open-bot-modal')!.addEventListener('click', () => {
      this.sound.playSelect();
      this.botRoomModal.classList.add('open');
    });
    document.getElementById('btn-close-bot-modal')!.addEventListener('click', () => {
      this.botRoomModal.classList.remove('open');
    });
    this.botRoomModal.querySelectorAll<HTMLButtonElement>('[data-bot-lv]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const lv = Number(btn.dataset.botLv || '2');
        this.botRoomModal.classList.remove('open');
        this.sound.playSelect();
        this.startOfflineAiMatch(lv);
      });
    });

    // HUD Controls
    document.getElementById('btn-pause')!.addEventListener('click', () => {
      this.pauseModal.classList.add('open');
    });
    document.getElementById('btn-resume')!.addEventListener('click', () => {
      this.pauseModal.classList.remove('open');
    });
    document.getElementById('btn-resign')!.addEventListener('click', () => {
      this.pauseModal.classList.remove('open');
      if (this.isGameOver) return;
      if (this.matchKind === 'online') {
        this.net.resign();
      } else {
        this.finishMatch('loss', 'Bạn đã xin đầu hàng trước Bot AI.');
      }
    });
    document.getElementById('btn-back-lobby')!.addEventListener('click', () => {
      this.pauseModal.classList.remove('open');
      if (this.matchKind === 'online') this.net.leaveRoom();
      this.enterLobby();
    });

    document.getElementById('btn-toggle-log')!.addEventListener('click', () => {
      this.historyDrawer.classList.toggle('open');
    });
    document.getElementById('btn-close-log')!.addEventListener('click', () => {
      this.historyDrawer.classList.remove('open');
    });

    this.btnEmote.addEventListener('click', () => {
      this.emotePopover.classList.toggle('open');
    });

    this.emotePopover.querySelectorAll<HTMLButtonElement>('.emote-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        const text = btn.dataset.emote || '';
        this.emotePopover.classList.remove('open');
        if (!text) return;
        this.sound.playSelect();
        if (this.matchKind === 'online') {
          this.net.sendEmote(text);
        }
        this.showToast(`💬 Bạn: ${text}`);
      });
    });

    this.btnCamCycle.addEventListener('click', () => {
      this.camCycleIdx = (this.camCycleIdx + 1) % CAMERA_CYCLE.length;
      const item = CAMERA_CYCLE[this.camCycleIdx];
      this.btnCamCycle.textContent = item.label;
      this.sceneCtrl.setCameraView(item.preset);
    });

    this.btnCamLock.addEventListener('click', () => {
      const nextLocked = !this.sceneCtrl.isCameraLocked();
      this.sceneCtrl.setCameraLocked(nextLocked);
      this.syncCamLockButton();
      this.sound.playSelect();
    });

    this.promoModal.querySelectorAll<HTMLButtonElement>('.promo-card').forEach((card) => {
      card.addEventListener('click', () => {
        const choice = card.dataset.promo as PieceType;
        const move = this.pendingPromoMove;
        this.pendingPromoMove = null;
        this.promoModal.classList.remove('open');
        if (move) {
          if (this.matchKind === 'online') {
            this.net.sendMove(move, choice);
          }
          void this.executeChosenMove(move, choice);
        }
      });
    });

    this.btnRematch.addEventListener('click', () => {
      if (this.matchKind === 'online') {
        if (!this.rematchVoted) {
          this.rematchVoted = true;
          this.btnRematch.textContent = '⏳ Đang Chờ Đối Thủ Đồng Ý...';
          this.net.requestRematch();
        }
      } else {
        this.resultModal.classList.remove('open');
        this.startOfflineAiMatch(this.aiDepth);
      }
    });

    document.getElementById('btn-result-lobby')!.addEventListener('click', () => {
      this.resultModal.classList.remove('open');
      if (this.matchKind === 'online') this.net.leaveRoom();
      this.enterLobby();
    });
  }

  private syncSoundButtons(): void {
    const icon = this.sound.enabled ? '🔊' : '🔇';
    this.btnLobbySound.textContent = icon;
    this.btnHudSound.textContent = icon;
  }

  private syncCamLockButton(): void {
    const locked = this.sceneCtrl.isCameraLocked();
    this.btnCamLock.textContent = locked ? '🔒 Cố Định Góc' : '🔓 Xoay Tự Do';
    this.btnCamLock.classList.toggle('active-toggle', locked);
  }

  // ==================== LOBBY & SKIN VAULT ====================
  private refreshLobbyHeader(): void {
    const skin = getSkinInfo(this.profile.activeSkin);
    this.skinBarName.textContent = `${skin.icon} ${skin.name}`;
    this.skinBarCoins.textContent = `🪙 ${this.profile.coins} Xu`;
    this.eloTagText.textContent = `🏆 ${this.profile.elo} Elo • ${this.profile.onlineWins} Thắng`;
  }

  private renderSkinModal(): void {
    const wallet = document.getElementById('skin-wallet-banner')!;
    wallet.textContent = `🪙 Xu hiện có: ${this.profile.coins} • 🏆 Thắng Online: ${this.profile.onlineWins} trận`;

    const list = document.getElementById('skin-list')!;
    list.innerHTML = CHESS_SKIN_CATALOG.map((s) => {
      const unlocked = this.profile.unlockedSkins.includes(s.id);
      const equipped = this.profile.activeSkin === s.id;
      const canBuy = this.profile.coins >= s.coinCost;
      return `
        <div class="skin-item ${equipped ? 'equipped' : ''}">
          <div class="skin-item-icon">${s.icon}</div>
          <div class="skin-item-info">
            <div class="skin-item-name">${s.name}</div>
            <div class="skin-item-desc">${s.desc}</div>
          </div>
          <div class="skin-item-actions">
            ${
              equipped
                ? `<span class="skin-state ok">✅ Đang Dùng</span>`
                : unlocked
                ? `<button class="skin-btn" data-equip="${s.id}">Trang Bị</button>`
                : `
                  <span class="skin-state lock">🔒 ${s.winMilestone} Thắng Online</span>
                  <button class="skin-btn coin ${canBuy ? '' : 'disabled'}" data-buy="${s.id}">🪙 ${s.coinCost} Xu</button>
                `
            }
          </div>
        </div>
      `;
    }).join('');

    list.querySelectorAll<HTMLButtonElement>('[data-equip]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.equip as ChessSkinId;
        if (this.profile.unlockedSkins.includes(id)) {
          this.profile.activeSkin = id;
          this.saveProfile();
          this.sound.playSelect();
          this.refreshLobbyHeader();
          this.renderSkinModal();
          this.previewLobbyBoard();
        }
      });
    });

    list.querySelectorAll<HTMLButtonElement>('[data-buy]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.buy as ChessSkinId;
        const info = getSkinInfo(id);
        if (this.profile.unlockedSkins.includes(id)) return;
        if (this.profile.coins < info.coinCost) {
          this.showToast(`⚠️ Cần ${info.coinCost} Xu để mở khóa ${info.name}!`);
          return;
        }
        this.profile.coins -= info.coinCost;
        this.profile.unlockedSkins.push(id);
        this.profile.activeSkin = id;
        this.saveProfile();
        this.sound.playCheckmate();
        this.refreshLobbyHeader();
        this.renderSkinModal();
        this.previewLobbyBoard();
      });
    });
  }

  private previewLobbyBoard(): void {
    const s = this.profile.activeSkin;
    const black: ChessSkinId =
      s === 'classic'
        ? 'classic'
        : ((EMPIRE_LIST.find((e) => e.key !== s)?.key || 'england') as EmpireKey);
    this.sceneCtrl.syncBoard(this.engine.board, s, black);
  }

  private stopClocks(): void {
    if (this.clockTimer !== null) {
      clearInterval(this.clockTimer);
      this.clockTimer = null;
    }
  }

  private startClocks(): void {
    this.stopClocks();
    this.whiteClock = RAPID_SECONDS;
    this.blackClock = RAPID_SECONDS;
    this.renderClocks();
    this.clockTimer = window.setInterval(() => {
      if (this.screen !== 'playing' || this.isGameOver) return;
      if (this.engine.turn === 'w') {
        this.whiteClock = Math.max(0, this.whiteClock - 1);
        if (this.whiteClock === 0) {
          this.handleTimeout('w');
        }
      } else {
        this.blackClock = Math.max(0, this.blackClock - 1);
        if (this.blackClock === 0) {
          this.handleTimeout('b');
        }
      }
      this.renderClocks();
    }, 1000);
  }

  private handleTimeout(expiredSide: PieceColor): void {
    if (this.isGameOver) return;
    const didWin = expiredSide !== this.myColor;
    this.finishMatch(
      didWin ? 'win' : 'loss',
      expiredSide === 'w' ? 'Quân Trắng đã hết thời gian thi đấu!' : 'Quân Đen đã hết thời gian thi đấu!'
    );
  }

  private formatClock(sec: number): string {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  private renderClocks(): void {
    this.clockWhiteEl.textContent = this.formatClock(this.whiteClock);
    this.clockBlackEl.textContent = this.formatClock(this.blackClock);
    this.clockWhiteEl.classList.toggle('low-time', this.whiteClock <= 30);
    this.clockBlackEl.classList.toggle('low-time', this.blackClock <= 30);
  }

  private enterLobby(): void {
    this.stopClocks();
    this.screen = 'lobby';
    this.activeRoomCode = '';
    this.isBusy = false;
    this.isGameOver = false;
    this.selectedSq = null;
    this.selectedMoves = [];
    this.emotePopover.classList.remove('open');
    this.createRoomModal.classList.remove('open');
    this.botRoomModal.classList.remove('open');
    this.queueModal.classList.remove('open');
    this.roomHostModal.classList.remove('open');
    this.resultModal.classList.remove('open');
    this.pauseModal.classList.remove('open');
    this.historyDrawer.classList.remove('open');

    this.engine.reset();
    this.refreshLobbyHeader();
    this.renderPublicRoomList();
    this.net.requestRooms();
    this.previewLobbyBoard();
    this.sceneCtrl.setMenuMode(true);

    this.gameHud.classList.add('hidden');
    this.lobbyScreen.classList.remove('hidden');
  }

  // ==================== START MATCHES ====================
  private startOnlineMatch(payload: MatchStartPayload): void {
    this.createRoomModal.classList.remove('open');
    this.queueModal.classList.remove('open');
    this.roomHostModal.classList.remove('open');
    this.resultModal.classList.remove('open');
    this.pauseModal.classList.remove('open');

    this.matchKind = 'online';
    this.screen = 'playing';
    this.activeRoomCode = payload.roomCode;
    this.activeRoomName = payload.roomName || `Phòng ${payload.roomCode}`;
    this.myColor = payload.color;
    this.whiteName = payload.white.name;
    this.blackName = payload.black.name;
    this.whiteSkin = payload.white.skin;
    this.blackSkin = payload.black.skin;
    this.rematchVoted = false;

    this.engine.reset();
    this.selectedSq = null;
    this.selectedMoves = [];
    this.isBusy = false;
    this.isGameOver = false;

    const wSkin = getSkinInfo(this.whiteSkin);
    const bSkin = getSkinInfo(this.blackSkin);
    this.hudRoomTag.textContent = `🌐 ${this.activeRoomName}`;
    this.chipWhiteLabel.textContent = `${wSkin.icon} ${this.whiteName}${this.myColor === 'w' ? ' (Bạn)' : ''}`;
    this.chipBlackLabel.textContent = `${bSkin.icon} ${this.blackName}${this.myColor === 'b' ? ' (Bạn)' : ''}`;

    this.sceneCtrl.syncBoard(this.engine.board, this.whiteSkin, this.blackSkin);
    const startPreset: CameraPreset = this.myColor === 'b' ? 'black' : 'white';
    this.camCycleIdx = startPreset === 'black' ? 1 : 0;
    this.btnCamCycle.textContent = CAMERA_CYCLE[this.camCycleIdx].label;
    this.sceneCtrl.setCameraLocked(true);
    this.syncCamLockButton();
    this.sceneCtrl.setMenuMode(false, startPreset);

    this.lobbyScreen.classList.add('hidden');
    this.gameHud.classList.remove('hidden');

    this.startClocks();
    this.refreshHud();
    this.sound.playSelect();
    this.showToast(
      this.myColor === 'w'
        ? `⚔️ ${this.activeRoomName}: Bạn cầm Quân Trắng (đi trước)!`
        : `⚔️ ${this.activeRoomName}: Bạn cầm Quân Đen!`
    );
  }

  private startOfflineAiMatch(level = 2): void {
    this.matchKind = 'ai';
    this.aiDepth = Math.max(1, Math.min(3, level));
    this.aiBlunder = level === 1 ? 0.25 : level === 2 ? 0.08 : 0.0;
    this.screen = 'playing';
    this.activeRoomCode = 'BOT';
    this.myColor = 'w';
    this.whiteName = this.getCleanNickname();
    this.blackName = level === 1 ? 'Bot Tập Sự' : level === 2 ? 'Bot Chiến Thuật' : 'Bot Đại Kiện Tướng';
    this.whiteSkin = this.profile.activeSkin;
    this.blackSkin =
      this.whiteSkin === 'classic'
        ? 'classic'
        : ((EMPIRE_LIST.find((e) => e.key !== this.whiteSkin)?.key || 'rome') as EmpireKey);

    this.engine.reset();
    this.selectedSq = null;
    this.selectedMoves = [];
    this.isBusy = false;
    this.isGameOver = false;

    const wSkin = getSkinInfo(this.whiteSkin);
    const bSkin = getSkinInfo(this.blackSkin);
    this.hudRoomTag.textContent = `🤖 ${this.blackName}`;
    this.chipWhiteLabel.textContent = `${wSkin.icon} ${this.whiteName}`;
    this.chipBlackLabel.textContent = `${bSkin.icon} ${this.blackName}`;

    this.sceneCtrl.syncBoard(this.engine.board, this.whiteSkin, this.blackSkin);
    this.camCycleIdx = 0;
    this.btnCamCycle.textContent = CAMERA_CYCLE[0].label;
    this.sceneCtrl.setCameraLocked(true);
    this.syncCamLockButton();
    this.sceneCtrl.setMenuMode(false, 'white');

    this.lobbyScreen.classList.add('hidden');
    this.gameHud.classList.remove('hidden');

    this.startClocks();
    this.refreshHud();
  }

  // ==================== BOARD INTERACTION & MOVES ====================
  private async handleSquareClick(r: number, c: number): Promise<void> {
    if (this.screen !== 'playing' || this.isBusy || this.isGameOver) return;
    if (this.engine.turn !== this.myColor) return;

    const clickedMove = this.selectedMoves.find((m) => m.to.r === r && m.to.c === c);
    if (clickedMove) {
      if (clickedMove.isPromo) {
        this.pendingPromoMove = clickedMove;
        this.promoModal.classList.add('open');
        return;
      }
      if (this.matchKind === 'online') {
        this.net.sendMove(clickedMove, 'q');
      }
      await this.executeChosenMove(clickedMove, 'q');
      return;
    }

    const piece = this.engine.board[r][c];
    if (piece && piece.color === this.myColor) {
      this.sound.playSelect();
      this.selectedSq = { r, c };
      this.selectedMoves = this.engine
        .getLegalMoves(this.myColor)
        .filter((m) => m.from.r === r && m.from.c === c);
      this.sceneCtrl.setSelection(this.selectedSq, this.selectedMoves);
    } else {
      this.selectedSq = null;
      this.selectedMoves = [];
      this.sceneCtrl.setSelection(null, []);
    }
  }

  private async applyOpponentOnlineMove(rawMove: ChessMove, promoChoice: PieceType): Promise<void> {
    if (this.screen !== 'playing' || this.isGameOver) return;
    const legal = this.engine
      .getLegalMoves(this.engine.turn)
      .filter((m) => m.from.r === rawMove.from.r && m.from.c === rawMove.from.c);
    const matched = legal.find((m) => m.to.r === rawMove.to.r && m.to.c === rawMove.to.c);
    if (!matched) return;
    await this.executeChosenMove(matched, promoChoice);
  }

  private async executeChosenMove(move: ChessMove, promoChoice: PieceType): Promise<void> {
    this.isBusy = true;
    this.selectedSq = null;
    this.selectedMoves = [];
    this.sceneCtrl.setSelection(null, []);

    const result: MoveResult = this.engine.makeMove(move, promoChoice);
    if (!result.captured) {
      this.sound.playMove();
    }

    await this.sceneCtrl.animateMoveAndCombat(
      result.move,
      result.piece,
      result.captured,
      result.promoChoice,
      this.whiteSkin,
      this.blackSkin
    );

    this.sceneCtrl.setLastMove(move.from, move.to);

    if (result.inCheck) {
      this.sound.playCheck();
      const kingSq = this.engine.findKing(this.engine.turn);
      this.sceneCtrl.setCheckSquare(kingSq);
    } else {
      this.sceneCtrl.setCheckSquare(null);
    }

    this.refreshHud(result);

    if (result.isCheckmate || result.isStalemate) {
      this.isBusy = false;
      if (result.isStalemate) {
        this.finishMatch('draw', 'Hòa cờ (Stalemate) — Không bên nào còn nước đi hợp lệ!');
      } else {
        const winnerColor: PieceColor = this.engine.turn === 'w' ? 'b' : 'w';
        const didWin = winnerColor === this.myColor;
        this.finishMatch(
          didWin ? 'win' : 'loss',
          didWin
            ? `Chiếu bí! Bạn đã đánh bại ${this.myColor === 'w' ? this.blackName : this.whiteName}!`
            : `Chiếu bí! ${this.myColor === 'w' ? this.blackName : this.whiteName} giành chiến thắng!`
        );
      }
      return;
    }

    this.isBusy = false;

    if (this.matchKind === 'ai' && this.engine.turn === 'b' && !this.isGameOver) {
      this.isBusy = true;
      this.statusPill.textContent = `🤖 ${this.blackName} đang tính nước đi...`;
      await new Promise((r) => setTimeout(r, 260));
      const aiMove = this.engine.getBestAIMove(this.aiDepth, 'b', this.aiBlunder);
      if (aiMove) {
        await this.executeChosenMove(aiMove, 'q');
      } else {
        this.isBusy = false;
      }
    }
  }

  private refreshHud(lastResult?: MoveResult): void {
    const isMyTurn = this.engine.turn === this.myColor;
    const inCheck = lastResult ? lastResult.inCheck : this.engine.isInCheck(this.engine.turn);

    this.chipWhite.classList.toggle('active-turn', this.engine.turn === 'w');
    this.chipBlack.classList.toggle('active-turn', this.engine.turn === 'b');
    this.statusPill.classList.toggle('in-check', inCheck);

    if (inCheck) {
      this.statusPill.textContent = isMyTurn ? '⚠️ BẠN ĐANG BỊ CHIẾU!' : '🔥 ĐỐI THỦ BỊ CHIẾU!';
    } else {
      this.statusPill.textContent = isMyTurn ? '⚡ Lượt Của Bạn' : '⏳ Lượt Đối Thủ';
    }

    const sans = this.engine.moveListSAN;
    this.logCount.textContent = String(sans.length);
    if (sans.length === 0) {
      this.moveLog.textContent = 'Chưa có nước đi nào.';
    } else {
      const pairs: string[] = [];
      for (let i = 0; i < sans.length; i += 2) {
        const num = Math.floor(i / 2) + 1;
        pairs.push(`${num}. ${sans[i]} ${sans[i + 1] ?? ''}`);
      }
      this.moveLog.innerHTML = pairs.join('<br/>');
      this.moveLog.scrollTop = this.moveLog.scrollHeight;
    }
  }

  private finishMatch(outcome: 'win' | 'loss' | 'draw', reason: string): void {
    this.isGameOver = true;
    this.stopClocks();

    const trophy = document.getElementById('result-trophy')!;
    const title = document.getElementById('result-title')!;
    const desc = document.getElementById('result-desc')!;
    const stats = document.getElementById('result-stats')!;

    let coinGain = 0;
    let eloDelta = 0;

    if (this.matchKind === 'online') {
      if (outcome === 'win') {
        coinGain = ONLINE_REWARDS.onlineWin;
        eloDelta = 25;
        this.profile.onlineWins += 1;
      } else if (outcome === 'draw') {
        coinGain = ONLINE_REWARDS.onlineFinish;
        eloDelta = 5;
      } else {
        coinGain = ONLINE_REWARDS.onlineFinish;
        eloDelta = -15;
      }
      this.profile.elo = Math.max(800, this.profile.elo + eloDelta);
    } else {
      const bonusByLv = this.aiDepth === 1 ? 30 : this.aiDepth === 2 ? 45 : 70;
      coinGain = outcome === 'win' ? bonusByLv : 15;
    }

    this.profile.coins += coinGain;
    const unlockedSkins = this.autoUnlockByWins();
    this.saveProfile();

    if (outcome === 'win') {
      this.sound.playCheckmate();
      trophy.textContent = '🏆';
      title.textContent = 'CHIẾN THẮNG VẺ VANG!';
    } else if (outcome === 'draw') {
      trophy.textContent = '🤝';
      title.textContent = 'BẤT PHÂN THẮNG BẠI!';
    } else {
      trophy.textContent = '🛡️';
      title.textContent = 'THẤT BẠI ĐÁNG TIẾC';
    }

    desc.textContent = reason;

    const unlockLine =
      unlockedSkins.length > 0
        ? `<div style="margin-top:6px;color:#4ade80;font-weight:800;">🎁 Mở khóa Skin mới: ${unlockedSkins.join(', ')}!</div>`
        : '';
    const eloLine =
      this.matchKind === 'online'
        ? `<div>🏆 Elo Online: <b>${this.profile.elo}</b> (${eloDelta >= 0 ? `+${eloDelta}` : eloDelta})</div>`
        : '';

    stats.innerHTML = `
      ${eloLine}
      <div>🪙 Thưởng trận đấu: <b style="color:#fde047">+${coinGain} Xu</b> (Tổng: ${this.profile.coins} Xu)</div>
      <div>📜 Tổng số nước đi: <b>${this.engine.moveListSAN.length}</b></div>
      ${unlockLine}
    `;

    this.rematchVoted = false;
    this.btnRematch.textContent = this.matchKind === 'online' ? '⚔️ Tái Đấu (Đổi Màu Quân)' : '⚔️ Đấu Lại Với Bot';
    this.resultModal.classList.add('open');
  }

  private updateTooltip(data: PieceUserData | null, x: number, y: number): void {
    if (!data || this.screen !== 'playing') {
      this.tooltip.style.display = 'none';
      return;
    }
    const skinId = data.color === 'w' ? this.whiteSkin : this.blackSkin;
    const skin = getSkinInfo(skinId);
    const roleNames: Record<PieceType, string> = {
      k: '♔ Vua (Tướng Chỉ Huy)',
      q: '♕ Hậu (Chiến Thần Chủ Lực)',
      r: '♖ Xe (Pháo Đài Xung Kích)',
      b: '♗ Tượng (Pháp Sư Chiến Thuật)',
      n: '♘ Mã (Thiết Kỵ Đột Kích)',
      p: '♙ Tốt (Bộ Binh Tiên Phong)',
    };
    this.tooltip.innerHTML = `
      <div class="tt-name">${roleNames[data.type]}</div>
      <div class="tt-role">${data.color === 'w' ? 'Phe Trắng' : 'Phe Đen'}</div>
      <div class="tt-empire">${skin.icon} ${skin.name}</div>
    `;
    this.tooltip.style.left = `${Math.min(window.innerWidth - 220, x + 14)}px`;
    this.tooltip.style.top = `${Math.max(12, y - 62)}px`;
    this.tooltip.style.display = 'block';
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new ChibiChessOnlineApp();
});
