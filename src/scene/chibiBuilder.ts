import * as THREE from 'three';
import { EMPIRES, EmpireKey, PieceColor, PieceType } from '../data/empires';

export interface ChibiJoints {
  warriorRoot: THREE.Group;
  hips?: THREE.Group;
  torso?: THREE.Group;
  head?: THREE.Group;
  cape?: THREE.Mesh;
  flag?: THREE.Mesh;
  horseGroup?: THREE.Group;
  horseLegs?: THREE.Group[];
  leftLeg?: THREE.Group;
  rightLeg?: THREE.Group;
  leftArm?: THREE.Group;
  rightArm?: THREE.Group;
  weaponPivot?: THREE.Group;
  magicOrb?: THREE.Mesh;
  cannons?: THREE.Group;
  baseRing: THREE.Mesh;
}

export interface PieceUserData {
  r: number;
  c: number;
  type: PieceType;
  color: PieceColor;
  empireKey: EmpireKey;
  joints: ChibiJoints;
  phaseOffset: number;
  selected?: boolean;
  isClassic?: boolean;
}

export type ChessSkinId = 'classic' | EmpireKey;

const faceCache = new Map<string, THREE.CanvasTexture>();
const badgeCache = new Map<string, THREE.CanvasTexture>();

const ROLE_GLYPH: Record<PieceType, { icon: string; tag: string; tint: string }> = {
  k: { icon: '♔', tag: 'VUA', tint: '#fbbf24' },
  q: { icon: '♕', tag: 'HẬU', tint: '#f472b6' },
  r: { icon: '♖', tag: 'XE', tint: '#fb923c' },
  b: { icon: '♗', tag: 'TƯỢNG', tint: '#38bdf8' },
  n: { icon: '♘', tag: 'MÃ', tint: '#4ade80' },
  p: { icon: '♙', tag: 'TỐT', tint: '#cbd5e1' },
};

