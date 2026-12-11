import { PIECE_VALUES, PieceColor, PieceType } from '../data/empires';

export interface SquareCoord {
  r: number;
  c: number;
}

export interface BoardPiece {
  type: PieceType;
  color: PieceColor;
  hasMoved: boolean;
}

export interface ChessMove {
  from: SquareCoord;
  to: SquareCoord;
  isCapture?: boolean;
  isPromo?: boolean;
  isDoublePawn?: boolean;
  isEnPassant?: boolean;
  isCastle?: 'K' | 'Q';
}

export interface MoveResult {
  piece: BoardPiece;
  captured: BoardPiece | null;
  move: ChessMove;
  promoChoice: PieceType;
  san: string;
  inCheck: boolean;
  isCheckmate: boolean;
  isStalemate: boolean;
}

interface SavedState {
  board: (BoardPiece | null)[][];
  turn: PieceColor;
  enPassant: SquareCoord | null;
  moveListSAN: string[];
}

// Subtle piece-square positional bonuses for smarter, natural AI play
const PAWN_PST = [
  [0, 0, 0, 0, 0, 0, 0, 0],
  [50, 50, 50, 50, 50, 50, 50, 50],
  [10, 10, 20, 30, 30, 20, 10, 10],
  [5, 5, 10, 25, 25, 10, 5, 5],
  [0, 0, 0, 20, 20, 0, 0, 0],
  [5, -5, -10, 0, 0, -10, -5, 5],
  [5, 10, 10, -20, -20, 10, 10, 5],
  [0, 0, 0, 0, 0, 0, 0, 0],
];

const KNIGHT_PST = [
  [-50, -40, -30, -30, -30, -30, -40, -50],
  [-40, -20, 0, 0, 0, 0, -20, -40],
  [-30, 0, 10, 15, 15, 10, 0, -30],
  [-30, 5, 15, 20, 20, 15, 5, -30],
  [-30, 0, 15, 20, 20, 15, 0, -30],
  [-30, 5, 10, 15, 15, 10, 5, -30],
  [-40, -20, 0, 5, 5, 0, -20, -40],
  [-50, -40, -30, -30, -30, -30, -40, -50],
];

export class ChessEngine {
  public board: (BoardPiece | null)[][] = [];
  public turn: PieceColor = 'w';
  public enPassant: SquareCoord | null = null;
  public moveListSAN: string[] = [];
  private history: SavedState[] = [];

  constructor() {
    this.reset();
  }

  public reset(): void {
    this.board = Array.from({ length: 8 }, () => Array<BoardPiece | null>(8).fill(null));
    const backRank: PieceType[] = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
    for (let c = 0; c < 8; c++) {
      this.board[0][c] = { type: backRank[c], color: 'b', hasMoved: false };
      this.board[1][c] = { type: 'p', color: 'b', hasMoved: false };
      this.board[6][c] = { type: 'p', color: 'w', hasMoved: false };
      this.board[7][c] = { type: backRank[c], color: 'w', hasMoved: false };
    }
    this.turn = 'w';
    this.enPassant = null;
    this.history = [];
    this.moveListSAN = [];
  }

  public get historyLength(): number {
    return this.history.length;
  }

  private cloneBoard(board: (BoardPiece | null)[][]): (BoardPiece | null)[][] {
    return board.map((row) => row.map((cell) => (cell ? { ...cell } : null)));
  }

  private inBounds(r: number, c: number): boolean {
    return r >= 0 && r < 8 && c >= 0 && c < 8;
  }

