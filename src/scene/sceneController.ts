import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EmpireKey, PieceColor, PieceType } from '../data/empires';
import { BoardPiece, ChessMove, SquareCoord } from '../engine/chessEngine';
import { SoundEngine } from '../audio/soundEngine';
import { BoardVisuals, BOARD_SQ, boardToWorld, buildChessBoard } from './boardBuilder';
import { buildChibiPiece, buildPieceForSkin, ChessSkinId, PieceUserData } from './chibiBuilder';

export type CameraPreset = 'white' | 'black' | 'top';

export interface SceneCallbacks {
  onClickSquare: (r: number, c: number) => void;
  onHoverPiece: (data: PieceUserData | null, clientX: number, clientY: number) => void;
}

interface RestPose {
  baseScale: number;
  warriorY: number;
  torsoY: number;
  headRotX: number;
  headRotZ: number;
  leftArmRotX: number;
  rightArmRotX: number;
  capeRotX: number;
  horseRotX: number;
  cannonsZ: number;
}

interface ActiveAnim {
  duration: number;
  elapsed: number;
  onUpdate: (t: number, dt: number) => void;
  onComplete?: () => void;
}

interface SparkParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  gravity: number;
}

interface SlashVfx {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  baseScale: number;
  spinSpeed: number;
}

interface ShockwaveVfx {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  maxScale: number;
}

interface FlashVfx {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
  stretchY?: boolean;
}

interface CameraLerpState {
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
  startTarget: THREE.Vector3;
  endTarget: THREE.Vector3;
  elapsed: number;
  duration: number;
}

