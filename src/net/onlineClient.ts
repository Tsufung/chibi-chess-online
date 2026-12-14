import type { ChessSkinId } from '../data/skins';
import type { PieceColor, PieceType } from '../data/empires';
import type { ChessMove } from '../engine/chessEngine';

export interface OnlinePlayerMeta {
  name: string;
  skin: ChessSkinId;
  elo?: number;
}

export interface PublicRoomItem {
  code: string;
  roomName: string;
  hostName: string;
  hostSkin: ChessSkinId;
  hostElo: number;
  guestName: string | null;
  playersCount: number;
  status: 'waiting' | 'playing';
}

export interface MatchStartPayload {
  roomCode: string;
  roomName?: string;
  color: PieceColor;
  white: OnlinePlayerMeta;
  black: OnlinePlayerMeta;
}

export interface LobbyStatsPayload {
  onlinePlayers: number;
  waitingCount: number;
  activeRooms: number;
  rooms: PublicRoomItem[];
}

export interface OnlineClientEvents {
  onConnectionChange: (connected: boolean) => void;
  onLobbyStats: (stats: LobbyStatsPayload) => void;
  onQueueWaiting: () => void;
  onRoomCreated: (roomCode: string, roomName: string) => void;
  onMatchStart: (payload: MatchStartPayload) => void;
  onOpponentMove: (move: ChessMove, promoChoice: PieceType) => void;
  onOpponentEmote: (text: string) => void;
  onOpponentResigned: (winnerColor: PieceColor) => void;
  onOpponentLeft: () => void;
  onRematchOffered: () => void;
  onErrorMsg: (message: string) => void;
}

export class OnlineChessClient {
  private ws: WebSocket | null = null;
  private events: OnlineClientEvents;
  private pendingOutbox: string[] = [];
  private reconnectTimer: number | null = null;
  private disposed = false;

  constructor(events: OnlineClientEvents) {
    this.events = events;
    this.connect();
  }

  public get isConnected(): boolean {
    return Boolean(this.ws && this.ws.readyState === WebSocket.OPEN);
  }

  public connect(): void {
    if (this.disposed) return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${window.location.host}/ws`;
    try {
      const socket = new WebSocket(url);
      this.ws = socket;

      socket.onopen = () => {
        this.events.onConnectionChange(true);
        while (this.pendingOutbox.length > 0 && socket.readyState === WebSocket.OPEN) {
          const raw = this.pendingOutbox.shift();
          if (raw) socket.send(raw);
        }
      };

      socket.onmessage = (ev) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
        } catch {
          return;
        }
        const type = String(msg.type || '');
        switch (type) {
          case 'lobby_stats':
            this.events.onLobbyStats({
              onlinePlayers: Number(msg.onlinePlayers || 1),
              waitingCount: Number(msg.waitingCount || 0),
              activeRooms: Number(msg.activeRooms || 0),
              rooms: Array.isArray(msg.rooms) ? (msg.rooms as PublicRoomItem[]) : [],
            });
            break;
          case 'queue_waiting':
            this.events.onQueueWaiting();
            break;
          case 'room_created':
            this.events.onRoomCreated(String(msg.roomCode || ''), String(msg.roomName || ''));
            break;
          case 'match_start':
            this.events.onMatchStart({
              roomCode: String(msg.roomCode || ''),
              roomName: String(msg.roomName || ''),
              color: (msg.color === 'b' ? 'b' : 'w') as PieceColor,
              white: msg.white as OnlinePlayerMeta,
              black: msg.black as OnlinePlayerMeta,
            });
            break;
          case 'opponent_move':
            if (msg.move) {
              this.events.onOpponentMove(
                msg.move as ChessMove,
                ((msg.promoChoice as PieceType) || 'q') as PieceType
              );
            }
            break;
          case 'opponent_emote':
            this.events.onOpponentEmote(String(msg.text || ''));
            break;
          case 'opponent_resigned':
            this.events.onOpponentResigned((msg.winnerColor === 'b' ? 'b' : 'w') as PieceColor);
            break;
          case 'opponent_left':
            this.events.onOpponentLeft();
            break;
          case 'rematch_offered':
            this.events.onRematchOffered();
            break;
          case 'error_msg':
            this.events.onErrorMsg(String(msg.message || 'Lỗi kết nối phòng!'));
            break;
        }
      };

      socket.onclose = () => {
        this.events.onConnectionChange(false);
        this.scheduleReconnect();
      };

      socket.onerror = () => {
        this.events.onConnectionChange(false);
      };
    } catch {
      this.events.onConnectionChange(false);
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect(): void {
    if (this.disposed || this.reconnectTimer !== null) return;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, 2500);
  }

  private send(payload: Record<string, unknown>): void {
    const raw = JSON.stringify(payload);
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(raw);
      return;
    }
    this.pendingOutbox.push(raw);
    this.connect();
  }

  public requestRooms(): void {
    this.send({ type: 'get_rooms' });
  }

  public quickMatch(name: string, skin: ChessSkinId, elo: number): void {
    this.send({ type: 'quick_match', name, skin, elo });
  }

  public cancelQueue(): void {
    this.send({ type: 'cancel_queue' });
  }

  public createRoom(name: string, roomName: string, skin: ChessSkinId, elo: number): void {
    this.send({ type: 'create_room', name, roomName, skin, elo, isPublic: true });
  }

  public joinRoom(roomCode: string, name: string, skin: ChessSkinId, elo: number): void {
    this.send({ type: 'join_room', roomCode: roomCode.trim().toUpperCase(), name, skin, elo });
  }

  public sendMove(move: ChessMove, promoChoice: PieceType = 'q'): void {
    this.send({ type: 'make_move', move, promoChoice });
  }

  public sendEmote(text: string): void {
    this.send({ type: 'emote', text });
  }

  public resign(): void {
    this.send({ type: 'resign' });
  }

  public requestRematch(): void {
    this.send({ type: 'rematch_request' });
  }

  public leaveRoom(): void {
    this.send({ type: 'leave_room' });
  }
}