function createArmorBumpTexture(): THREE.CanvasTexture {
  const cvs = document.createElement('canvas');
  cvs.width = 128;
  cvs.height = 128;
  const ctx = cvs.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 16) {
    ctx.fillStyle = '#b8b8b8';
    ctx.fillRect(0, y, 128, 3);
    ctx.fillStyle = '#484848';
    ctx.fillRect(0, y + 13, 128, 3);
    for (let x = 0; x < 128; x += 16) {
      ctx.fillStyle = '#e6e6e6';
      ctx.beginPath();
      ctx.arc(x + 8, y + 8, 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(cvs);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

const armorBumpTex = createArmorBumpTexture();

/**
 * Crisp front pedestal emblem showing the Chess Role Icon so players can
 * tell King / Queen / Rook / Bishop / Knight / Pawn apart in 0.1s!
 */
function getRoleBadgeTexture(type: PieceType, color: PieceColor): THREE.CanvasTexture {
  const key = `${type}_${color}`;
  const cached = badgeCache.get(key);
  if (cached) return cached;

  const meta = ROLE_GLYPH[type];
  const cvs = document.createElement('canvas');
  cvs.width = 128;
  cvs.height = 128;
  const ctx = cvs.getContext('2d')!;

  ctx.clearRect(0, 0, 128, 128);

  // Dark medallion circle with metallic gold rim
  ctx.beginPath();
  ctx.arc(64, 64, 56, 0, Math.PI * 2);
  ctx.fillStyle = color === 'w' ? '#1e293b' : '#090d16';
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = meta.tint;
  ctx.stroke();

  // Chess icon
  ctx.fillStyle = meta.tint;
  ctx.font = 'bold 58px "Segoe UI Symbol", "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(meta.icon, 64, 52);

  // Crisp Vietnamese short label underneath
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 20px "Segoe UI", sans-serif';
  ctx.fillText(meta.tag, 64, 98);

  const tex = new THREE.CanvasTexture(cvs);
  tex.colorSpace = THREE.SRGBColorSpace;
  badgeCache.set(key, tex);
  return tex;
}

/**
 * Generates an expressive high-res Anime Chibi face texture with big sparkling eyes,
 * rosy cheeks, distinct eyebrows/expression per role, and optional Samurai Menpo or royal beard.
 */
function getChibiFaceTexture(
  skinHex: number,
  hasMenpo: boolean,
  hasBeard: boolean,
  isFemale: boolean,
  isMystic: boolean
): THREE.CanvasTexture {
  const key = `${skinHex}_${hasMenpo}_${hasBeard}_${isFemale}_${isMystic}`;
  const cached = faceCache.get(key);
  if (cached) return cached;

  const cvs = document.createElement('canvas');
  cvs.width = 512;
  cvs.height = 256;
  const ctx = cvs.getContext('2d')!;

  const baseColor = `#${skinHex.toString(16).padStart(6, '0')}`;
  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, 512, 256);

  const cx = 256;
  const cy = 136;

  // Soft rosy blush cheeks
  ctx.fillStyle = isFemale ? 'rgba(244, 63, 94, 0.42)' : 'rgba(244, 63, 94, 0.30)';
  ctx.beginPath();
  ctx.ellipse(cx - 56, cy + 20, 22, 12, 0, 0, Math.PI * 2);
  ctx.ellipse(cx + 56, cy + 20, 22, 12, 0, 0, Math.PI * 2);
  ctx.fill();

  // Expressive Chibi Eyebrows
  ctx.strokeStyle = '#241812';
  ctx.lineWidth = isFemale ? 5 : 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  if (isFemale) {
    ctx.moveTo(cx - 58, cy - 38);
    ctx.quadraticCurveTo(cx - 38, cy - 50, cx - 18, cy - 36);
    ctx.moveTo(cx + 58, cy - 38);
    ctx.quadraticCurveTo(cx + 38, cy - 50, cx + 18, cy - 36);
  } else {
    ctx.moveTo(cx - 60, cy - 42);
    ctx.lineTo(cx - 18, cy - 30);
    ctx.moveTo(cx + 60, cy - 42);
    ctx.lineTo(cx + 18, cy - 30);
  }
  ctx.stroke();

  // Big Sparkling Anime Chibi Eyes
  const irisGlow = isFemale ? '#ec4899' : isMystic ? '#06b6d4' : '#3b82f6';
  for (const side of [-1, 1]) {
    const ex = cx + side * 38;
    const ey = cy - 4;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(ex, ey, 21, 25, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#18181b';
    ctx.beginPath();
    ctx.ellipse(ex, ey + 2, 15.5, 19.5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = irisGlow;
    ctx.beginPath();
    ctx.ellipse(ex, ey + 10, 10, 7.5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ex - 6, ey - 8, 6.8, 0, Math.PI * 2);
    ctx.arc(ex + 6, ey + 8, 3.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = isFemale ? 6.5 : 5;
    ctx.beginPath();
    ctx.arc(ex, ey, 22, Math.PI * 1.08, Math.PI * 1.92);
    ctx.stroke();
  }

  if (hasMenpo) {
    ctx.fillStyle = '#1e2430';
    ctx.beginPath();
    ctx.moveTo(cx - 58, cy + 16);
    ctx.lineTo(cx + 58, cy + 16);
    ctx.lineTo(cx + 46, cy + 72);
    ctx.lineTo(cx, cy + 84);
    ctx.lineTo(cx - 46, cy + 72);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#f5c542';
    ctx.lineWidth = 5;
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.moveTo(cx - 28, cy + 48);
    ctx.lineTo(cx - 20, cy + 32);
    ctx.lineTo(cx - 12, cy + 48);
    ctx.moveTo(cx + 12, cy + 48);
    ctx.lineTo(cx + 20, cy + 32);
    ctx.lineTo(cx + 28, cy + 48);
    ctx.fill();
  } else {
    ctx.strokeStyle = isFemale ? '#db2777' : '#7c2d12';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.arc(cx, cy + 28, 13, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();

    if (hasBeard) {
      ctx.fillStyle = '#3b2618';
      ctx.beginPath();
      ctx.moveTo(cx - 48, cy + 34);
      ctx.quadraticCurveTo(cx, cy + 96, cx + 48, cy + 34);
      ctx.quadraticCurveTo(cx, cy + 60, cx - 48, cy + 34);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(cvs);
  tex.colorSpace = THREE.SRGBColorSpace;
  faceCache.set(key, tex);
  return tex;
}

/**
 * Builds unmistakably distinct 3D Chibi Chess Pieces:
 * - KING (k): Tallest + 2-tier Royal Pedestal + Giant Golden Cross Crown + Glowing Greatsword + Broad Royal Cape
 * - QUEEN (q): Elegant Flared Battle Gown + Long Flowing Hair + 5-Point Starburst Tiara + Glowing Crystal Halberd/Scepter
 * - ROOK (r): Chunky Armored Siege Fortress WITH Twin Brass Cannons + Battlements + Waving Banner
 * - BISHOP (b): Mystic Scholar Robe + Extra-Tall Pointed Mitre Hat + Towering Glowing Crystal Orb Staff
 * - KNIGHT (n): Large Plump Armored Chibi Warhorse (Rearing Silhouette) + Jousting Lance with Pennant Flag
 * - PAWN (p): Compact Cute Mini Foot-Soldier (No Cape) + Chunky Front Shield + Short Spear
 */
export function buildChibiPiece(type: PieceType, color: PieceColor, empireKey: EmpireKey): THREE.Group {
  const emp = EMPIRES[empireKey];
  const root = new THREE.Group();

  const isKing = type === 'k';
  const isQueen = type === 'q';
  const isRook = type === 'r';
  const isBishop = type === 'b';
  const isKnight = type === 'n';
  const isPawn = type === 'p';

  // Role-tiered Pedestal (King & Queen stand on taller royal bases, Pawns on compact bases)
  const pedHeight = isKing ? 0.22 : isQueen ? 0.18 : isPawn ? 0.1 : 0.14;
  const pedRadius = isKing ? 0.5 : isRook ? 0.5 : isPawn ? 0.4 : 0.46;

  const pedMat = new THREE.MeshStandardMaterial({
    color: color === 'w' ? 0xf8eed9 : 0x181f2e,
    roughness: 0.26,
    metalness: 0.58,
  });
  const ped = new THREE.Mesh(
    new THREE.CylinderGeometry(pedRadius * 0.92, pedRadius, pedHeight, 32),
    pedMat
  );
  ped.position.y = pedHeight / 2;
  ped.castShadow = true;
  ped.receiveShadow = true;
  root.add(ped);

  // Role-colored glowing rim ring for instant role + side readability
  const roleRingColor = isKing
    ? 0xfacc15
    : isQueen
      ? 0xf472b6
      : isBishop
        ? 0x38bdf8
        : isKnight
          ? 0x4ade80
          : isRook
            ? 0xfb923c
            : color === 'w'
              ? emp.goldColor
              : 0xef4444;

  const baseRing = new THREE.Mesh(
    new THREE.TorusGeometry(pedRadius * 0.94, isKing ? 0.04 : 0.03, 14, 36),
    new THREE.MeshStandardMaterial({
      color: roleRingColor,
      emissive: roleRingColor,
      emissiveIntensity: isKing || isQueen ? 0.32 : 0.16,
      roughness: 0.2,
      metalness: 0.85,
    })
  );
  baseRing.rotation.x = Math.PI / 2;
  baseRing.position.y = pedHeight;
  root.add(baseRing);

  // Front & Back Role Medallion Badges on Pedestal so BOTH players immediately read piece rank!
  const badgeTex = getRoleBadgeTexture(type, color);
  const badgeMat = new THREE.MeshBasicMaterial({
    map: badgeTex,
    transparent: true,
    side: THREE.DoubleSide,
  });
  for (const dir of [1, -1]) {
    const badge = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.28), badgeMat);
    badge.position.set(0, pedHeight + 0.06, dir * (pedRadius * 0.96));
    badge.rotation.x = dir * -0.45;
    if (dir < 0) badge.rotation.y = Math.PI;
    root.add(badge);
  }

  // Stylized PBR Materials
  const primaryMat = new THREE.MeshStandardMaterial({
    color: emp.primaryColor,
    bumpMap: armorBumpTex,
    bumpScale: 0.012,
    roughness: 0.34,
    metalness: 0.35,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: emp.secondaryColor,
    bumpMap: armorBumpTex,
    bumpScale: 0.016,
    roughness: 0.24,
    metalness: 0.78,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: emp.goldColor,
    roughness: 0.18,
    metalness: 0.92,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: emp.accentColor,
    roughness: 0.28,
    metalness: 0.55,
  });
  const leatherMat = new THREE.MeshStandardMaterial({
    color: 0x4a2f1e,
    roughness: 0.62,
    metalness: 0.1,
  });
  const glowGoldMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.65,
    roughness: 0.18,
    metalness: 0.8,
  });
  const glowCyanMat = new THREE.MeshStandardMaterial({
    color: 0x7dd3fc,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.85,
    roughness: 0.12,
    metalness: 0.3,
  });
  const glowPinkMat = new THREE.MeshStandardMaterial({
    color: 0xf9a8d4,
    emissive: 0xec4899,
    emissiveIntensity: 0.72,
    roughness: 0.15,
    metalness: 0.4,
  });

  const warriorRoot = new THREE.Group();
  warriorRoot.position.y = pedHeight;
  root.add(warriorRoot);

  // ==================== ROOK (XE / PHÁO ĐÀI): FORTRESS + TWIN CANNONS ====================
  if (isRook) {
    const stoneBody = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.42, 0.76, 12), steelMat);
    stoneBody.position.y = 0.38;
    stoneBody.castShadow = true;
    warriorRoot.add(stoneBody);

    // Armored Front Fortress Gate
    const gate = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.34, 0.12), leatherMat);
    gate.position.set(0, 0.18, 0.35);
    warriorRoot.add(gate);

    const gateArch = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.03, 8, 16, Math.PI), goldMat);
    gateArch.position.set(0, 0.34, 0.39);
    warriorRoot.add(gateArch);

    // Empire Roof or Classic Battlement Crown
    if (empireKey === 'japan' || empireKey === 'china') {
      const pagodaTier = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.24, 0.56), primaryMat);
      pagodaTier.position.y = 0.82;
      pagodaTier.castShadow = true;
      warriorRoot.add(pagodaTier);

      const roof = new THREE.Mesh(
        new THREE.ConeGeometry(0.58, 0.28, 4),
        empireKey === 'china' ? goldMat : primaryMat
      );
      roof.position.y = 1.06;
      roof.rotation.y = Math.PI / 4;
      roof.castShadow = true;
      warriorRoot.add(roof);
    } else {
      const battlementRing = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.37, 0.22, 16), goldMat);
      battlementRing.position.y = 0.85;
      warriorRoot.add(battlementRing);

      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2;
        const merlon = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.17, 0.14), primaryMat);
        merlon.position.set(Math.cos(ang) * 0.33, 1.04, Math.sin(ang) * 0.33);
        merlon.castShadow = true;
        warriorRoot.add(merlon);
      }
    }

    // Twin Cute Siege Cannons protruding forward — unmistakably heavy Rook / Pháo Đài!
    const cannons = new THREE.Group();
    cannons.position.set(0, 0.62, 0.26);
    warriorRoot.add(cannons);

    const cannonMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.25,
      metalness: 0.9,
    });
    for (const cx of [-0.18, 0.18]) {
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.082, 0.42, 12), cannonMat);
      barrel.rotation.x = Math.PI / 2 - 0.12;
      barrel.position.set(cx, 0, 0.16);
      barrel.castShadow = true;
      cannons.add(barrel);

      const muzzle = new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.018, 8, 14), goldMat);
      muzzle.position.set(cx, 0.025, 0.36);
      cannons.add(muzzle);
    }

    // Tall Waving Fortress Banner Flag
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.56, 8), goldMat);
    pole.position.set(0, 1.32, 0);
    warriorRoot.add(pole);

    const flagMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 0.18, 0.025),
      new THREE.MeshStandardMaterial({ color: emp.primaryColor, roughness: 0.35 })
    );
    flagMesh.position.set(0.18, 1.48, 0);
    warriorRoot.add(flagMesh);

    root.userData = {
      r: 0,
      c: 0,
      type,
      color,
      empireKey,
      phaseOffset: Math.random() * Math.PI * 2,
      joints: { warriorRoot, flag: flagMesh, cannons, baseRing },
    } satisfies PieceUserData;
    return root;
  }

  // ==================== CLEAR SIZE HIERARCHY BY PIECE ROLE ====================
  const scaleFactor = isKing ? 1.24 : isQueen ? 1.14 : isBishop ? 1.06 : isKnight ? 1.05 : 0.78;
  warriorRoot.scale.setScalar(scaleFactor);

  // ==================== KNIGHT (MÃ): LARGE ARMORED CHIBI WARHORSE + LANCE ====================
  let horseGroup: THREE.Group | undefined;
  let horseLegs: THREE.Group[] | undefined;
  if (isKnight) {
    horseGroup = new THREE.Group();
    warriorRoot.add(horseGroup);

    const horseMat = new THREE.MeshStandardMaterial({
      color: color === 'w' ? 0xf8fafc : 0x3b2217,
      roughness: 0.44,
      metalness: 0.06,
    });

    // Full Plump Warhorse Body
    const hBody = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.42, 10, 18), horseMat);
    hBody.rotation.x = Math.PI / 2;
    hBody.position.set(0, 0.44, -0.02);
    hBody.castShadow = true;
    horseGroup.add(hBody);

    // Armored Empire Barding Blanket + Gold Trim
    const barding = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.28, 0.5), primaryMat);
    barding.position.set(0, 0.42, -0.02);
    barding.castShadow = true;
    horseGroup.add(barding);

    const bardingTrim = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.05, 0.52), goldMat);
    bardingTrim.position.set(0, 0.29, -0.02);
    horseGroup.add(bardingTrim);

    // Proud Curved Horse Neck + Expressive Horse Head + Pointed Ears!
    const hNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 0.36, 12), horseMat);
    hNeck.position.set(0, 0.64, 0.22);
    hNeck.rotation.x = 0.35;
    hNeck.castShadow = true;
    horseGroup.add(hNeck);

    const hHead = new THREE.Group();
    hHead.position.set(0, 0.78, 0.36);
    horseGroup.add(hHead);

    const snout = new THREE.Mesh(new THREE.CapsuleGeometry(0.115, 0.2, 8, 14), horseMat);
    snout.rotation.x = Math.PI / 2.4;
    snout.castShadow = true;
    hHead.add(snout);

    // Armored Chanfron (Horse Faceplate)
    const chanfron = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.06, 0.26), goldMat);
    chanfron.position.set(0, 0.08, 0.05);
    chanfron.rotation.x = 0.22;
    hHead.add(chanfron);

    // Pointed Cute Horse Ears!
    for (const ex of [-0.075, 0.075]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.14, 8), horseMat);
      ear.position.set(ex, 0.16, -0.04);
      ear.rotation.z = ex > 0 ? -0.25 : 0.25;
      hHead.add(ear);
    }

    // Sparkling Horse Eyes
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });
    for (const sx of [-0.1, 0.1]) {
      const hEye = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 10), eyeMat);
      hEye.position.set(sx, 0.05, 0.07);
      hHead.add(hEye);
    }

    // Flowing Golden Mane + Tail
    const mane = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.34, 0.14), goldMat);
    mane.position.set(0, 0.64, 0.1);
    mane.rotation.x = 0.3;
    horseGroup.add(mane);

    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.36, 10), goldMat);
    tail.position.set(0, 0.38, -0.36);
    tail.rotation.x = -0.6;
    horseGroup.add(tail);

    // 4 Articulated Galloping Legs
    horseLegs = [];
    const offsets: Array<[number, number]> = [
      [-0.15, 0.22],
      [0.15, 0.22],
      [-0.15, -0.22],
      [0.15, -0.22],
    ];
    for (const [lx, lz] of offsets) {
      const legPivot = new THREE.Group();
      legPivot.position.set(lx, 0.32, lz);
      const legMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.045, 0.32, 10), horseMat);
      legMesh.position.y = -0.16;
      legMesh.castShadow = true;
      legPivot.add(legMesh);

      const hoof = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.058, 0.07, 10), leatherMat);
      hoof.position.y = -0.3;
      legPivot.add(hoof);

      horseGroup.add(legPivot);
      horseLegs.push(legPivot);
    }
  }

  // ==================== WARRIOR HIPS & LEGS ====================
  const hips = new THREE.Group();
  hips.position.y = isKnight ? 0.64 : 0.26;
  if (isKnight) {
    hips.scale.setScalar(0.76); // Compact cute Chibi rider sitting high on the warhorse!
    hips.position.z = -0.04;
  }
  warriorRoot.add(hips);

  const buildChibiLeg = (sideX: number): THREE.Group => {
    const leg = new THREE.Group();
    leg.position.set(sideX, 0, 0);
    hips.add(leg);

    const boot = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.11, 8, 12), leatherMat);
    boot.position.set(0, -0.14, 0.02);
    boot.castShadow = true;
    leg.add(boot);

    if (isKnight) {
      leg.rotation.z = sideX > 0 ? -0.6 : 0.6;
      leg.rotation.x = -0.22;
    }
    return leg;
  };
  const leftLeg = buildChibiLeg(-0.11);
  const rightLeg = buildChibiLeg(0.11);

  // ==================== DISTINCT ROLE TORSO SILHOUETTES ====================
  const torso = new THREE.Group();
  torso.position.y = 0.02;
  hips.add(torso);

  let cape: THREE.Mesh | undefined;

  if (isQueen) {
    // Elegant Flared Royal Battle Gown / Skirt Silhouette!
    const gown = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.34, 0.48, 20), primaryMat);
    gown.position.y = 0.12;
    gown.castShadow = true;
    torso.add(gown);

    const goldHem = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.032, 10, 24), goldMat);
    goldHem.rotation.x = Math.PI / 2;
    goldHem.position.y = -0.08;
    torso.add(goldHem);

    const bodice = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.14, 0.22, 16), goldMat);
    bodice.position.y = 0.28;
    torso.add(bodice);

    // Flowing Royal Silk Ribbon Cape
    cape = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.44, 0.025), glowPinkMat);
    cape.position.set(0, 0.16, -0.2);
    cape.rotation.x = 0.24;
    torso.add(cape);
  } else if (isBishop) {
    // Tall Mystic Scholar / Cleric Robe + Ornate Shoulder Mantle (NO soldier plate!)
    const robe = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.28, 0.46, 18), accentMat);
    robe.position.y = 0.14;
    robe.castShadow = true;
    torso.add(robe);

    // Vertical Gold Stole down center of robe
    const stole = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.46, 0.06), goldMat);
    stole.position.set(0, 0.14, 0.2);
    torso.add(stole);

    // Wide Mystic Shoulder Collar
    const mantle = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.3, 0.12, 18), primaryMat);
    mantle.position.y = 0.34;
    torso.add(mantle);

    cape = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.42, 0.025), primaryMat);
    cape.position.set(0, 0.14, -0.2);
    cape.rotation.x = 0.15;
    torso.add(cape);
  } else if (isKing) {
    // Broad Majestic Royal Armor + Fur Collar + Grand Cape!
    const royalBody = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.27, 0.4, 18), primaryMat);
    royalBody.position.y = 0.2;
    royalBody.castShadow = true;
    torso.add(royalBody);

    const royalPlate = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.21, 0.24, 16), goldMat);
    royalPlate.position.set(0, 0.24, 0.02);
    torso.add(royalPlate);

    // White Royal Fur Mantle around shoulders
    const furMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.85 });
    const furCollar = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.065, 10, 20), furMat);
    furCollar.rotation.x = Math.PI / 2;
    furCollar.position.y = 0.36;
    torso.add(furCollar);

    cape = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.48, 0.03), primaryMat);
    cape.position.set(0, 0.16, -0.22);
    cape.rotation.x = 0.2;
    cape.castShadow = true;
    torso.add(cape);
  } else {
    // Pawn & Knight Rider: Compact Soldier Tunic & Breastplate (NO cape for Pawn!)
    const bodyMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.32, 16), primaryMat);
    bodyMesh.position.y = 0.17;
    bodyMesh.castShadow = true;
    torso.add(bodyMesh);

    const chestPlate = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.17, 0.18, 16), steelMat);
    chestPlate.position.set(0, 0.2, 0.02);
    torso.add(chestPlate);

    const belt = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.03, 10, 20), goldMat);
    belt.rotation.x = Math.PI / 2;
    belt.position.y = 0.09;
    torso.add(belt);

    if (isKnight) {
      cape = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.36, 0.025), primaryMat);
      cape.position.set(0, 0.16, -0.19);
      cape.rotation.x = 0.3;
      torso.add(cape);
    }
  }

  // ==================== OVERSIZED ADORABLE CHIBI HEAD ====================
  const head = new THREE.Group();
  head.position.y = isKing ? 0.42 : 0.38;
  torso.add(head);

  const hasMenpo = empireKey === 'japan' && (isKing || isKnight);
  const hasBeard = !isQueen && !hasMenpo && isKing;
  const faceTex = getChibiFaceTexture(emp.skinTone, hasMenpo, hasBeard, isQueen, isBishop);

  const headMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.255, 28, 24),
    new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.4, metalness: 0.02 })
  );
  headMesh.position.y = 0.22;
  headMesh.rotation.y = -Math.PI / 2;
  headMesh.castShadow = true;
  head.add(headMesh);

  // ==================== ICONIC ROLE + EMPIRE HEADGEAR ====================
  const helmGroup = new THREE.Group();
  helmGroup.position.y = 0.25;
  head.add(helmGroup);

  if (isKing) {
    // UNMISTAKABLE KING: Giant Glowing Imperial Crown + Tall Royal Cross / Halo!
    const crownBand = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.21, 0.16, 16), goldMat);
    crownBand.position.y = 0.22;
    helmGroup.add(crownBand);

    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.14, 6), goldMat);
      spike.position.set(Math.cos(ang) * 0.2, 0.34, Math.sin(ang) * 0.2);
      helmGroup.add(spike);
    }

    // Iconic Tall Chess King Cross Finial on Top!
    const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.28, 0.07), glowGoldMat);
    crossV.position.y = 0.46;
    helmGroup.add(crossV);
    const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.07, 0.07), glowGoldMat);
    crossH.position.y = 0.5;
    helmGroup.add(crossH);

    // Empire signature accent on King crown
    if (empireKey === 'japan') {
      const horns = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.032, 10, 24, Math.PI), goldMat);
      horns.rotation.z = Math.PI;
      horns.position.set(0, 0.28, 0.18);
      helmGroup.add(horns);
    } else if (empireKey === 'china') {
      const board = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.04, 0.46), primaryMat);
      board.position.y = 0.28;
      helmGroup.add(board);
    } else if (empireKey === 'egypt') {
      const turban = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.075, 10, 20), primaryMat);
      turban.rotation.x = Math.PI / 2;
      turban.position.y = 0.15;
      helmGroup.add(turban);
    }
  } else if (isQueen) {
    // UNMISTAKABLE QUEEN: Flowing Anime Hair + 5-Spiked Starburst Crown + Glowing Ruby Gem!
    const hairMat = new THREE.MeshStandardMaterial({
      color: empireKey === 'england' ? 0xf59e0b : empireKey === 'egypt' ? 0x1c1917 : 0x1e1b4b,
      roughness: 0.45,
    });
    const hairBack = new THREE.Mesh(new THREE.SphereGeometry(0.265, 20, 16, 0, Math.PI * 2, 0, Math.PI * 0.65), hairMat);
    hairBack.position.set(0, 0.02, -0.04);
    helmGroup.add(hairBack);

    // Cute Twin Flowing Side Hair Locks
    for (const hx of [-0.21, 0.21]) {
      const lock = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.24, 6, 10), hairMat);
      lock.position.set(hx, -0.14, -0.06);
      helmGroup.add(lock);
    }

    const tiara = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.032, 10, 24), goldMat);
    tiara.rotation.x = Math.PI / 2;
    tiara.position.y = 0.21;
    helmGroup.add(tiara);

    for (let i = 0; i < 5; i++) {
      const ang = -Math.PI * 0.45 + (i / 4) * Math.PI * 0.9;
      const point = new THREE.Mesh(new THREE.ConeGeometry(0.045, i === 2 ? 0.22 : 0.14, 6), goldMat);
      point.position.set(Math.sin(ang) * 0.19, 0.3 + (i === 2 ? 0.03 : 0), Math.cos(ang) * 0.19);
      helmGroup.add(point);
    }

    // Glowing Pink/Ruby Crown Jewel Orb
    const jewel = new THREE.Mesh(new THREE.OctahedronGeometry(0.085, 0), glowPinkMat);
    jewel.position.set(0, 0.42, 0.06);
    helmGroup.add(jewel);
  } else if (isBishop) {
    // UNMISTAKABLE BISHOP (TƯỢNG): Extra-Tall Iconic Pointed Mitre / Mystic Hat!
    const mitreBase = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.045, 10, 22), goldMat);
    mitreBase.rotation.x = Math.PI / 2;
    mitreBase.position.y = 0.15;
    helmGroup.add(mitreBase);

    const mitreTall = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.46, 12), primaryMat);
    mitreTall.position.y = 0.38;
    mitreTall.castShadow = true;
    helmGroup.add(mitreTall);

    // Classic Bishop Slit + Glowing Cyan Tip Crystal
    const mitreStripe = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.34, 0.28), goldMat);
    mitreStripe.position.set(0, 0.33, 0.04);
    helmGroup.add(mitreStripe);

    const hatOrb = new THREE.Mesh(new THREE.SphereGeometry(0.075, 14, 14), glowCyanMat);
    hatOrb.position.y = 0.63;
    helmGroup.add(hatOrb);
  } else if (isKnight) {
    // Knight Rider Helmet with High Flowing Plume
    const helm = new THREE.Mesh(
      new THREE.SphereGeometry(0.27, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.58),
      steelMat
    );
    helmGroup.add(helm);

    const plume = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.22, 0.38), primaryMat);
    plume.position.set(0, 0.3, -0.02);
    helmGroup.add(plume);

    if (empireKey === 'japan') {
      const horns = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.028, 10, 22, Math.PI), goldMat);
      horns.rotation.z = Math.PI;
      horns.position.set(0, 0.25, 0.14);
      helmGroup.add(horns);
    }
  } else {
    // PAWN (TỐT): Simple Cute Round Foot-Soldier Cap / Conical Jingasa
    if (empireKey === 'japan' || empireKey === 'china') {
      const jingasa = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.18, 18), leatherMat);
      jingasa.position.y = 0.2;
      helmGroup.add(jingasa);
    } else if (empireKey === 'egypt') {
      const turban = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.075, 10, 20), primaryMat);
      turban.rotation.x = Math.PI / 2;
      turban.position.y = 0.17;
      helmGroup.add(turban);
    } else {
      const cap = new THREE.Mesh(
        new THREE.SphereGeometry(0.265, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.54),
        steelMat
      );
      cap.position.y = 0.04;
      helmGroup.add(cap);
    }
  }

  // ==================== ARMS + UNMISTAKABLE SIGNATURE WEAPONS ====================
  let weaponPivot: THREE.Group | undefined;
  let magicOrb: THREE.Mesh | undefined;

  const buildChibiArm = (sideX: number, isWeaponArm: boolean): THREE.Group => {
    const arm = new THREE.Group();
    arm.position.set(sideX, 0.29, 0);
    torso.add(arm);

    const pauldron = new THREE.Mesh(
      new THREE.SphereGeometry(isKing ? 0.12 : 0.09, 12, 10),
      isKing || isQueen ? goldMat : steelMat
    );
    arm.add(pauldron);

    const sleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.14, 8, 10), steelMat);
    sleeve.position.y = -0.11;
    arm.add(sleeve);

    const glove = new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 10), leatherMat);
    glove.position.y = -0.21;
    arm.add(glove);

    if (isWeaponArm) {
      const weapon = new THREE.Group();
      weapon.position.set(0, -0.21, 0.05);
      arm.add(weapon);
      weaponPivot = weapon;

      if (isKing) {
        // MASSIVE GLOWING GOLDEN IMPERIAL GREATSWORD
        const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.24, 8), leatherMat);
        hilt.rotation.x = Math.PI / 2;
        weapon.add(hilt);

        const guard = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.055, 0.06), goldMat);
        guard.position.z = 0.1;
        weapon.add(guard);

        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.03, 0.92), glowGoldMat);
        blade.position.z = 0.56;
        blade.castShadow = true;
        weapon.add(blade);

        const tip = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.18, 4), glowGoldMat);
        tip.rotation.x = Math.PI / 2;
        tip.position.z = 1.08;
        weapon.add(tip);
        arm.rotation.x = -0.75;
      } else if (isQueen) {
        // ROYAL STARBURST SCEPTER / CRYSTAL HALBERD (Glowing Pink/Gold!)
        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 1.18, 10), goldMat);
        shaft.rotation.x = Math.PI / 2;
        shaft.position.z = 0.34;
        weapon.add(shaft);

        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.025, 10, 20), goldMat);
        ring.position.z = 0.96;
        weapon.add(ring);

        const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), glowPinkMat);
        crystal.position.z = 0.96;
        weapon.add(crystal);
        magicOrb = crystal;
        arm.rotation.x = -0.85;
      } else if (isBishop) {
        // TOWERING GLOWING ARCANE CRYSTAL STAFF (Held Upright & Glowing Cyan!)
        const staff = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 1.38, 10), goldMat);
        staff.position.set(0, 0.42, 0.12);
        weapon.add(staff);

        const cradle = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.024, 10, 20, Math.PI * 1.4), goldMat);
        cradle.position.set(0, 1.15, 0.12);
        cradle.rotation.z = Math.PI * 0.8;
        weapon.add(cradle);

        const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.115, 1), glowCyanMat);
        orb.position.set(0, 1.17, 0.12);
        weapon.add(orb);
        magicOrb = orb;
        arm.rotation.x = -0.35;
      } else if (isKnight) {
        // LONG JOUSTING LANCE WITH TRIANGULAR EMPIRE PENNANT FLAG!
        const lance = new THREE.Mesh(new THREE.ConeGeometry(0.06, 1.55, 10), goldMat);
        lance.rotation.x = Math.PI / 2;
        lance.position.z = 0.65;
        lance.castShadow = true;
        weapon.add(lance);

        const pennant = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.22, 0.34), primaryMat);
        pennant.position.set(0, -0.1, 0.92);
        weapon.add(pennant);
        arm.rotation.x = -0.5;
      } else {
        // PAWN: Compact Short Spear
        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.84, 8), leatherMat);
        shaft.rotation.x = Math.PI / 2;
        shaft.position.z = 0.24;
        weapon.add(shaft);

        const tip = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.2, 6), steelMat);
        tip.rotation.x = Math.PI / 2;
        tip.position.z = 0.72;
        weapon.add(tip);
        arm.rotation.x = -0.55;
      }
    } else if (isPawn || isKnight) {
      // Chunky Front Shield for Pawns & Knights
      const shield = new THREE.Mesh(
        new THREE.CylinderGeometry(isPawn ? 0.25 : 0.2, isPawn ? 0.25 : 0.2, 0.05, 16),
        primaryMat
      );
      shield.rotation.z = Math.PI / 2;
      shield.position.set(-0.08, -0.18, 0.12);
      arm.add(shield);

      const rim = new THREE.Mesh(new THREE.TorusGeometry(isPawn ? 0.25 : 0.2, 0.022, 8, 18), goldMat);
      rim.rotation.y = Math.PI / 2;
      rim.position.set(-0.1, -0.18, 0.12);
      arm.add(rim);

      const boss = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 10), goldMat);
      boss.position.set(-0.11, -0.18, 0.12);
      arm.add(boss);
      arm.rotation.x = -0.45;
    }

    return arm;
  };

  const rightArm = buildChibiArm(0.25, true);
  const leftArm = buildChibiArm(-0.25, false);

  root.userData = {
    r: 0,
    c: 0,
    type,
    color,
    empireKey,
    phaseOffset: Math.random() * Math.PI * 2,
    joints: {
      warriorRoot,
      hips,
      torso,
      head,
      cape,
      horseGroup,
      horseLegs,
      leftLeg,
      rightLeg,
      leftArm,
      rightArm,
      weaponPivot,
      magicOrb,
      baseRing,
    },
  } satisfies PieceUserData;

  return root;
}