const CAMERA_PRESETS: Record<CameraPreset, { pos: THREE.Vector3; target: THREE.Vector3 }> = {
  white: { pos: new THREE.Vector3(0, 12.6, 10.2), target: new THREE.Vector3(0, 0, 0.22) },
  black: { pos: new THREE.Vector3(0, 12.6, -10.2), target: new THREE.Vector3(0, 0, -0.22) },
  top: { pos: new THREE.Vector3(0, 15.6, 0.01), target: new THREE.Vector3(0, 0, 0) },
};

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function easeInOutQuad(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

function shortestAngleDelta(from: number, to: number): number {
  let diff = ((to - from + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

function keyOf(r: number, c: number): string {
  return `${r},${c}`;
}

export class ChessSceneController {
  private container: HTMLElement;
  private sound: SoundEngine;
  private callbacks: SceneCallbacks;

  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private controls: OrbitControls;

  private boardVisuals: BoardVisuals;
  private pieceLayer: THREE.Group;
  private vfxLayer: THREE.Group;
  private previewLayer: THREE.Group;
  private ambientDust: THREE.Points;

  private pieceMeshes = new Map<string, THREE.Group>();
  private restPoses = new WeakMap<THREE.Group, RestPose>();
  private animatingPieces = new WeakSet<THREE.Group>();
  private kneelingPieces = new WeakSet<THREE.Group>();

  private activeAnims: ActiveAnim[] = [];
  private sparks: SparkParticle[] = [];
  private slashes: SlashVfx[] = [];
  private shockwaves: ShockwaveVfx[] = [];
  private flashes: FlashVfx[] = [];
  private camLerp: CameraLerpState | null = null;
  private shakeTime = 0;
  private shakeIntensity = 0;
  private hitStopTime = 0;

  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private downPos = { x: 0, y: 0 };

  private selectedCoord: SquareCoord | null = null;
  private legalMoves: ChessMove[] = [];
  private isPreviewMode = false;
  private isMenuOrbit = true;
  private interactionEnabled = false;
  private cameraLocked = true;
  private previewRestoreCam: CameraPreset = 'white';

  private clock = new THREE.Clock();
  private elapsedTotal = 0;
  private rafId = 0;

  // Shared VFX geometries
  private sparkGeo = new THREE.OctahedronGeometry(0.075, 0);
  private slashGeo = new THREE.TorusGeometry(0.76, 0.068, 8, 28, Math.PI * 1.05);
  private ringGeo = new THREE.RingGeometry(0.28, 0.54, 32);
  private sphereGeo = new THREE.SphereGeometry(0.32, 16, 14);
  private pillarGeo = new THREE.CylinderGeometry(0.36, 0.52, 4.6, 18, 1, true);

  constructor(container: HTMLElement, sound: SoundEngine, callbacks: SceneCallbacks) {
    this.container = container;
    this.sound = sound;
    this.callbacks = callbacks;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b1220);
    this.scene.fog = new THREE.FogExp2(0x0b1220, 0.011);

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 120);
    this.camera.position.copy(CAMERA_PRESETS.white.pos);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.075;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.07;
    this.controls.minDistance = 4.2;
    this.controls.maxDistance = 48;
    this.controls.target.copy(CAMERA_PRESETS.white.target);
    this.controls.addEventListener('start', () => {
      this.camLerp = null;
    });

    this.setupLighting();

    this.boardVisuals = buildChessBoard();
    this.scene.add(this.boardVisuals.group);

    this.pieceLayer = new THREE.Group();
    this.vfxLayer = new THREE.Group();
    this.previewLayer = new THREE.Group();
    this.scene.add(this.pieceLayer, this.vfxLayer, this.previewLayer);

    this.ambientDust = this.createAmbientDust();
    this.scene.add(this.ambientDust);

    this.bindEvents();
    this.startLoop();
  }

  private setupLighting(): void {
    const hemi = new THREE.HemisphereLight(0xfef9e7, 0x1e293b, 0.88);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff4d6, 2.1);
    sun.position.set(8.5, 16, 9.5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 42;
    const d = 8.2;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0005;
    this.scene.add(sun);

    const rim = new THREE.DirectionalLight(0x7dd3fc, 0.95);
    rim.position.set(-9, 8, -9);
    this.scene.add(rim);

    const warmFill = new THREE.PointLight(0xfbbf24, 0.7, 24);
    warmFill.position.set(0, 6.5, 0);
    this.scene.add(warmFill);
  }

  private createAmbientDust(): THREE.Points {
    const count = 90;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 20;
      positions[i * 3 + 1] = 0.5 + Math.random() * 8.5;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 20;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xfde68a,
      size: 0.08,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    return new THREE.Points(geo, mat);
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.handlePointerDown);
    dom.addEventListener('pointerup', this.handlePointerUp);
    dom.addEventListener('pointermove', this.handlePointerMove);
    dom.addEventListener('pointerleave', this.handlePointerLeave);
  }

  private handleResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    // Re-fit the whole board into the new screen shape (portrait phone / YouTube Playables 9:16)
    if (!this.isMenuOrbit && !this.isPreviewMode) {
      const fit = this.getFittedPreset(this.previewRestoreCam);
      this.camLerp = null;
      this.camera.position.copy(fit.pos);
      this.controls.target.copy(fit.target);
      this.controls.update();
    }
  };

  /**
   * Computes a camera position that guarantees the FULL board fits inside the viewport
   * for any aspect ratio (9:16 phone portrait, 1:1, 16:9 desktop).
   */
  private getFittedPreset(preset: CameraPreset): { pos: THREE.Vector3; target: THREE.Vector3 } {
    const cfg = CAMERA_PRESETS[preset];
    const target = cfg.target.clone();
    const offset = cfg.pos.clone().sub(cfg.target);
    const aspect = this.camera.aspect || 1;

    // In portrait, tilt camera more top-down so the board fills the tall screen nicely
    if (aspect < 1 && preset !== 'top') {
      const len = offset.length();
      offset.z *= 0.42;
      offset.setLength(len);
    }

    const halfBoard = BOARD_SQ * 4 + 0.62;
    const vHalf = THREE.MathUtils.degToRad(this.camera.fov / 2);
    const hHalf = Math.atan(Math.tan(vHalf) * aspect);
    const needH = halfBoard / Math.tan(hHalf) + halfBoard * 0.38;
    const needV = halfBoard / Math.tan(vHalf) + 0.8;
    const need = Math.max(needH, needV) * 1.03;
    const len = offset.length();
    if (need > len) offset.multiplyScalar(need / len);

    return { pos: target.clone().add(offset), target };
  }

  private updatePointerNDC(e: PointerEvent): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  }

  private handlePointerDown = (e: PointerEvent): void => {
    this.downPos = { x: e.clientX, y: e.clientY };
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (this.isPreviewMode || !this.interactionEnabled) return;
    const dist = Math.hypot(e.clientX - this.downPos.x, e.clientY - this.downPos.y);
    if (dist > 7) return;

    this.updatePointerNDC(e);
    this.raycaster.setFromCamera(this.pointer, this.camera);

    const pieceHits = this.raycaster.intersectObjects(this.pieceLayer.children, true);
    if (pieceHits.length > 0) {
      const root = this.findPieceRoot(pieceHits[0].object);
      if (root) {
        const ud = root.userData as PieceUserData;
        this.callbacks.onClickSquare(ud.r, ud.c);
        return;
      }
    }

    const flatSquares: THREE.Object3D[] = [];
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        flatSquares.push(this.boardVisuals.squareMeshes[r][c]);
      }
    }
    const sqHits = this.raycaster.intersectObjects(flatSquares, false);
    if (sqHits.length > 0) {
      const ud = sqHits[0].object.userData as SquareCoord;
      this.callbacks.onClickSquare(ud.r, ud.c);
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (this.isPreviewMode || !this.interactionEnabled) {
      this.callbacks.onHoverPiece(null, e.clientX, e.clientY);
      return;
    }
    this.updatePointerNDC(e);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.pieceLayer.children, true);
    if (hits.length > 0) {
      const root = this.findPieceRoot(hits[0].object);
      if (root) {
        this.renderer.domElement.style.cursor = 'pointer';
        this.callbacks.onHoverPiece(root.userData as PieceUserData, e.clientX, e.clientY);
        return;
      }
    }
    this.renderer.domElement.style.cursor = this.cameraLocked ? 'default' : 'grab';
    this.callbacks.onHoverPiece(null, e.clientX, e.clientY);
  };

  private handlePointerLeave = (): void => {
    this.callbacks.onHoverPiece(null, 0, 0);
  };

  private findPieceRoot(obj: THREE.Object3D): THREE.Group | null {
    let cur: THREE.Object3D | null = obj;
    while (cur) {
      if (cur.parent === this.pieceLayer) {
        return cur as THREE.Group;
      }
      cur = cur.parent;
    }
    return null;
  }

  private captureRestPose(piece: THREE.Group): RestPose {
    const existing = this.restPoses.get(piece);
    if (existing) return existing;
    const ud = piece.userData as PieceUserData;
    const j = ud.joints;
    const pose: RestPose = {
      baseScale: j.warriorRoot.scale.x,
      warriorY: j.warriorRoot.position.y,
      torsoY: j.torso ? j.torso.position.y : 0,
      headRotX: j.head ? j.head.rotation.x : 0,
      headRotZ: j.head ? j.head.rotation.z : 0,
      leftArmRotX: j.leftArm ? j.leftArm.rotation.x : 0,
      rightArmRotX: j.rightArm ? j.rightArm.rotation.x : 0,
      capeRotX: j.cape ? j.cape.rotation.x : 0,
      horseRotX: j.horseGroup ? j.horseGroup.rotation.x : 0,
      cannonsZ: j.cannons ? j.cannons.position.z : 0.26,
    };
    this.restPoses.set(piece, pose);
    return pose;
  }

  private resetPiecePose(piece: THREE.Group): void {
    const pose = this.captureRestPose(piece);
    const ud = piece.userData as PieceUserData;
    const j = ud.joints;
    j.warriorRoot.position.set(0, pose.warriorY, 0);
    j.warriorRoot.rotation.set(0, 0, 0);
    j.warriorRoot.scale.setScalar(pose.baseScale);
    if (j.torso) {
      j.torso.position.y = pose.torsoY;
      j.torso.rotation.set(0, 0, 0);
    }
    if (j.head) j.head.rotation.set(pose.headRotX, 0, pose.headRotZ);
    if (j.leftArm) j.leftArm.rotation.set(pose.leftArmRotX, 0, 0);
    if (j.rightArm) j.rightArm.rotation.set(pose.rightArmRotX, 0, 0);
    if (j.leftLeg) j.leftLeg.rotation.set(0, 0, 0);
    if (j.rightLeg) j.rightLeg.rotation.set(0, 0, 0);
    if (j.cape) j.cape.rotation.x = pose.capeRotX;
    if (j.horseGroup) j.horseGroup.rotation.x = pose.horseRotX;
    if (j.cannons) j.cannons.position.z = pose.cannonsZ;
    if (j.magicOrb) j.magicOrb.scale.setScalar(1);
    if (j.horseLegs) {
      for (const leg of j.horseLegs) leg.rotation.x = 0;
    }
  }

  public syncBoard(
    board: (BoardPiece | null)[][],
    whiteSkin: ChessSkinId,
    blackSkin: ChessSkinId
  ): void {
    while (this.pieceLayer.children.length > 0) {
      this.pieceLayer.remove(this.pieceLayer.children[0]);
    }
    this.pieceMeshes.clear();
    this.selectedCoord = null;
    this.legalMoves = [];
    this.clearHighlights();
    this.clearLastMove();
    this.setCheckSquare(null);
    this.setHintMove(null, null);

    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const cell = board[r][c];
        if (!cell) continue;
        const skin = cell.color === 'w' ? whiteSkin : blackSkin;
        const mesh = buildPieceForSkin(cell.type, cell.color, skin);
        const pos = boardToWorld(r, c);
        mesh.position.set(pos.x, 0, pos.z);
        mesh.rotation.y = cell.color === 'w' ? Math.PI : 0;
        const ud = mesh.userData as PieceUserData;
        ud.r = r;
        ud.c = c;
        this.captureRestPose(mesh);
        this.pieceLayer.add(mesh);
        this.pieceMeshes.set(keyOf(r, c), mesh);
      }
    }
  }

  public setSelection(coord: SquareCoord | null, moves: ChessMove[]): void {
    if (this.selectedCoord) {
      const prev = this.pieceMeshes.get(keyOf(this.selectedCoord.r, this.selectedCoord.c));
      if (prev) {
        (prev.userData as PieceUserData).selected = false;
        this.resetPiecePose(prev);
      }
    }

    this.selectedCoord = coord;
    this.legalMoves = moves;
    this.clearHighlights();

    if (coord) {
      const mesh = this.pieceMeshes.get(keyOf(coord.r, coord.c));
      if (mesh) {
        (mesh.userData as PieceUserData).selected = true;
      }
    }

    for (const m of moves) {
      const hl = this.boardVisuals.highlightMeshes[m.to.r][m.to.c];
      hl.visible = true;
      const mat = hl.material as THREE.MeshBasicMaterial;
      mat.color.setHex(m.isCapture ? 0xef4444 : 0x38bdf8);
    }
  }

  public clearHighlights(): void {
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        this.boardVisuals.highlightMeshes[r][c].visible = false;
      }
    }
  }

  public setLastMove(from: SquareCoord | null, to: SquareCoord | null): void {
    this.clearLastMove();
    if (from) this.boardVisuals.lastMoveMeshes[from.r][from.c].visible = true;
    if (to) this.boardVisuals.lastMoveMeshes[to.r][to.c].visible = true;
  }

  public clearLastMove(): void {
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        this.boardVisuals.lastMoveMeshes[r][c].visible = false;
      }
    }
  }

  public setCheckSquare(coord: SquareCoord | null): void {
    if (!coord) {
      this.boardVisuals.checkHalo.visible = false;
      return;
    }
    const pos = boardToWorld(coord.r, coord.c);
    this.boardVisuals.checkHalo.position.set(pos.x, 0.025, pos.z);
    this.boardVisuals.checkHalo.visible = true;
  }

  public setHintMove(from: SquareCoord | null, to: SquareCoord | null): void {
    if (!from || !to) {
      this.boardVisuals.hintFromHalo.visible = false;
      this.boardVisuals.hintToHalo.visible = false;
      return;
    }
    const fp = boardToWorld(from.r, from.c);
    const tp = boardToWorld(to.r, to.c);
    this.boardVisuals.hintFromHalo.position.set(fp.x, 0.03, fp.z);
    this.boardVisuals.hintToHalo.position.set(tp.x, 0.03, tp.z);
    this.boardVisuals.hintFromHalo.visible = true;
    this.boardVisuals.hintToHalo.visible = true;
  }

  public setMenuMode(inMenu: boolean, initialView: CameraPreset = 'white'): void {
    this.isMenuOrbit = inMenu;
    this.interactionEnabled = !inMenu;
    this.applyControlsLockState();
    if (inMenu) {
      this.camLerp = null;
      this.setSelection(null, []);
      this.callbacks.onHoverPiece(null, 0, 0);
    } else {
      this.setCameraView(initialView);
    }
  }

  public setCameraLocked(locked: boolean): void {
    this.cameraLocked = locked;
    this.applyControlsLockState();
  }

  public isCameraLocked(): boolean {
    return this.cameraLocked;
  }

  private applyControlsLockState(): void {
    const canOrbit = !this.isMenuOrbit && !this.cameraLocked;
    this.controls.enabled = canOrbit;
    this.controls.enableRotate = canOrbit;
    this.controls.enablePan = false;
    this.controls.enableZoom = canOrbit;
    if (!this.isMenuOrbit) {
      this.renderer.domElement.style.cursor = canOrbit ? 'grab' : 'default';
    }
  }

  public setCameraView(preset: CameraPreset, instant = false): void {
    const cfg = this.getFittedPreset(preset);
    this.previewRestoreCam = preset;
    if (instant) {
      this.camLerp = null;
      this.camera.position.copy(cfg.pos);
      this.controls.target.copy(cfg.target);
      this.controls.update();
      return;
    }
    this.focusCamera(cfg.pos, cfg.target, 0.65);
  }

  public focusCamera(pos: THREE.Vector3, target: THREE.Vector3, duration = 0.65): void {
    this.camLerp = {
      startPos: this.camera.position.clone(),
      endPos: pos.clone(),
      startTarget: this.controls.target.clone(),
      endTarget: target.clone(),
      elapsed: 0,
      duration,
    };
  }

  private addAnim(duration: number, onUpdate: (t: number, dt: number) => void): Promise<void> {
    return new Promise((resolve) => {
      this.activeAnims.push({
        duration,
        elapsed: 0,
        onUpdate,
        onComplete: resolve,
      });
    });
  }

  // ==================== RICH 3D COMBAT VFX HELPERS ====================
  private spawnSparks(origin: THREE.Vector3, colorHex: number, count = 22, power = 1): void {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 3 === 0 ? 0xffffff : colorHex,
        transparent: true,
        opacity: 1,
      });
      const mesh = new THREE.Mesh(this.sparkGeo, mat);
      mesh.position.copy(origin);
      const angle = Math.random() * Math.PI * 2;
      const speed = (1.8 + Math.random() * 4.0) * power;
      const vel = new THREE.Vector3(
        Math.cos(angle) * speed,
        (2.2 + Math.random() * 4.2) * power,
        Math.sin(angle) * speed
      );
      this.vfxLayer.add(mesh);
      this.sparks.push({
        mesh,
        vel,
        life: 0,
        maxLife: 0.48 + Math.random() * 0.34,
        gravity: 9.8,
      });
    }
  }

  private spawnSlashArc(
    origin: THREE.Vector3,
    yaw: number,
    colorHex: number,
    tilt = -0.35,
    scale = 0.95
  ): void {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.98,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.slashGeo, mat);
    mesh.position.copy(origin);
    mesh.position.y += 0.72;
    mesh.rotation.set(Math.PI / 2 + tilt, yaw, -0.4);
    this.vfxLayer.add(mesh);
    this.slashes.push({ mesh, life: 0, maxLife: 0.38, baseScale: scale, spinSpeed: 7.5 });
  }

  private spawnShockwave(origin: THREE.Vector3, colorHex: number, maxScale = 2.6): void {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.ringGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(origin.x, 0.06, origin.z);
    mesh.scale.setScalar(0.25);
    this.vfxLayer.add(mesh);
    this.shockwaves.push({ mesh, life: 0, maxLife: 0.46, maxScale });
  }

  private spawnImpactFlash(origin: THREE.Vector3, colorHex: number, endScale = 2.2): void {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.sphereGeo, mat);
    mesh.position.copy(origin);
    this.vfxLayer.add(mesh);
    this.flashes.push({ mesh, life: 0, maxLife: 0.28, startScale: 0.3, endScale });
  }

  private spawnLightPillar(origin: THREE.Vector3, colorHex: number): void {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.75,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.pillarGeo, mat);
    mesh.position.set(origin.x, 2.3, origin.z);
    this.vfxLayer.add(mesh);
    this.flashes.push({
      mesh,
      life: 0,
      maxLife: 0.45,
      startScale: 0.55,
      endScale: 1.9,
      stretchY: true,
    });
  }

  private triggerHitJuice(intensity = 0.24, duration = 0.32, hitStop = 0.065): void {
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeTime = Math.max(this.shakeTime, duration);
    this.hitStopTime = Math.max(this.hitStopTime, hitStop);
  }

  // ==================== WALK / JUMP MOVEMENT ====================
  private async animateWalkOrJump(
    mesh: THREE.Group,
    fromPos: THREE.Vector3,
    toPos: THREE.Vector3,
    type: PieceType,
    duration: number
  ): Promise<void> {
    const ud = mesh.userData as PieceUserData;
    const j = ud.joints;
    const pose = this.captureRestPose(mesh);
    const startRotY = mesh.rotation.y;
    const targetRotY = Math.atan2(toPos.x - fromPos.x, toPos.z - fromPos.z);
    const deltaRotY = shortestAngleDelta(startRotY, targetRotY);

    if (type === 'n') {
      this.sound.playKnightHop();
    }

    const steps = Math.max(2, Math.round(fromPos.distanceTo(toPos) / (BOARD_SQ * 0.65)));

    await this.addAnim(duration, (t) => {
      const e = easeInOutQuad(t);
      mesh.position.x = THREE.MathUtils.lerp(fromPos.x, toPos.x, e);
      mesh.position.z = THREE.MathUtils.lerp(fromPos.z, toPos.z, e);
      mesh.rotation.y = startRotY + deltaRotY * Math.min(1, t * 3.8);

      if (type === 'n') {
        const arc = Math.sin(t * Math.PI);
        mesh.position.y = arc * 1.55;
        if (j.horseGroup) {
          j.horseGroup.rotation.x = pose.horseRotX - Math.cos(t * Math.PI) * 0.32;
        }
        if (j.horseLegs) {
          const gallop = t * Math.PI * 5;
          j.horseLegs[0].rotation.x = Math.sin(gallop) * 0.72;
          j.horseLegs[1].rotation.x = Math.sin(gallop + 0.5) * 0.72;
          j.horseLegs[2].rotation.x = -Math.sin(gallop) * 0.72;
          j.horseLegs[3].rotation.x = -Math.sin(gallop + 0.5) * 0.72;
        }
        if (j.cape) j.cape.rotation.x = pose.capeRotX + 0.38 + arc * 0.35;
      } else if (type === 'r') {
        const bounce = Math.abs(Math.sin(t * Math.PI * 2)) * 0.16;
        mesh.position.y = bounce;
        j.warriorRoot.rotation.z = Math.sin(t * Math.PI * 4) * 0.055;
        if (j.flag) j.flag.rotation.y = Math.sin(t * Math.PI * 8) * 0.4;
      } else {
        const stride = t * Math.PI * steps * 2;
        const hop = Math.abs(Math.sin(stride * 0.5)) * 0.23;
        mesh.position.y = hop;
        if (j.leftLeg) j.leftLeg.rotation.x = Math.sin(stride) * 0.64;
        if (j.rightLeg) j.rightLeg.rotation.x = -Math.sin(stride) * 0.64;
        if (j.leftArm) j.leftArm.rotation.x = pose.leftArmRotX - Math.sin(stride) * 0.36;
        if (j.rightArm) j.rightArm.rotation.x = pose.rightArmRotX + Math.sin(stride) * 0.28;
        if (j.head) j.head.rotation.z = Math.sin(stride) * 0.08;
        if (j.cape) j.cape.rotation.x = pose.capeRotX + 0.28 + Math.sin(stride * 2) * 0.1;
      }
    });

    mesh.position.set(toPos.x, 0, toPos.z);

    // Elastic squash-stretch landing preserving piece role scale!
    await this.addAnim(0.15, (t) => {
      const squash = Math.sin(t * Math.PI);
      const bs = pose.baseScale;
      j.warriorRoot.scale.set(bs * (1 + squash * 0.12), bs * (1 - squash * 0.14), bs * (1 + squash * 0.12));
    });
    this.resetPiecePose(mesh);
  }

  // ==================== EPIC 6-STYLE SIGNATURE DUEL CHOREOGRAPHY ====================
  private async launchDefenderKnockout(
    defender: THREE.Group,
    knockDir: THREE.Vector3,
    burstColor: number
  ): Promise<void> {
    const defStart = defender.position.clone();
    const flyVec = knockDir.clone().multiplyScalar(1.75);

    await this.addAnim(0.5, (t) => {
      const e = easeOutCubic(t);
      defender.position.x = defStart.x + flyVec.x * e;
      defender.position.z = defStart.z + flyVec.z * e;
      defender.position.y = Math.sin(t * Math.PI) * 1.65 - t * 0.15;
      defender.rotation.x = e * 2.4;
      defender.rotation.z = e * 1.4;
      defender.rotation.y += 0.26;
      const shrink = Math.max(0.01, 1 - Math.pow(t, 2.2));
      defender.scale.setScalar(shrink);
    });

    // Cute final comic poof sparks where defender vanishes
    this.spawnSparks(defender.position.clone().add(new THREE.Vector3(0, 0.2, 0)), burstColor, 14, 0.8);
  }

  private braceDefenderGuard(defender: THREE.Group, attackerPos: THREE.Vector3): void {
    const defUD = defender.userData as PieceUserData;
    const dj = defUD.joints;
    const dPos = defender.position;
    defender.rotation.y = Math.atan2(attackerPos.x - dPos.x, attackerPos.z - dPos.z);
    if (dj.leftArm) dj.leftArm.rotation.x = -1.25;
    if (dj.rightArm) dj.rightArm.rotation.x = -1.1;
    if (dj.torso) dj.torso.rotation.x = -0.15;
  }

  private async playSignatureDuel(
    attacker: THREE.Group,
    defender: THREE.Group,
    type: PieceType,
    attackerColor: PieceColor,
    defenderPos: THREE.Vector3
  ): Promise<void> {
    const attUD = attacker.userData as PieceUserData;
    const j = attUD.joints;
    const pose = this.captureRestPose(attacker);
    const startPos = attacker.position.clone();
    const dir = defenderPos.clone().sub(startPos);
    if (dir.lengthSq() < 0.001) dir.set(0, 0, attackerColor === 'w' ? -1 : 1);
    dir.normalize();
    attacker.rotation.y = Math.atan2(dir.x, dir.z);

    // Defender turns sharply and raises guard!
    this.braceDefenderGuard(defender, startPos);

    // CLASSIC STAUNTON PIECES: clean leap + heavy slam (no weapons / cannons)
    if (attUD.isClassic) {
      this.sound.playChargeUp();
      await this.addAnim(0.26, (t) => {
        attacker.position.y = Math.sin(t * Math.PI) * 1.0;
      });
      this.sound.playHeavySlam();
      this.triggerHitJuice(0.24, 0.3, 0.06);
      const hitPos = defenderPos.clone().add(new THREE.Vector3(0, 0.5, 0));
      this.spawnShockwave(defenderPos, 0xfacc15, 2.6);
      this.spawnImpactFlash(hitPos, 0xfef08a, 1.9);
      this.spawnSparks(hitPos, 0xfbbf24, 26, 1.1);
      await this.launchDefenderKnockout(defender, dir, 0xfacc15);
      attacker.position.y = 0;
      return;
    }

    // 1) ROOK (XE / PHÁO ĐÀI): TWIN CANNON BARRAGE + EXPLOSIVE BLAST!
    if (type === 'r') {
      this.sound.playChargeUp();
      // Aim & recoil tension
      await this.addAnim(0.24, (t) => {
        const e = easeOutCubic(t);
        j.warriorRoot.scale.set(
          pose.baseScale * (1 + e * 0.1),
          pose.baseScale * (1 - e * 0.08),
          pose.baseScale * (1 + e * 0.1)
        );
        if (j.cannons) j.cannons.position.z = pose.cannonsZ - e * 0.08;
      });

      this.sound.playCannonBlast();
      this.triggerShakeOnly(0.16, 0.22);

      // Fire 2 blazing cannonballs with glowing trails!
      const balls: THREE.Mesh[] = [];
      const starts: THREE.Vector3[] = [];
      const rightVec = new THREE.Vector3(dir.z, 0, -dir.x);
      for (const side of [-0.18, 0.18]) {
        const ball = new THREE.Mesh(
          new THREE.SphereGeometry(0.11, 12, 12),
          new THREE.MeshBasicMaterial({ color: 0xffa500 })
        );
        const sPos = startPos
          .clone()
          .addScaledVector(dir, 0.55)
          .addScaledVector(rightVec, side)
          .add(new THREE.Vector3(0, 0.78, 0));
        ball.position.copy(sPos);
        this.vfxLayer.add(ball);
        balls.push(ball);
        starts.push(sPos);
        this.spawnSparks(sPos, 0xf97316, 8, 0.65);
      }

      const targetImpact = defenderPos.clone().add(new THREE.Vector3(0, 0.65, 0));
      await this.addAnim(0.26, (t) => {
        // Cannon recoil kickback
        if (j.cannons) j.cannons.position.z = pose.cannonsZ - (1 - t) * 0.16;
        balls.forEach((b, idx) => {
          b.position.lerpVectors(starts[idx], targetImpact, t);
          b.position.y += Math.sin(t * Math.PI) * 0.35;
          b.scale.setScalar(1 + t * 0.5);
        });
      });

      balls.forEach((b) => {
        this.vfxLayer.remove(b);
        (b.material as THREE.Material).dispose();
      });

      // Huge fiery detonation!
      this.sound.playHeavySlam();
      this.triggerHitJuice(0.32, 0.38, 0.075);
      this.spawnImpactFlash(targetImpact, 0xf97316, 2.8);
      this.spawnShockwave(defenderPos, 0xfb923c, 3.0);
      this.spawnShockwave(defenderPos, 0xfef08a, 2.0);
      this.spawnSparks(targetImpact, 0xf97316, 34, 1.25);

      await this.launchDefenderKnockout(defender, dir, 0xfb923c);
      this.resetPiecePose(attacker);
      return;
    }

    // 2) BISHOP (TƯỢNG): ARCANE CRYSTAL METEOR BEAM!
    if (type === 'b') {
      this.sound.playChargeUp();
      // Raise tall crystal staff & swell magic orb
      await this.addAnim(0.3, (t) => {
        const e = easeOutCubic(t);
        if (j.rightArm) j.rightArm.rotation.x = pose.rightArmRotX - e * 1.15;
        if (j.magicOrb) {
          j.magicOrb.scale.setScalar(1 + e * 1.15);
          j.magicOrb.rotation.y += 0.35;
        }
        attacker.position.y = e * 0.28;
      });

      this.sound.playMagicBeam();
      const castOrigin = startPos.clone().add(new THREE.Vector3(0, 1.55, 0));
      const impactPos = defenderPos.clone().add(new THREE.Vector3(0, 0.55, 0));

      // Create glowing cyan Arcane Beam Cylinder + Homing Orb
      const beamDist = castOrigin.distanceTo(impactPos);
      const beamGeo = new THREE.CylinderGeometry(0.08, 0.14, beamDist, 12, 1, true);
      const beamMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const beam = new THREE.Mesh(beamGeo, beamMat);
      beam.position.copy(castOrigin).lerp(impactPos, 0.5);
      beam.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        impactPos.clone().sub(castOrigin).normalize()
      );
      this.vfxLayer.add(beam);

      // Spawn cyan magic rune ring under defender
      this.spawnShockwave(defenderPos, 0x38bdf8, 2.9);
      this.spawnLightPillar(defenderPos, 0x7dd3fc);
      this.spawnImpactFlash(impactPos, 0x38bdf8, 2.4);
      this.spawnSparks(impactPos, 0x38bdf8, 30, 1.15);
      this.triggerHitJuice(0.24, 0.32, 0.065);

      const fadeBeam = this.addAnim(0.32, (t) => {
        beamMat.opacity = (1 - t) * 0.92;
        beam.scale.set(1 + t * 0.9, 1, 1 + t * 0.9);
        attacker.position.y = (1 - t) * 0.28;
      });

      await Promise.all([fadeBeam, this.launchDefenderKnockout(defender, dir, 0x38bdf8)]);
      this.vfxLayer.remove(beam);
      beamGeo.dispose();
      beamMat.dispose();
      this.resetPiecePose(attacker);
      return;
    }

    // 3) KING (VUA): IMPERIAL JUDGMENT LEAP SLAM!
    if (type === 'k') {
      this.sound.playChargeUp();
      const midPos = startPos.clone().lerp(defenderPos, 0.55);

      // Heroic high leap with golden sword raised overhead!
      await this.addAnim(0.38, (t) => {
        const arc = Math.sin(t * Math.PI);
        attacker.position.x = THREE.MathUtils.lerp(startPos.x, midPos.x, t);
        attacker.position.z = THREE.MathUtils.lerp(startPos.z, midPos.z, t);
        attacker.position.y = arc * 2.15;
        if (j.rightArm) j.rightArm.rotation.x = pose.rightArmRotX - Math.min(1, t * 1.8) * 1.95;
        if (j.torso) j.torso.rotation.x = -arc * 0.35;
      });

      // CRUSHING IMPERIAL SLAM!
      this.sound.playHeavySlam();
      this.triggerHitJuice(0.36, 0.42, 0.085);
      const impactPos = defenderPos.clone().add(new THREE.Vector3(0, 0.5, 0));
      this.spawnLightPillar(defenderPos, 0xfacc15);
      this.spawnSlashArc(defenderPos, attacker.rotation.y, 0xfef08a, -0.1, 1.35);
      this.spawnShockwave(defenderPos, 0xfacc15, 3.3);
      this.spawnImpactFlash(impactPos, 0xfef08a, 2.7);
      this.spawnSparks(impactPos, 0xfacc15, 36, 1.35);

      const slamFollow = this.addAnim(0.28, (t) => {
        if (j.rightArm) j.rightArm.rotation.x = pose.rightArmRotX - 1.95 + easeOutCubic(t) * 2.85;
        if (j.torso) j.torso.rotation.x = easeOutCubic(t) * 0.48;
      });

      await Promise.all([slamFollow, this.launchDefenderKnockout(defender, dir, 0xfacc15)]);
      this.resetPiecePose(attacker);
      return;
    }

    // 4) QUEEN (HẬU): TWIN STARBURST 360° WHIRLWIND SLASH!
    if (type === 'q') {
      this.sound.playChargeUp();
      const baseYaw = attacker.rotation.y;
      const impactPos = defenderPos.clone().add(new THREE.Vector3(0, 0.65, 0));

      // Quick parry clash first!
      await this.addAnim(0.18, (t) => {
        if (j.rightArm) j.rightArm.rotation.x = pose.rightArmRotX - easeOutCubic(t) * 1.4;
      });
      this.sound.playShieldParry();
      this.spawnSparks(impactPos, 0xf472b6, 12, 0.7);

      // 360° Spinning Dual-Slash Finisher!
      this.sound.playCaptureClash();
      this.triggerHitJuice(0.26, 0.32, 0.065);
      this.spawnSlashArc(defenderPos, baseYaw, 0xf472b6, -0.42, 1.25);
      this.spawnSlashArc(defenderPos, baseYaw + 0.35, 0xfef08a, 0.42, 1.15);
      this.spawnShockwave(defenderPos, 0xf472b6, 2.8);
      this.spawnImpactFlash(impactPos, 0xf9a8d4, 2.2);
      this.spawnSparks(impactPos, 0xf472b6, 30, 1.2);

      const spinAnim = this.addAnim(0.38, (t) => {
        attacker.rotation.y = baseYaw + easeOutCubic(t) * Math.PI * 2;
        attacker.position.y = Math.sin(t * Math.PI) * 0.65;
        if (j.rightArm) j.rightArm.rotation.x = pose.rightArmRotX + 0.5;
      });

      await Promise.all([spinAnim, this.launchDefenderKnockout(defender, dir, 0xf472b6)]);
      attacker.rotation.y = baseYaw;
      this.resetPiecePose(attacker);
      return;
    }

    // 5) KNIGHT (MÃ): HEROIC WARHORSE REAR-UP & JOUST IMPALE CHARGE!
    if (type === 'n') {
      this.sound.playChargeUp();
      // Dramatic Warhorse Rear-Up on Hind Legs!
      await this.addAnim(0.3, (t) => {
        const e = easeOutCubic(t);
        if (j.horseGroup) j.horseGroup.rotation.x = pose.horseRotX - e * 0.55;
        if (j.horseLegs) {
          j.horseLegs[0].rotation.x = -e * 1.1;
          j.horseLegs[1].rotation.x = -e * 0.85;
        }
        if (j.rightArm) j.rightArm.rotation.x = pose.rightArmRotX - e * 0.5;
      });

      // Explosive Joust Charge!
      const impactPos = defenderPos.clone().add(new THREE.Vector3(0, 0.65, 0));
      const lungeTarget = defenderPos.clone().sub(dir.clone().multiplyScalar(0.35));
      await this.addAnim(0.16, (t) => {
        attacker.position.lerpVectors(startPos, lungeTarget, easeOutCubic(t));
        if (j.horseGroup) j.horseGroup.rotation.x = pose.horseRotX - (1 - t) * 0.55 + t * 0.18;
      });

      this.sound.playCaptureClash();
      this.triggerHitJuice(0.28, 0.34, 0.07);
      this.spawnSlashArc(defenderPos, attacker.rotation.y, 0x4ade80, 0.05, 1.15);
      this.spawnShockwave(defenderPos, 0x4ade80, 2.7);
      this.spawnImpactFlash(impactPos, 0x86efac, 2.2);
      this.spawnSparks(impactPos, 0x4ade80, 28, 1.2);

      await this.launchDefenderKnockout(defender, dir, 0x4ade80);
      this.resetPiecePose(attacker);
      return;
    }

    // 6) PAWN (TỐT): BRAVE SHIELD BASH (PARRY) + HEROIC JUMP THRUST!
    const impactPos = defenderPos.clone().add(new THREE.Vector3(0, 0.55, 0));
    // Shield Bash Clack!
    await this.addAnim(0.18, (t) => {
      const bash = Math.sin(t * Math.PI);
      if (j.leftArm) j.leftArm.rotation.x = pose.leftArmRotX - bash * 1.1;
      attacker.position.addScaledVector(dir, bash * 0.015);
    });
    this.sound.playShieldParry();
    this.spawnSparks(impactPos, 0xfef08a, 10, 0.7);

    // Cute high determined jump & thrust!
    await this.addAnim(0.24, (t) => {
      const arc = Math.sin(t * Math.PI);
      attacker.position.y = arc * 0.95;
      if (j.rightArm) j.rightArm.rotation.x = pose.rightArmRotX - arc * 1.5;
    });

    this.sound.playCaptureClash();
    this.triggerHitJuice(0.22, 0.28, 0.06);
    this.spawnSlashArc(defenderPos, attacker.rotation.y, 0x38bdf8, -0.25, 0.95);
    this.spawnShockwave(defenderPos, 0xfef08a, 2.2);
    this.spawnImpactFlash(impactPos, 0xfef08a, 1.8);
    this.spawnSparks(impactPos, 0xfbbf24, 24, 1.05);

    await this.launchDefenderKnockout(defender, dir, 0xfef08a);
    this.resetPiecePose(attacker);
  }

  private triggerShakeOnly(intensity: number, duration: number): void {
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeTime = Math.max(this.shakeTime, duration);
  }

  public async animateMoveAndCombat(
    move: ChessMove,
    movingPiece: BoardPiece,
    captured: BoardPiece | null,
    promoChoice: PieceType,
    whiteSkin: ChessSkinId,
    blackSkin: ChessSkinId
  ): Promise<void> {
    const fromKey = keyOf(move.from.r, move.from.c);
    const toKey = keyOf(move.to.r, move.to.c);
    const attacker = this.pieceMeshes.get(fromKey);
    if (!attacker) return;

    this.animatingPieces.add(attacker);
    this.setSelection(null, []);

    const fromPos = boardToWorld(move.from.r, move.from.c);
    const toPos = boardToWorld(move.to.r, move.to.c);

    const capCoord: SquareCoord = move.isEnPassant
      ? { r: move.from.r, c: move.to.c }
      : { r: move.to.r, c: move.to.c };
    const capKey = keyOf(capCoord.r, capCoord.c);
    const defender = captured ? this.pieceMeshes.get(capKey) ?? null : null;

    if (defender) {
      this.animatingPieces.add(defender);

      // Save player's camera & only swoop into duel angle when camera is UNLOCKED!
      const savedCamPos = this.camera.position.clone();
      const savedCamTarget = this.controls.target.clone();
      const didSwoop = !this.cameraLocked;
      if (didSwoop) {
        const duelFocus = toPos.clone().add(new THREE.Vector3(0, 0.65, 0));
        const sideSign = savedCamPos.z >= 0 ? 1 : -1;
        const duelCamPos = new THREE.Vector3(
          THREE.MathUtils.clamp(toPos.x + 2.8, -6.5, 6.5),
          3.6,
          THREE.MathUtils.clamp(toPos.z + sideSign * 4.4, -8.5, 8.5)
        );
        this.focusCamera(duelCamPos, duelFocus, 0.38);
      }

      // Ranged pieces (Rook cannon & Bishop arcane beam) stop further back to fire!
      const attackerIsClassic = Boolean((attacker.userData as PieceUserData).isClassic);
      const isRanged = !attackerIsClassic && (movingPiece.type === 'r' || movingPiece.type === 'b');
      const vec = toPos.clone().sub(fromPos);
      const dist = vec.length();
      const strikeOffset = isRanged ? Math.min(2.1, Math.max(1.15, dist * 0.55)) : Math.min(0.95, dist * 0.48);
      const approachPos =
        dist > strikeOffset + 0.1
          ? toPos.clone().sub(vec.clone().normalize().multiplyScalar(strikeOffset))
          : fromPos.clone();

      const walkDur = movingPiece.type === 'n' ? 0.48 : Math.min(0.55, 0.24 + dist * 0.075);
      if (fromPos.distanceTo(approachPos) > 0.12) {
        await this.animateWalkOrJump(attacker, fromPos, approachPos, movingPiece.type, walkDur);
      } else {
        attacker.rotation.y = Math.atan2(toPos.x - fromPos.x, toPos.z - fromPos.z);
      }

      await this.playSignatureDuel(attacker, defender, movingPiece.type, movingPiece.color, toPos);

      // Remove defeated defender
      this.pieceLayer.remove(defender);
      this.pieceMeshes.delete(capKey);
      this.animatingPieces.delete(defender);

      // Victor strides onto the conquered square!
      await this.animateWalkOrJump(attacker, attacker.position.clone(), toPos, movingPiece.type, 0.28);

      // Smoothly return camera back to user's tactical board view if we swooped!
      if (didSwoop) {
        this.focusCamera(savedCamPos, savedCamTarget, 0.52);
      }
    } else {
      const dist = fromPos.distanceTo(toPos);
      const dur = movingPiece.type === 'n' ? 0.54 : Math.min(0.62, 0.26 + dist * 0.08);
      const movePromise = this.animateWalkOrJump(attacker, fromPos, toPos, movingPiece.type, dur);

      if (move.isCastle) {
        const rookFromC = move.isCastle === 'K' ? 7 : 0;
        const rookToC = move.isCastle === 'K' ? 5 : 3;
        const rFromKey = keyOf(move.from.r, rookFromC);
        const rookMesh = this.pieceMeshes.get(rFromKey);
        if (rookMesh) {
          this.animatingPieces.add(rookMesh);
          const rStart = boardToWorld(move.from.r, rookFromC);
          const rEnd = boardToWorld(move.from.r, rookToC);
          await Promise.all([
            movePromise,
            this.animateWalkOrJump(rookMesh, rStart, rEnd, 'r', 0.46),
          ]);
          this.pieceMeshes.delete(rFromKey);
          this.pieceMeshes.set(keyOf(move.from.r, rookToC), rookMesh);
          const rud = rookMesh.userData as PieceUserData;
          rud.r = move.from.r;
          rud.c = rookToC;
          rookMesh.rotation.y = movingPiece.color === 'w' ? Math.PI : 0;
          this.animatingPieces.delete(rookMesh);
        } else {
          await movePromise;
        }
      } else {
        await movePromise;
      }
      if (movingPiece.type !== 'n') this.sound.playMove();
    }

    this.pieceMeshes.delete(fromKey);

    let finalMesh = attacker;
    if (move.isPromo) {
      this.pieceLayer.remove(attacker);
      const empireSkin = movingPiece.color === 'w' ? whiteSkin : blackSkin;
      finalMesh = buildPieceForSkin(promoChoice, movingPiece.color, empireSkin);
      finalMesh.position.set(toPos.x, 0, toPos.z);
      this.captureRestPose(finalMesh);
      this.pieceLayer.add(finalMesh);
      this.spawnLightPillar(toPos, 0xfacc15);
      this.spawnShockwave(toPos, 0xfde047, 2.5);
      this.spawnSparks(toPos.clone().add(new THREE.Vector3(0, 0.9, 0)), 0xfde047, 28, 1.1);
    }

    const finalUD = finalMesh.userData as PieceUserData;
    finalUD.r = move.to.r;
    finalUD.c = move.to.c;
    this.pieceMeshes.set(toKey, finalMesh);

    const forwardYaw = movingPiece.color === 'w' ? Math.PI : 0;
    const curYaw = finalMesh.rotation.y;
    const yawDiff = shortestAngleDelta(curYaw, forwardYaw);
    await this.addAnim(0.22, (t) => {
      finalMesh.rotation.y = curYaw + yawDiff * easeOutCubic(t);
    });

    this.animatingPieces.delete(attacker);
    this.setLastMove(move.from, move.to);
  }

  public async animateKingCheckmate(kingCoord: SquareCoord): Promise<void> {
    const kingMesh = this.pieceMeshes.get(keyOf(kingCoord.r, kingCoord.c));
    if (!kingMesh) return;
    this.sound.playCheckmate();
    this.animatingPieces.add(kingMesh);
    this.kneelingPieces.add(kingMesh);

    const j = (kingMesh.userData as PieceUserData).joints;
    const pose = this.captureRestPose(kingMesh);

    const pos = boardToWorld(kingCoord.r, kingCoord.c);
    this.spawnLightPillar(pos, 0xfacc15);
    this.spawnShockwave(pos, 0xfacc15, 3.0);
    this.spawnSparks(pos.clone().add(new THREE.Vector3(0, 1.0, 0)), 0xfacc15, 34, 1.2);

    await this.addAnim(1.15, (t) => {
      const e = easeOutCubic(t);
      j.warriorRoot.rotation.x = e * 0.72;
      j.warriorRoot.position.y = pose.warriorY - e * 0.16;
      if (j.head) j.head.rotation.x = pose.headRotX + e * 0.45;
      if (j.rightArm) j.rightArm.rotation.x = pose.rightArmRotX + e * 0.65;
      if (j.leftArm) j.leftArm.rotation.x = pose.leftArmRotX + e * 0.45;
    });
    this.animatingPieces.delete(kingMesh);
  }

  public async playCombatPreview(
    attEmpire: EmpireKey,
    attType: PieceType,
    defEmpire: EmpireKey,
    defType: PieceType
  ): Promise<void> {
    if (this.isPreviewMode) return;
    this.isPreviewMode = true;
    this.pieceLayer.visible = false;
    this.clearPreviewLayer();

    const att = buildChibiPiece(attType, 'w', attEmpire);
    const def = buildChibiPiece(defType, 'b', defEmpire);
    const startPos = new THREE.Vector3(0, 0, 1.85);
    const defPos = new THREE.Vector3(0, 0, -0.75);

    att.position.copy(startPos);
    att.rotation.y = Math.PI;
    def.position.copy(defPos);
    def.rotation.y = 0;

    this.captureRestPose(att);
    this.captureRestPose(def);
    this.previewLayer.add(att, def);

    this.focusCamera(new THREE.Vector3(3.3, 2.6, 3.4), new THREE.Vector3(0, 0.78, 0.25), 0.5);
    await this.addAnim(0.45, () => {});

    const isRanged = attType === 'r' || attType === 'b';
    const approach = new THREE.Vector3(0, 0, isRanged ? 1.15 : 0.22);
    await this.animateWalkOrJump(att, startPos, approach, attType, attType === 'n' ? 0.52 : 0.45);
    await this.playSignatureDuel(att, def, attType, 'w', defPos);
    await this.animateWalkOrJump(att, att.position.clone(), defPos, attType, 0.26);

    await this.addAnim(0.8, (t) => {
      att.rotation.y = Math.PI + Math.sin(t * Math.PI * 2) * 0.4;
    });

    this.clearPreviewLayer();
    this.pieceLayer.visible = true;
    this.isPreviewMode = false;
    if (!this.isMenuOrbit) {
      this.setCameraView(this.previewRestoreCam);
    }
  }

  public async playCheckmatePreview(loserEmpire: EmpireKey): Promise<void> {
    if (this.isPreviewMode) return;
    this.isPreviewMode = true;
    this.pieceLayer.visible = false;
    this.clearPreviewLayer();

    const king = buildChibiPiece('k', 'b', loserEmpire);
    king.position.set(0, 0, 0);
    king.rotation.y = 0;
    const pose = this.captureRestPose(king);
    this.previewLayer.add(king);

    this.focusCamera(new THREE.Vector3(2.5, 2.0, 2.9), new THREE.Vector3(0, 0.85, 0), 0.5);
    await this.addAnim(0.45, () => {});

    this.sound.playCheckmate();
    const j = (king.userData as PieceUserData).joints;
    this.spawnLightPillar(new THREE.Vector3(0, 0, 0), 0xfacc15);
    this.spawnShockwave(new THREE.Vector3(0, 0, 0), 0xfacc15, 2.8);
    this.spawnSparks(new THREE.Vector3(0, 1.15, 0), 0xfacc15, 30, 1.1);

    await this.addAnim(1.15, (t) => {
      const e = easeOutCubic(t);
      j.warriorRoot.rotation.x = e * 0.72;
      j.warriorRoot.position.y = pose.warriorY - e * 0.16;
      if (j.head) j.head.rotation.x = pose.headRotX + e * 0.45;
      if (j.rightArm) j.rightArm.rotation.x = pose.rightArmRotX + e * 0.65;
    });

    await this.addAnim(1.0, () => {});

    this.clearPreviewLayer();
    this.pieceLayer.visible = true;
    this.isPreviewMode = false;
    if (!this.isMenuOrbit) {
      this.setCameraView(this.previewRestoreCam);
    }
  }

  private clearPreviewLayer(): void {
    while (this.previewLayer.children.length > 0) {
      this.previewLayer.remove(this.previewLayer.children[0]);
    }
  }

  private updateIdlePieces(t: number): void {
    this.pieceMeshes.forEach((mesh) => {
      if (this.animatingPieces.has(mesh) || this.kneelingPieces.has(mesh)) return;
      const ud = mesh.userData as PieceUserData;
      const j = ud.joints;
      const pose = this.captureRestPose(mesh);
      const ph = ud.phaseOffset;

      const breath = Math.sin(t * 2.5 + ph);
      if (j.torso) j.torso.position.y = pose.torsoY + breath * 0.014;
      if (j.head) {
        j.head.rotation.z = pose.headRotZ + Math.sin(t * 1.6 + ph) * 0.045;
        j.head.rotation.x = pose.headRotX + Math.sin(t * 2.5 + ph) * 0.025;
      }
      if (j.cape) j.cape.rotation.x = pose.capeRotX + Math.sin(t * 3.1 + ph) * 0.075;
      if (j.flag) j.flag.rotation.y = Math.sin(t * 4.4 + ph) * 0.25;
      if (j.horseGroup) j.horseGroup.rotation.x = pose.horseRotX + Math.sin(t * 2.1 + ph) * 0.028;
      if (j.magicOrb) j.magicOrb.rotation.y = t * 2.2 + ph;

      if (ud.selected) {
        const bounce = Math.abs(Math.sin(t * 5.4)) * 0.18;
        j.warriorRoot.position.y = pose.warriorY + 0.06 + bounce;
        j.baseRing.scale.setScalar(1.08 + Math.sin(t * 7.5) * 0.06);
      } else {
        j.warriorRoot.position.y = pose.warriorY;
        j.baseRing.scale.setScalar(1);
      }
    });

    for (const m of this.legalMoves) {
      const hl = this.boardVisuals.highlightMeshes[m.to.r][m.to.c];
      if (hl.visible) {
        const s = 1 + Math.sin(t * 5.5) * 0.09;
        hl.scale.setScalar(s);
      }
    }

    if (this.boardVisuals.checkHalo.visible) {
      const s = 1 + Math.sin(t * 7.2) * 0.11;
      this.boardVisuals.checkHalo.scale.setScalar(s);
    }

    if (this.boardVisuals.hintFromHalo.visible) {
      const s = 1 + Math.sin(t * 6.5) * 0.12;
      this.boardVisuals.hintFromHalo.scale.setScalar(s);
      this.boardVisuals.hintToHalo.scale.setScalar(1 + Math.cos(t * 6.5) * 0.12);
    }
  }

  private updateVfx(dt: number): void {
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const p = this.sparks[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.vfxLayer.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        this.sparks.splice(i, 1);
        continue;
      }
      p.vel.y -= p.gravity * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.rotation.x += 9 * dt;
      p.mesh.rotation.y += 7 * dt;
      const frac = 1 - p.life / p.maxLife;
      p.mesh.scale.setScalar(frac);
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = frac;
    }

    for (let i = this.slashes.length - 1; i >= 0; i--) {
      const s = this.slashes[i];
      s.life += dt;
      if (s.life >= s.maxLife) {
        this.vfxLayer.remove(s.mesh);
        (s.mesh.material as THREE.Material).dispose();
        this.slashes.splice(i, 1);
        continue;
      }
      const p = s.life / s.maxLife;
      s.mesh.scale.setScalar(s.baseScale + easeOutCubic(p) * 1.15);
      s.mesh.rotation.z += s.spinSpeed * dt;
      (s.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - p) * 0.98;
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.life += dt;
      if (sw.life >= sw.maxLife) {
        this.vfxLayer.remove(sw.mesh);
        (sw.mesh.material as THREE.Material).dispose();
        this.shockwaves.splice(i, 1);
        continue;
      }
      const p = sw.life / sw.maxLife;
      sw.mesh.scale.setScalar(0.25 + easeOutCubic(p) * sw.maxScale);
      (sw.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - p) * 0.9;
    }

    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const fl = this.flashes[i];
      fl.life += dt;
      if (fl.life >= fl.maxLife) {
        this.vfxLayer.remove(fl.mesh);
        (fl.mesh.material as THREE.Material).dispose();
        this.flashes.splice(i, 1);
        continue;
      }
      const p = fl.life / fl.maxLife;
      const s = THREE.MathUtils.lerp(fl.startScale, fl.endScale, easeOutCubic(p));
      if (fl.stretchY) {
        fl.mesh.scale.set(s, 1, s);
      } else {
        fl.mesh.scale.setScalar(s);
      }
      (fl.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - p) * 0.85;
    }
  }

  private startLoop(): void {
    const tick = (): void => {
      this.rafId = requestAnimationFrame(tick);
      const rawDt = Math.min(this.clock.getDelta(), 0.05);

      // Juicy brief hit-stop freeze right on heavy strikes!
      if (this.hitStopTime > 0) {
        this.hitStopTime -= rawDt;
        this.renderer.render(this.scene, this.camera);
        return;
      }

      const dt = rawDt;
      this.elapsedTotal += dt;

      for (let i = this.activeAnims.length - 1; i >= 0; i--) {
        const anim = this.activeAnims[i];
        anim.elapsed += dt;
        const t = Math.min(1, anim.elapsed / anim.duration);
        anim.onUpdate(t, dt);
        if (t >= 1) {
          this.activeAnims.splice(i, 1);
          anim.onComplete?.();
        }
      }

      if (this.isMenuOrbit && !this.isPreviewMode) {
        const ang = this.elapsedTotal * 0.22;
        const orbitScale = Math.max(1, this.getFittedPreset('white').pos.length() / 16.2);
        this.camera.position.set(
          Math.sin(ang) * 11.8 * orbitScale,
          7.6 * orbitScale,
          Math.cos(ang) * 11.8 * orbitScale
        );
        this.controls.target.set(0, 0.3, 0);
      } else if (this.camLerp) {
        this.camLerp.elapsed += dt;
        const t = Math.min(1, this.camLerp.elapsed / this.camLerp.duration);
        const e = easeOutCubic(t);
        this.camera.position.lerpVectors(this.camLerp.startPos, this.camLerp.endPos, e);
        this.controls.target.lerpVectors(this.camLerp.startTarget, this.camLerp.endTarget, e);
        if (t >= 1) this.camLerp = null;
      }

      this.controls.update();

      if (this.shakeTime > 0) {
        this.shakeTime -= dt;
        const mag = this.shakeIntensity * Math.max(0, this.shakeTime / 0.35);
        this.camera.position.x += (Math.random() - 0.5) * mag;
        this.camera.position.y += (Math.random() - 0.5) * mag;
      }

      this.ambientDust.rotation.y = this.elapsedTotal * 0.035;

      this.updateIdlePieces(this.elapsedTotal);
      this.updateVfx(dt);

      this.renderer.render(this.scene, this.camera);
    };
    tick();
  }

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.handlePointerDown);
    dom.removeEventListener('pointerup', this.handlePointerUp);
    dom.removeEventListener('pointermove', this.handlePointerMove);
    dom.removeEventListener('pointerleave', this.handlePointerLeave);
    this.controls.dispose();
    this.renderer.dispose();
  }
}
