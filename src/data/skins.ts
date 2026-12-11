import type { EmpireKey } from './empires';

export type ChessSkinId = 'classic' | EmpireKey;

export interface ChessSkinInfo {
  id: ChessSkinId;
  name: string;
  icon: string;
  desc: string;
  winMilestone: number;
  coinCost: number;
}

export const CHESS_SKIN_CATALOG: ChessSkinInfo[] = [
  {
    id: 'classic',
    name: 'Quân Cờ Cổ Điển (Mặc Định)',
    icon: '♟️',
    desc: 'Quân Staunton gỗ tiện truyền thống',
    winMilestone: 0,
    coinCost: 0,
  },
  {
    id: 'egypt',
    name: 'Chibi Ai Cập Saladin',
    icon: '🇪🇬',
    desc: 'Mamluk & Sultan sa mạc',
    winMilestone: 1,
    coinCost: 100,
  },
  {
    id: 'rome',
    name: 'Chibi Đế Chế La Mã',
    icon: '🇮🇹',
    desc: 'Lê Dương & Hoàng Đế Caesar',
    winMilestone: 3,
    coinCost: 180,
  },
  {
    id: 'england',
    name: 'Chibi Thập Tự Chinh Anh',
    icon: '🇬🇧',
    desc: 'Hiệp sĩ & Vua Sư Tử Tâm',
    winMilestone: 5,
    coinCost: 260,
  },
  {
    id: 'china',
    name: 'Chibi Hoàng Triều Đại Minh',
    icon: '🇨🇳',
    desc: 'Thiết kỵ & Hoàng Đế Thiên Tử',
    winMilestone: 8,
    coinCost: 360,
  },
  {
    id: 'japan',
    name: 'Chibi Samurai Chiến Quốc',
    icon: '🇯🇵',
    desc: 'Samurai & Tướng Quân Shōgun',
    winMilestone: 12,
    coinCost: 480,
  },
];

export function getSkinInfo(id: ChessSkinId): ChessSkinInfo {
  return CHESS_SKIN_CATALOG.find((s) => s.id === id) ?? CHESS_SKIN_CATALOG[0];
}

export const ONLINE_REWARDS = {
  onlineWin: 100,
  onlineFinish: 30,
  aiWin: 40,
};
