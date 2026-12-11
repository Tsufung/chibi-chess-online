export type EmpireKey = 'japan' | 'england' | 'rome' | 'china' | 'egypt';
export type PieceType = 'p' | 'r' | 'n' | 'b' | 'q' | 'k';
export type PieceColor = 'w' | 'b';

export interface UnitMeta {
  name: string;
  role: string;
}

export interface EmpireDefinition {
  key: EmpireKey;
  flag: string;
  name: string;
  shortName: string;
  primaryColor: number;
  secondaryColor: number;
  goldColor: number;
  accentColor: number;
  skinTone: number;
  units: Record<PieceType, UnitMeta>;
}

export const EMPIRES: Record<EmpireKey, EmpireDefinition> = {
  japan: {
    key: 'japan',
    flag: '🇯🇵',
    name: 'Nhật Bản Chiến Quốc (TK XVI)',
    shortName: 'Nhật Bản (Samurai)',
    primaryColor: 0xb91c1c,
    secondaryColor: 0x1e293b,
    goldColor: 0xf5c542,
    accentColor: 0xfef08a,
    skinTone: 0xffe0c2,
    units: {
      p: { name: 'Bộ Binh Ashigaru', role: 'Quân Tốt • Giáo dài Yari & Nón Jingasa' },
      r: { name: 'Thành Quách Tenshu', role: 'Quân Xe • Pháo đài mái ngói cong' },
      n: { name: 'Kỵ Binh Samurai', role: 'Quân Mã • Giáp Ō-yoroi & Mũ sừng Kuwagata' },
      b: { name: 'Tăng Binh Sōhei', role: 'Quân Tượng • Trường đao Naginata' },
      q: { name: 'Nữ Tướng Onna-Musha', role: 'Quân Hậu • Giáp tinh xảo & Quạt chiến Tessen' },
      k: { name: 'Tướng Quân Shōgun', role: 'Quân Vua • Giáp đại tướng & Mặt nạ quỷ Menpō' },
    },
  },
  england: {
    key: 'england',
    flag: '🇬🇧',
    name: 'Anh Quốc Thập Tự Chinh (TK XII)',
    shortName: 'Anh Quốc (Thập Tự Chinh)',
    primaryColor: 0xc81e1e,
    secondaryColor: 0xe2e8f0,
    goldColor: 0xeab308,
    accentColor: 0x3b82f6,
    skinTone: 0xffe5cc,
    units: {
      p: { name: 'Bộ Binh Thập Tự', role: 'Quân Tốt • Giáp xích & Khiên giọt lệ' },
      r: { name: 'Tháp Công Thành Anh', role: 'Quân Xe • Tháp đá bọc sắt & Cờ thập tự' },
      n: { name: 'Hiệp Sĩ Đền Thánh', role: 'Quân Mã • Mũ trụ Great Helm & Thương Lance' },
      b: { name: 'Giám Mục Chiến Trận', role: 'Quân Tượng • Mũ Mitra & Quyền trượng Crozier' },
      q: { name: 'Nữ Hoàng Anh Quốc', role: 'Quân Hậu • Vương miện vàng & Kiếm hoàng gia' },
      k: { name: 'Vua Richard Sư Tử Tâm', role: 'Quân Vua • Đại kiếm Claymore & Áo choàng Sư Tử' },
    },
  },
  rome: {
    key: 'rome',
    flag: '🇮🇹',
    name: 'Đế Chế La Mã (TK II SCN)',
    shortName: 'La Mã (Đế Chế)',
    primaryColor: 0x991b1b,
    secondaryColor: 0x94a3b8,
    goldColor: 0xfbbf24,
    accentColor: 0x7e22ce,
    skinTone: 0xfad7b8,
    units: {
      p: { name: 'Chiến Binh Lê Dương', role: 'Quân Tốt • Giáp Lorica & Khiên Scutum' },
      r: { name: 'Khải Hoàn Môn La Mã', role: 'Quân Xe • Cột đá cẩm thạch & Phù điêu vàng' },
      n: { name: 'Kỵ Binh Equites', role: 'Quân Mã • Giáp vảy & Giáo Hasta' },
      b: { name: 'Quan Chấp Chính La Mã', role: 'Quân Tượng • Áo Toga viền tía & Trượng Lituus' },
      q: { name: 'Hoàng Hậu La Mã', role: 'Quân Hậu • Vương miện Diadem & Quyền trượng' },
      k: { name: 'Hoàng Đế Caesar', role: 'Quân Vua • Vòng nguyệt quế & Hiệu kỳ Đại Bàng' },
    },
  },
  china: {
    key: 'china',
    flag: '🇨🇳',
    name: 'Hoàng Triều Đại Minh (TK XV)',
    shortName: 'Trung Quốc (Đại Minh)',
    primaryColor: 0xdc2626,
    secondaryColor: 0x334155,
    goldColor: 0xfacc15,
    accentColor: 0x10b981,
    skinTone: 0xffe2be,
    units: {
      p: { name: 'Cấm Vệ Quân Đại Minh', role: 'Quân Tốt • Giáp Sơn Văn Khải & Mũ tua đỏ' },
      r: { name: 'Lầu Thành Tử Cấm Thành', role: 'Quân Xe • Mái ngói lưu ly vàng hai tầng' },
      n: { name: 'Thiết Kỵ Đại Minh', role: 'Quân Mã • Kỵ tướng giáp nặng & Họa Kích' },
      b: { name: 'Quân Sư Mưu Lược', role: 'Quân Tượng • Mũ Ô Sa & Quạt lông vũ' },
      q: { name: 'Hoàng Hậu Đại Minh', role: 'Quân Hậu • Phượng Quan đính trân châu' },
      k: { name: 'Hoàng Đế Thiên Tử', role: 'Quân Vua • Mũ Miện Lưu & Long Bào vàng ròng' },
    },
  },
  egypt: {
    key: 'egypt',
    flag: '🇪🇬',
    name: 'Vương Triều Saladin / Mamluk (TK XII)',
    shortName: 'Ai Cập (Saladin)',
    primaryColor: 0x047857,
    secondaryColor: 0x64748b,
    goldColor: 0xf59e0b,
    accentColor: 0x38bdf8,
    skinTone: 0xe6b58a,
    units: {
      p: { name: 'Bộ Binh Mamluk', role: 'Quân Tốt • Giáp Jawshan, Khăn Turban & Đao cong' },
      r: { name: 'Pháo Đài Cairo', role: 'Quân Xe • Thành đá sa thạch & Mái vòm vàng' },
      n: { name: 'Kỵ Binh Sa Mạc Faris', role: 'Quân Mã • Giáp thép Damascus & Trường thương' },
      b: { name: 'Đại Tư Tế Vizier', role: 'Quân Tượng • Khăn xếp chỉ vàng & Trượng ngọc' },
      q: { name: 'Nữ Hoàng Shajar al-Durr', role: 'Quân Hậu • Mạng lụa ánh kim & Vương miện ngọc' },
      k: { name: 'Sultan Saladin', role: 'Quân Vua • Mũ giáp Damascus khảm vàng & Gươm cong' },
    },
  },
};

export const EMPIRE_LIST: EmpireDefinition[] = [
  EMPIRES.japan,
  EMPIRES.england,
  EMPIRES.rome,
  EMPIRES.china,
  EMPIRES.egypt,
];

export const PIECE_VALUES: Record<PieceType, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20000,
};