  public getPseudoMoves(
    r: number,
    c: number,
    board: (BoardPiece | null)[][] = this.board,
    ep: SquareCoord | null = this.enPassant
  ): ChessMove[] {
    const piece = board[r][c];
    if (!piece) return [];
    const moves: ChessMove[] = [];
    const { type, color } = piece;
    const enemy: PieceColor = color === 'w' ? 'b' : 'w';

    const addMove = (tr: number, tc: number, extra: Partial<ChessMove> = {}): void => {
      moves.push({ from: { r, c }, to: { r: tr, c: tc }, ...extra });
    };

    if (type === 'p') {
      const dir = color === 'w' ? -1 : 1;
      const startRow = color === 'w' ? 6 : 1;
      const promoRow = color === 'w' ? 0 : 7;

      if (this.inBounds(r + dir, c) && !board[r + dir][c]) {
        addMove(r + dir, c, { isPromo: r + dir === promoRow });
        if (r === startRow && !board[r + dir * 2][c]) {
          addMove(r + dir * 2, c, { isDoublePawn: true });
        }
      }
      for (const dc of [-1, 1]) {
        const tr = r + dir;
        const tc = c + dc;
        if (!this.inBounds(tr, tc)) continue;
        if (board[tr][tc] && board[tr][tc]!.color === enemy) {
          addMove(tr, tc, { isCapture: true, isPromo: tr === promoRow });
        } else if (ep && ep.r === tr && ep.c === tc) {
          addMove(tr, tc, { isCapture: true, isEnPassant: true });
        }
      }
    } else if (type === 'n') {
      const jumps = [
        [-2, -1],
        [-2, 1],
        [-1, -2],
        [-1, 2],
        [1, -2],
        [1, 2],
        [2, -1],
        [2, 1],
      ];
      for (const [dr, dc] of jumps) {
        const tr = r + dr;
        const tc = c + dc;
        if (!this.inBounds(tr, tc)) continue;
        if (!board[tr][tc] || board[tr][tc]!.color === enemy) {
          addMove(tr, tc, { isCapture: Boolean(board[tr][tc]) });
        }
      }
    } else if (type === 'k') {
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (dr === 0 && dc === 0) continue;
          const tr = r + dr;
          const tc = c + dc;
          if (!this.inBounds(tr, tc)) continue;
          if (!board[tr][tc] || board[tr][tc]!.color === enemy) {
            addMove(tr, tc, { isCapture: Boolean(board[tr][tc]) });
          }
        }
      }
      if (!piece.hasMoved) {
        const rookK = board[r][7];
        if (rookK && rookK.type === 'r' && !rookK.hasMoved && !board[r][5] && !board[r][6]) {
          addMove(r, 6, { isCastle: 'K' });
        }
        const rookQ = board[r][0];
        if (rookQ && rookQ.type === 'r' && !rookQ.hasMoved && !board[r][1] && !board[r][2] && !board[r][3]) {
          addMove(r, 2, { isCastle: 'Q' });
        }
      }
    } else {
      const dirs: Array<[number, number]> = [];
      if (type === 'r' || type === 'q') dirs.push([-1, 0], [1, 0], [0, -1], [0, 1]);
      if (type === 'b' || type === 'q') dirs.push([-1, -1], [-1, 1], [1, -1], [1, 1]);
      for (const [dr, dc] of dirs) {
        let tr = r + dr;
        let tc = c + dc;
        while (this.inBounds(tr, tc)) {
          if (!board[tr][tc]) {
            addMove(tr, tc);
          } else {
            if (board[tr][tc]!.color === enemy) addMove(tr, tc, { isCapture: true });
            break;
          }
          tr += dr;
          tc += dc;
        }
      }
    }
    return moves;
  }

  public isSquareAttacked(
    r: number,
    c: number,
    attackerColor: PieceColor,
    board: (BoardPiece | null)[][] = this.board
  ): boolean {
    for (let i = 0; i < 8; i++) {
      for (let j = 0; j < 8; j++) {
        const p = board[i][j];
        if (!p || p.color !== attackerColor) continue;
        if (p.type === 'p') {
          const dir = attackerColor === 'w' ? -1 : 1;
          if (i + dir === r && (j - 1 === c || j + 1 === c)) return true;
        } else {
          const moves = this.getPseudoMoves(i, j, board, null);
          if (moves.some((m) => !m.isCastle && m.to.r === r && m.to.c === c)) return true;
        }
      }
    }
    return false;
  }

  public findKing(color: PieceColor, board: (BoardPiece | null)[][] = this.board): SquareCoord | null {
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = board[r][c];
        if (p && p.type === 'k' && p.color === color) return { r, c };
      }
    }
    return null;
  }

  public isInCheck(color: PieceColor, board: (BoardPiece | null)[][] = this.board): boolean {
    const k = this.findKing(color, board);
    if (!k) return false;
    const enemy: PieceColor = color === 'w' ? 'b' : 'w';
    return this.isSquareAttacked(k.r, k.c, enemy, board);
  }

  private applyMoveToBoard(
    board: (BoardPiece | null)[][],
    move: ChessMove,
    promoChoice: PieceType = 'q'
  ): (BoardPiece | null)[][] {
    const next = this.cloneBoard(board);
    const piece = next[move.from.r][move.from.c]!;
    next[move.from.r][move.from.c] = null;

    if (move.isEnPassant) {
      next[move.from.r][move.to.c] = null;
    }
    if (move.isCastle === 'K') {
      const rook = next[move.from.r][7]!;
      next[move.from.r][5] = { ...rook, hasMoved: true };
      next[move.from.r][7] = null;
    } else if (move.isCastle === 'Q') {
      const rook = next[move.from.r][0]!;
      next[move.from.r][3] = { ...rook, hasMoved: true };
      next[move.from.r][0] = null;
    }

    const finalType: PieceType = move.isPromo ? promoChoice : piece.type;
    next[move.to.r][move.to.c] = { type: finalType, color: piece.color, hasMoved: true };
    return next;
  }

  public getLegalMoves(color: PieceColor = this.turn): ChessMove[] {
    const legal: ChessMove[] = [];
    const enemy: PieceColor = color === 'w' ? 'b' : 'w';
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = this.board[r][c];
        if (!p || p.color !== color) continue;
        const pseudo = this.getPseudoMoves(r, c);
        for (const m of pseudo) {
          if (m.isCastle) {
            if (this.isInCheck(color)) continue;
            const passCol = m.isCastle === 'K' ? 5 : 3;
            if (this.isSquareAttacked(r, passCol, enemy)) continue;
          }
          const testBoard = this.applyMoveToBoard(this.board, m);
          if (!this.isInCheck(color, testBoard)) {
            legal.push(m);
          }
        }
      }
    }
    return legal;
  }

  public makeMove(move: ChessMove, promoChoice: PieceType = 'q'): MoveResult {
    this.history.push({
      board: this.cloneBoard(this.board),
      turn: this.turn,
      enPassant: this.enPassant ? { ...this.enPassant } : null,
      moveListSAN: [...this.moveListSAN],
    });

    const piece = { ...this.board[move.from.r][move.from.c]! };
    const capturedCell = move.isEnPassant ? this.board[move.from.r][move.to.c] : this.board[move.to.r][move.to.c];
    const captured = capturedCell ? { ...capturedCell } : null;

    this.board = this.applyMoveToBoard(this.board, move, promoChoice);
    this.enPassant = move.isDoublePawn ? { r: (move.from.r + move.to.r) / 2, c: move.from.c } : null;

    const files = 'abcdefgh';
    const ranks = '87654321';
    let san = '';
    if (move.isCastle === 'K') san = 'O-O';
    else if (move.isCastle === 'Q') san = 'O-O-O';
    else {
      const pChar = piece.type === 'p' ? '' : piece.type.toUpperCase();
      const capChar = captured ? (piece.type === 'p' ? `${files[move.from.c]}x` : 'x') : '';
      san = `${pChar}${capChar}${files[move.to.c]}${ranks[move.to.r]}`;
      if (move.isPromo) san += `=${promoChoice.toUpperCase()}`;
    }

    this.turn = this.turn === 'w' ? 'b' : 'w';
    const nextLegal = this.getLegalMoves(this.turn);
    const inCheck = this.isInCheck(this.turn);

    if (nextLegal.length === 0 && inCheck) san += '#';
    else if (inCheck) san += '+';

    this.moveListSAN.push(san);

    return {
      piece,
      captured,
      move,
      promoChoice,
      san,
      inCheck,
      isCheckmate: nextLegal.length === 0 && inCheck,
      isStalemate: nextLegal.length === 0 && !inCheck,
    };
  }

  public undo(): boolean {
    const prev = this.history.pop();
    if (!prev) return false;
    this.board = prev.board;
    this.turn = prev.turn;
    this.enPassant = prev.enPassant;
    this.moveListSAN = prev.moveListSAN;
    return true;
  }

  private isPawnAttacking(
    board: (BoardPiece | null)[][],
    r: number,
    c: number,
    attackerColor: PieceColor
  ): boolean {
    const pawnRow = attackerColor === 'w' ? r + 1 : r - 1;
    if (pawnRow < 0 || pawnRow >= 8) return false;
    for (const dc of [-1, 1]) {
      const pc = c + dc;
      if (pc >= 0 && pc < 8) {
        const p = board[pawnRow][pc];
        if (p && p.color === attackerColor && p.type === 'p') return true;
      }
    }
    return false;
  }

  private evaluateBoard(board: (BoardPiece | null)[][]): number {
    let score = 0;
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = board[r][c];
        if (!p) continue;
        const pstRow = p.color === 'w' ? r : 7 - r;
        let bonus = 0;
        if (p.type === 'p') {
          bonus = PAWN_PST[pstRow][c];
        } else if (p.type === 'n') {
          bonus = KNIGHT_PST[pstRow][c];
        } else if (p.type === 'b') {
          bonus = (3.5 - Math.abs(3.5 - r)) * 5 + (3.5 - Math.abs(3.5 - c)) * 5;
          if (pstRow === 7) bonus -= 12; // Encourage developing bishops off back rank
        } else if (p.type === 'r') {
          bonus = (3.5 - Math.abs(3.5 - c)) * 3 + (pstRow === 1 ? 22 : 0);
        } else if (p.type === 'q') {
          bonus = (3.5 - Math.abs(3.5 - r)) * 3 + (3.5 - Math.abs(3.5 - c)) * 3;
        } else if (p.type === 'k') {
          // Reward King safety on castled squares in opening/middlegame
          if (pstRow === 7 && (c === 6 || c === 2)) bonus += 28;
          else if (pstRow < 6) bonus -= 24;
        }

        // Strongly discourage walking high-value pieces into enemy pawn attacks ("đánh láo")
        if (p.type !== 'p' && p.type !== 'k') {
          const enemy: PieceColor = p.color === 'w' ? 'b' : 'w';
          if (this.isPawnAttacking(board, r, c, enemy)) {
            bonus -= Math.round(PIECE_VALUES[p.type] * 0.42);
          }
        }

        const val = PIECE_VALUES[p.type] + bonus;
        score += p.color === 'w' ? val : -val;
      }
    }
    return score;
  }

  private scoreMoveOrder(m: ChessMove, board: (BoardPiece | null)[][]): number {
    const attacker = board[m.from.r][m.from.c];
    if (!attacker) return 0;
    let s = 0;
    if (m.isPromo) s += 800;
    if (m.isCapture) {
      const victim = m.isEnPassant
        ? board[m.from.r][m.to.c]
        : board[m.to.r][m.to.c];
      const vVal = victim ? PIECE_VALUES[victim.type] : 100;
      const aVal = PIECE_VALUES[attacker.type];
      // MVV-LVA: reward low-value attacker capturing high-value victim, penalize Queen/Rook diving onto guarded pawns
      s += vVal * 10 - aVal;
      const enemy: PieceColor = attacker.color === 'w' ? 'b' : 'w';
      if (aVal > vVal && this.isPawnAttacking(board, m.to.r, m.to.c, enemy)) {
        s -= (aVal - vVal) * 12;
      }
    } else {
      if (m.isCastle) s += 60;
      const enemy: PieceColor = attacker.color === 'w' ? 'b' : 'w';
      if (attacker.type !== 'p' && this.isPawnAttacking(board, m.to.r, m.to.c, enemy)) {
        s -= PIECE_VALUES[attacker.type];
      }
    }
    return s;
  }

  public countSurvivingBonus(color: PieceColor): number {
    const bonusMap: Record<PieceType, number> = { p: 10, n: 30, b: 30, r: 50, q: 90, k: 0 };
    let total = 0;
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = this.board[r][c];
        if (p && p.color === color) total += bonusMap[p.type];
      }
    }
    return total;
  }

  public getBestAIMove(
    depth = 2,
    aiColor: PieceColor = 'b',
    blunderChance = 0
  ): ChessMove | null {
    const moves = this.getLegalMoves(aiColor);
    if (moves.length === 0) return null;

    moves.sort((a, b) => this.scoreMoveOrder(b, this.board) - this.scoreMoveOrder(a, this.board));

    const isWhite = aiColor === 'w';
    const searchDepth = Math.max(1, depth);
    const scored: { move: ChessMove; val: number }[] = [];

    for (const m of moves) {
      const savedBoard = this.board;
      const savedEp = this.enPassant;
      const savedTurn = this.turn;

      this.board = this.applyMoveToBoard(this.board, m, 'q');
      this.enPassant = m.isDoublePawn ? { r: (m.from.r + m.to.r) / 2, c: m.from.c } : null;
      this.turn = isWhite ? 'b' : 'w';

      const val = this.minimax(searchDepth - 1, -Infinity, Infinity, !isWhite);

      this.board = savedBoard;
      this.enPassant = savedEp;
      this.turn = savedTurn;

      scored.push({ move: m, val });
    }

    scored.sort((a, b) => (isWhite ? b.val - a.val : a.val - b.val));
    const bestVal = scored[0].val;

    // Human-like difficulty scaling: lower ranks may pick slightly suboptimal positional moves
    // (within ~85cp), NEVER suicidal "gặp là ăn" blunders that throw away pieces!
    const tolerance = blunderChance > 0.2 ? 95 : blunderChance > 0.05 ? 48 : 12;
    const safeCandidates = scored.filter((item) =>
      isWhite ? bestVal - item.val <= tolerance : item.val - bestVal <= tolerance
    );

    const pickPool = safeCandidates.slice(0, blunderChance > 0.1 ? 4 : 2);
    return pickPool[Math.floor(Math.random() * pickPool.length)].move;
  }

  /**
   * Quiescence Search prevents Horizon-Effect greed ("cứ gặp là ăn"):
   * Evaluates capture chains at leaf nodes so AI sees immediately if a captured pawn is defended!
   */
  private quiesce(
    alpha: number,
    beta: number,
    isMaximizing: boolean,
    qDepth = 3
  ): number {
    const standPat = this.evaluateBoard(this.board);
    if (qDepth <= 0) return standPat;

    const color: PieceColor = isMaximizing ? 'w' : 'b';
    if (isMaximizing) {
      if (standPat >= beta) return beta;
      if (standPat > alpha) alpha = standPat;
    } else {
      if (standPat <= alpha) return alpha;
      if (standPat < beta) beta = standPat;
    }

    const captures = this.getLegalMoves(color).filter((m) => m.isCapture || m.isPromo);
    if (captures.length === 0) return standPat;
    captures.sort((a, b) => this.scoreMoveOrder(b, this.board) - this.scoreMoveOrder(a, this.board));

    if (isMaximizing) {
      for (const m of captures) {
        const b0 = this.board;
        const ep0 = this.enPassant;
        const t0 = this.turn;
        this.board = this.applyMoveToBoard(this.board, m, 'q');
        this.enPassant = null;
        this.turn = 'b';
        const score = this.quiesce(alpha, beta, false, qDepth - 1);
        this.board = b0;
        this.enPassant = ep0;
        this.turn = t0;

        if (score >= beta) return beta;
        if (score > alpha) alpha = score;
      }
      return alpha;
    } else {
      for (const m of captures) {
        const b0 = this.board;
        const ep0 = this.enPassant;
        const t0 = this.turn;
        this.board = this.applyMoveToBoard(this.board, m, 'q');
        this.enPassant = null;
        this.turn = 'w';
        const score = this.quiesce(alpha, beta, true, qDepth - 1);
        this.board = b0;
        this.enPassant = ep0;
        this.turn = t0;

        if (score <= alpha) return alpha;
        if (score < beta) beta = score;
      }
      return beta;
    }
  }

  private minimax(depth: number, alpha: number, beta: number, isMaximizing: boolean): number {
    const color: PieceColor = isMaximizing ? 'w' : 'b';
    const moves = this.getLegalMoves(color);
    if (moves.length === 0) {
      if (this.isInCheck(color)) return isMaximizing ? -99999 - depth : 99999 + depth;
      return 0;
    }
    if (depth === 0) {
      return this.quiesce(alpha, beta, isMaximizing, 3);
    }

    moves.sort((a, b) => this.scoreMoveOrder(b, this.board) - this.scoreMoveOrder(a, this.board));

    if (isMaximizing) {
      let maxEval = -Infinity;
      for (const m of moves) {
        const b0 = this.board;
        const ep0 = this.enPassant;
        const t0 = this.turn;
        this.board = this.applyMoveToBoard(this.board, m, 'q');
        this.enPassant = m.isDoublePawn ? { r: (m.from.r + m.to.r) / 2, c: m.from.c } : null;
        this.turn = 'b';
        const ev = this.minimax(depth - 1, alpha, beta, false);
        this.board = b0;
        this.enPassant = ep0;
        this.turn = t0;
        maxEval = Math.max(maxEval, ev);
        alpha = Math.max(alpha, ev);
        if (beta <= alpha) break;
      }
      return maxEval;
    } else {
      let minEval = Infinity;
      for (const m of moves) {
        const b0 = this.board;
        const ep0 = this.enPassant;
        const t0 = this.turn;
        this.board = this.applyMoveToBoard(this.board, m, 'q');
        this.enPassant = m.isDoublePawn ? { r: (m.from.r + m.to.r) / 2, c: m.from.c } : null;
        this.turn = 'w';
        const ev = this.minimax(depth - 1, alpha, beta, true);
        this.board = b0;
        this.enPassant = ep0;
        this.turn = t0;
        minEval = Math.min(minEval, ev);
        beta = Math.min(beta, ev);
        if (beta <= alpha) break;
      }
      return minEval;
    }
  }
}