/**
 * Default skin: classic turned-wood Staunton style 3D chess pieces.
 */
export function buildClassicChessPiece(type: PieceType, color: PieceColor): THREE.Group {
  const root = new THREE.Group();
  const isWhite = color === 'w';

  const bodyMat = new THREE.MeshStandardMaterial({
    color: isWhite ? 0xf6ead4 : 0x1e2433,
    roughness: 0.3,
    metalness: isWhite ? 0.08 : 0.35,
  });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xe2b740, roughness: 0.2, metalness: 0.9 });

  const pedHeight = 0.12;
  const pedRadius = 0.46;
  const ped = new THREE.Mesh(new THREE.CylinderGeometry(pedRadius * 0.92, pedRadius, pedHeight, 32), bodyMat);
  ped.position.y = pedHeight / 2;
  ped.castShadow = true;
  ped.receiveShadow = true;
  root.add(ped);

  const baseRing = new THREE.Mesh(
    new THREE.TorusGeometry(pedRadius * 0.94, 0.028, 12, 36),
    new THREE.MeshStandardMaterial({
      color: isWhite ? 0xf59e0b : 0xef4444,
      emissive: isWhite ? 0x7c4a03 : 0x7f1d1d,
      emissiveIntensity: 0.3,
      roughness: 0.2,
      metalness: 0.85,
    })
  );
  baseRing.rotation.x = Math.PI / 2;
  baseRing.position.y = pedHeight;
  root.add(baseRing);

  const badgeMat = new THREE.MeshBasicMaterial({
    map: getRoleBadgeTexture(type, color),
    transparent: true,
    side: THREE.DoubleSide,
  });
  for (const dir of [1, -1]) {
    const badge = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.26), badgeMat);
    badge.position.set(0, pedHeight + 0.06, dir * (pedRadius * 0.96));
    badge.rotation.x = dir * -0.42;
    if (dir < 0) badge.rotation.y = Math.PI;
    root.add(badge);
  }

  const warriorRoot = new THREE.Group();
  warriorRoot.position.y = pedHeight;
  root.add(warriorRoot);

  const lathe = (pts: Array<[number, number]>): THREE.Mesh => {
    const m = new THREE.Mesh(
      new THREE.LatheGeometry(
        pts.map(([x, y]) => new THREE.Vector2(x, y)),
        28
      ),
      bodyMat
    );
    m.castShadow = true;
    warriorRoot.add(m);
    return m;
  };
  const ball = (r: number, y: number, mat: THREE.Material = bodyMat, sy = 1): THREE.Mesh => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 16), mat);
    m.position.y = y;
    m.scale.y = sy;
    m.castShadow = true;
    warriorRoot.add(m);
    return m;
  };
  const ring = (R: number, tube: number, y: number): THREE.Mesh => {
    const m = new THREE.Mesh(new THREE.TorusGeometry(R, tube, 10, 28), goldMat);
    m.rotation.x = Math.PI / 2;
    m.position.y = y;
    warriorRoot.add(m);
    return m;
  };

  if (type === 'p') {
    lathe([[0.001, 0], [0.3, 0], [0.3, 0.05], [0.2, 0.1], [0.12, 0.32], [0.2, 0.38], [0.12, 0.42]]);
    ball(0.16, 0.56);
  } else if (type === 'r') {
    lathe([[0.001, 0], [0.34, 0], [0.34, 0.06], [0.24, 0.12], [0.2, 0.62], [0.3, 0.7], [0.3, 0.86], [0.001, 0.86]]);
    ring(0.25, 0.025, 0.68);
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const merlon = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 0.12), bodyMat);
      merlon.position.set(Math.cos(ang) * 0.24, 0.93, Math.sin(ang) * 0.24);
      merlon.castShadow = true;
      warriorRoot.add(merlon);
    }
  } else if (type === 'n') {
    lathe([[0.001, 0], [0.34, 0], [0.34, 0.06], [0.24, 0.12], [0.2, 0.3], [0.001, 0.3]]);
    const neck = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.42, 8, 14), bodyMat);
    neck.position.set(0, 0.56, 0.03);
    neck.rotation.x = -0.35;
    neck.castShadow = true;
    warriorRoot.add(neck);
    const snout = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.2, 8, 12), bodyMat);
    snout.position.set(0, 0.8, 0.24);
    snout.rotation.x = Math.PI / 2.2;
    snout.castShadow = true;
    warriorRoot.add(snout);
    for (const ex of [-0.06, 0.06]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.12, 8), bodyMat);
      ear.position.set(ex, 0.98, 0.0);
      warriorRoot.add(ear);
    }
    const mane = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.38, 0.1), goldMat);
    mane.position.set(0, 0.68, -0.1);
    mane.rotation.x = -0.35;
    warriorRoot.add(mane);
  } else if (type === 'b') {
    lathe([[0.001, 0], [0.32, 0], [0.32, 0.06], [0.22, 0.12], [0.13, 0.5], [0.2, 0.56], [0.13, 0.62]]);
    ring(0.17, 0.022, 0.6);
    ball(0.17, 0.8, bodyMat, 1.5);
    ball(0.06, 1.08, goldMat);
  } else if (type === 'q') {
    lathe([[0.001, 0], [0.34, 0], [0.34, 0.06], [0.24, 0.12], [0.14, 0.6], [0.24, 0.68], [0.2, 0.78], [0.001, 0.78]]);
    ball(0.17, 0.88);
    ring(0.2, 0.026, 0.94);
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 10), goldMat);
      pearl.position.set(Math.cos(ang) * 0.2, 1.0, Math.sin(ang) * 0.2);
      warriorRoot.add(pearl);
    }
    ball(0.075, 1.1, goldMat);
  } else {
    lathe([[0.001, 0], [0.36, 0], [0.36, 0.06], [0.26, 0.12], [0.15, 0.7], [0.26, 0.78], [0.22, 0.9], [0.001, 0.9]]);
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.17, 0.16, 20), goldMat);
    crown.position.y = 0.98;
    crown.castShadow = true;
    warriorRoot.add(crown);
    const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.3, 0.07), goldMat);
    crossV.position.y = 1.22;
    warriorRoot.add(crossV);
    const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.07, 0.07), goldMat);
    crossH.position.y = 1.27;
    warriorRoot.add(crossH);
  }

  root.userData = {
    r: 0,
    c: 0,
    type,
    color,
    empireKey: 'japan',
    phaseOffset: Math.random() * Math.PI * 2,
    isClassic: true,
    joints: { warriorRoot, baseRing },
  } satisfies PieceUserData;

  return root;
}

export function buildPieceForSkin(type: PieceType, color: PieceColor, skin: ChessSkinId): THREE.Group {
  return skin === 'classic' ? buildClassicChessPiece(type, color) : buildChibiPiece(type, color, skin);
}
