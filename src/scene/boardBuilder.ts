import * as THREE from 'three';

export const BOARD_SQ = 1.22;

export interface BoardVisuals {
  group: THREE.Group;
  squareMeshes: THREE.Mesh[][];
  highlightMeshes: THREE.Mesh[][];
  lastMoveMeshes: THREE.Mesh[][];
  checkHalo: THREE.Mesh;
  hintFromHalo: THREE.Mesh;
  hintToHalo: THREE.Mesh;
}

function createMarbleTexture(baseHex: string, veinHex: string): THREE.CanvasTexture {
  const cvs = document.createElement('canvas');
  cvs.width = 256;
  cvs.height = 256;
  const ctx = cvs.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  // Soft painterly marble grain
  const grad = ctx.createRadialGradient(128, 128, 16, 128, 128, 170);
  grad.addColorStop(0, 'rgba(255,255,255,0.12)');
  grad.addColorStop(1, 'rgba(0,0,0,0.08)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = veinHex;
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 16; i++) {
    ctx.beginPath();
    let x = Math.random() * 256;
    let y = 0;
    ctx.moveTo(x, y);
    while (y < 256) {
      y += 18;
      x += (Math.random() - 0.5) * 26;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(cvs);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function boardToWorld(r: number, c: number): THREE.Vector3 {
  return new THREE.Vector3((c - 3.5) * BOARD_SQ, 0, (r - 3.5) * BOARD_SQ);
}

export function buildChessBoard(): BoardVisuals {
  const group = new THREE.Group();

  const lightSqMat = new THREE.MeshStandardMaterial({
    map: createMarbleTexture('#f4ead5', 'rgba(180,155,120,0.32)'),
    roughness: 0.34,
    metalness: 0.06,
  });
  const darkSqMat = new THREE.MeshStandardMaterial({
    map: createMarbleTexture('#2c3c52', 'rgba(105,135,165,0.28)'),
    roughness: 0.38,
    metalness: 0.14,
  });

  // Rich Walnut Base Pedestal
  const frameSize = BOARD_SQ * 8 + 1.2;
  const frameMesh = new THREE.Mesh(
    new THREE.BoxGeometry(frameSize, 0.56, frameSize),
    new THREE.MeshStandardMaterial({ color: 0x2a1a12, roughness: 0.48, metalness: 0.18 })
  );
  frameMesh.position.y = -0.34;
  frameMesh.receiveShadow = true;
  group.add(frameMesh);

  // Polished Gold Inlay Rim
  const trimSize = BOARD_SQ * 8 + 0.22;
  const trimMesh = new THREE.Mesh(
    new THREE.BoxGeometry(trimSize, 0.6, trimSize),
    new THREE.MeshStandardMaterial({ color: 0xe2b740, roughness: 0.22, metalness: 0.85 })
  );
  trimMesh.position.y = -0.33;
  group.add(trimMesh);

  const squareMeshes: THREE.Mesh[][] = [];
  const highlightMeshes: THREE.Mesh[][] = [];
  const lastMoveMeshes: THREE.Mesh[][] = [];

  for (let r = 0; r < 8; r++) {
    squareMeshes[r] = [];
    highlightMeshes[r] = [];
    lastMoveMeshes[r] = [];

    for (let c = 0; c < 8; c++) {
      const isLight = (r + c) % 2 === 0;
      const sq = new THREE.Mesh(
        new THREE.BoxGeometry(BOARD_SQ, 0.12, BOARD_SQ),
        isLight ? lightSqMat : darkSqMat
      );
      const pos = boardToWorld(r, c);
      sq.position.set(pos.x, -0.06, pos.z);
      sq.receiveShadow = true;
      sq.userData = { r, c };
      group.add(sq);
      squareMeshes[r][c] = sq;

      // Soft translucent Last-Move glow square
      const lm = new THREE.Mesh(
        new THREE.PlaneGeometry(BOARD_SQ * 0.94, BOARD_SQ * 0.94),
        new THREE.MeshBasicMaterial({
          color: 0xfacc15,
          transparent: true,
          opacity: 0.24,
          depthWrite: false,
        })
      );
      lm.rotation.x = -Math.PI / 2;
      lm.position.set(pos.x, 0.008, pos.z);
      lm.visible = false;
      group.add(lm);
      lastMoveMeshes[r][c] = lm;

      // Legal-Move Glowing Ring
      const hl = new THREE.Mesh(
        new THREE.RingGeometry(0.24, 0.44, 32),
        new THREE.MeshBasicMaterial({
          color: 0x38bdf8,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.9,
          depthWrite: false,
        })
      );
      hl.rotation.x = -Math.PI / 2;
      hl.position.set(pos.x, 0.018, pos.z);
      hl.visible = false;
      group.add(hl);
      highlightMeshes[r][c] = hl;
    }
  }

  // Pulsing Crimson Check Danger Halo under checked King
  const checkHalo = new THREE.Mesh(
    new THREE.RingGeometry(0.42, 0.58, 32),
    new THREE.MeshBasicMaterial({
      color: 0xef4444,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    })
  );
  checkHalo.rotation.x = -Math.PI / 2;
  checkHalo.position.y = 0.025;
  checkHalo.visible = false;
  group.add(checkHalo);

  // Pulsing Emerald-Gold AI Hint Halos (From & To squares)
  const makeHintHalo = (colorHex: number): THREE.Mesh => {
    const m = new THREE.Mesh(
      new THREE.RingGeometry(0.32, 0.52, 32),
      new THREE.MeshBasicMaterial({
        color: colorHex,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
      })
    );
    m.rotation.x = -Math.PI / 2;
    m.position.y = 0.03;
    m.visible = false;
    group.add(m);
    return m;
  };
  const hintFromHalo = makeHintHalo(0x4ade80);
  const hintToHalo = makeHintHalo(0xfacc15);

  return {
    group,
    squareMeshes,
    highlightMeshes,
    lastMoveMeshes,
    checkHalo,
    hintFromHalo,
    hintToHalo,
  };
}
