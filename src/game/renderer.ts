import { ARENA_HEIGHT, ARENA_WIDTH, FightingWorldState, GROUND_Y } from './engine';
import { FIGHTERS } from './roster';
import { ARCADE_PIXEL_HEIGHT, preloadFighterSprites, ProcessedPose } from './spriteLoader';
import {
  FighterRuntime,
  FloatingCallout,
  Particle,
  Projectile,
  StageConfig,
} from './types';

interface AmbientMote {
  x: number;
  y: number;
  speedX: number;
  speedY: number;
  size: number;
  alpha: number;
  phase: number;
}

interface Bird {
  x: number;
  y: number;
  speed: number;
  wingPhase: number;
  scale: number;
}

export class ArenaRenderer {
  private stageImages: Map<string, HTMLImageElement> = new Map();
  private motes: AmbientMote[] = [];
  private birds: Bird[] = [];

  constructor() {
    // Pre-process all 4 full-body HD fighter sprite sets immediately on boot
    for (const f of FIGHTERS) {
      preloadFighterSprites(f);
    }

    for (let i = 0; i < 28; i++) {
      this.motes.push({
        x: Math.random() * ARENA_WIDTH,
        y: Math.random() * (GROUND_Y - 24),
        speedX: 9 + Math.random() * 14,
        speedY: -4 + Math.random() * 8,
        size: 1.5 + Math.random() * 2.4,
        alpha: 0.24 + Math.random() * 0.42,
        phase: Math.random() * Math.PI * 2,
      });
    }
    for (let i = 0; i < 4; i++) {
      this.birds.push({
        x: Math.random() * ARENA_WIDTH,
        y: 84 + Math.random() * 150,
        speed: 26 + Math.random() * 24,
        wingPhase: Math.random() * Math.PI * 2,
        scale: 0.65 + Math.random() * 0.45,
      });
    }
  }

  public preloadStage(stage: StageConfig): void {
    if (this.stageImages.has(stage.id)) return;
    const img = new Image();
    img.src = stage.image;
    this.stageImages.set(stage.id, img);
  }

  public render(
    ctx: CanvasRenderingContext2D,
    world: FightingWorldState,
    stage: StageConfig,
  ): void {
    this.preloadStage(stage);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    const [p1, p2] = world.fighters;
    const midX = (p1.x + p2.x) * 0.5;
    const camOffsetX = Math.max(-44, Math.min(44, (ARENA_WIDTH * 0.5 - midX) * 0.14));
    const shakeX = world.shakeAmount > 0 ? (Math.random() - 0.5) * world.shakeAmount * 1.5 : 0;
    const shakeY = world.shakeAmount > 0 ? (Math.random() - 0.5) * world.shakeAmount * 1.2 : 0;

    ctx.clearRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);
    ctx.translate(shakeX, shakeY);

    // 1. Background stage
    this.drawStage(ctx, stage, world.timeElapsed, camOffsetX);

    // 2. Super flash speed-lines overlay
    if (world.superFlashFrames > 0) {
      this.drawSuperFlashOverlay(ctx, world);
    }

    // 3. Soft warm grounded contact shadows
    this.drawShadow(ctx, p1);
    this.drawShadow(ctx, p2);

    // 4. Full-body HD realistic painted fighters (active attacker rendered on top)
    const p1Attacking =
      p1.action === 'super' ||
      p1.action === 'uppercut' ||
      p1.action === 'heavyPunch' ||
      p1.action === 'heavyKick';
    const order = p1Attacking ? [p2, p1] : [p1, p2];
    for (const f of order) {
      this.drawSpriteFighter(ctx, f, world.timeElapsed);
    }

    // 5. High-definition signature projectiles
    for (const proj of world.projectiles) {
      this.drawProjectile(ctx, proj, world.timeElapsed);
    }

    // 6. Glowing impact sparks, shockwave rings, dust
    for (const pt of world.particles) {
      this.drawParticle(ctx, pt);
    }

    // 7. Crisp arcade floating callouts
    for (const c of world.callouts) {
      this.drawCallout(ctx, c);
    }

    // 8. Warm foreground dusk light tie-in
    this.drawAtmosphereFinish(ctx, stage, world.timeElapsed);

    ctx.restore();
  }

  private drawStage(
    ctx: CanvasRenderingContext2D,
    stage: StageConfig,
    time: number,
    camOffsetX: number,
  ): void {
    const img = this.stageImages.get(stage.id);
    if (img && img.complete && img.naturalWidth > 0) {
      const pad = 64;
      const drawW = ARENA_WIDTH + pad * 2;
      const drawH = ARENA_HEIGHT + 24;
      const imgRatio = img.naturalWidth / img.naturalHeight;
      const targetRatio = drawW / drawH;
      let sx = 0;
      let sy = 0;
      let sw = img.naturalWidth;
      let sh = img.naturalHeight;

      if (imgRatio > targetRatio) {
        sw = img.naturalHeight * targetRatio;
        sx = (img.naturalWidth - sw) * 0.5;
      } else {
        sh = img.naturalWidth / targetRatio;
        sy = (img.naturalHeight - sh) * 0.5;
      }

      ctx.drawImage(img, sx, sy, sw, sh, -pad + camOffsetX, -12, drawW, drawH);
    } else {
      const grad = ctx.createLinearGradient(0, 0, 0, ARENA_HEIGHT);
      grad.addColorStop(0, '#1f172a');
      grad.addColorStop(0.55, '#6d3130');
      grad.addColorStop(0.84, '#d97736');
      grad.addColorStop(1, '#261d1a');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);
    }

    ctx.strokeStyle = 'rgba(28, 16, 16, 0.5)';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    for (const b of this.birds) {
      const bx = (b.x + time * b.speed) % (ARENA_WIDTH + 120) - 60;
      const flap = Math.sin(time * 7 + b.wingPhase) * 6 * b.scale;
      const span = 12 * b.scale;
      ctx.beginPath();
      ctx.moveTo(bx - span, b.y + flap);
      ctx.quadraticCurveTo(bx - span * 0.4, b.y - 5 * b.scale, bx, b.y);
      ctx.quadraticCurveTo(bx + span * 0.4, b.y - 5 * b.scale, bx + span, b.y + flap);
      ctx.stroke();
    }

    const groundGrad = ctx.createLinearGradient(0, GROUND_Y - 30, 0, ARENA_HEIGHT);
    groundGrad.addColorStop(0, 'rgba(18, 10, 8, 0)');
    groundGrad.addColorStop(0.35, 'rgba(18, 10, 8, 0.22)');
    groundGrad.addColorStop(1, 'rgba(12, 8, 8, 0.48)');
    ctx.fillStyle = groundGrad;
    ctx.fillRect(0, GROUND_Y - 30, ARENA_WIDTH, ARENA_HEIGHT - GROUND_Y + 30);

    for (const m of this.motes) {
      const mx = (m.x + time * m.speedX) % ARENA_WIDTH;
      const my = (m.y + Math.sin(time * 1.4 + m.phase) * 18 + ARENA_HEIGHT) % (GROUND_Y - 20);
      const pulse = 0.55 + Math.sin(time * 2.5 + m.phase) * 0.45;
      ctx.fillStyle =
        stage.id === 'kahvehane' || stage.id === 'firin' || stage.id === 'cayhane'
          ? `rgba(255, 212, 130, ${m.alpha * pulse})`
          : stage.id === 'kasetci'
            ? `rgba(125, 232, 242, ${m.alpha * pulse * 0.85})`
            : `rgba(255, 224, 210, ${m.alpha * pulse * 0.88})`;
      ctx.beginPath();
      ctx.arc(mx, my, m.size, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawAtmosphereFinish(
    ctx: CanvasRenderingContext2D,
    stage: StageConfig,
    time: number,
  ): void {
    const pulse = 0.025 + Math.sin(time * 2.1) * 0.012;
    ctx.fillStyle = stage.lightingTint;
    ctx.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);

    const leftGlow = ctx.createRadialGradient(180, 260, 10, 180, 260, 380);
    leftGlow.addColorStop(0, `rgba(255, 190, 95, ${pulse + 0.04})`);
    leftGlow.addColorStop(1, 'rgba(255, 190, 95, 0)');
    ctx.fillStyle = leftGlow;
    ctx.fillRect(0, 0, 580, 620);
  }

  private drawSuperFlashOverlay(ctx: CanvasRenderingContext2D, world: FightingWorldState): void {
    ctx.save();
    ctx.fillStyle = 'rgba(10, 6, 18, 0.8)';
    ctx.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);

    const caster = world.fighters[world.superFlashSlot ?? 0];
    const cx = caster.x;
    const cy = caster.y - 125;

    ctx.strokeStyle = caster.config.palette.glow;
    ctx.lineWidth = 3.5;
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2 + world.timeElapsed * 4.5;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 60, cy + Math.sin(a) * 60);
      ctx.lineTo(cx + Math.cos(a) * 900, cy + Math.sin(a) * 900);
      ctx.stroke();
    }

    const burst = ctx.createRadialGradient(cx, cy, 8, cx, cy, 210);
    burst.addColorStop(0, 'rgba(255,255,255,0.92)');
    burst.addColorStop(0.38, caster.config.palette.glow);
    burst.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = burst;
    ctx.beginPath();
    ctx.arc(cx, cy, 210, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawShadow(ctx: CanvasRenderingContext2D, f: FighterRuntime): void {
    const heightRatio = Math.max(0.3, 1 - (GROUND_Y - f.y) / 360);
    const sizeMult = f.config.renderScale ?? 1;
    const rx = (f.action === 'ko' || f.action === 'knockdown' ? 115 : 88) * heightRatio * sizeMult;
    const ry = 18 * heightRatio * Math.min(1.35, sizeMult);
    ctx.save();
    const grad = ctx.createRadialGradient(f.x, GROUND_Y + 6, 6, f.x, GROUND_Y + 6, rx);
    grad.addColorStop(0, `rgba(14, 8, 6, ${0.65 * heightRatio})`);
    grad.addColorStop(0.62, `rgba(14, 8, 6, ${0.32 * heightRatio})`);
    grad.addColorStop(1, 'rgba(14, 8, 6, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(f.x, GROUND_Y + 6, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawSpriteFighter(
    ctx: CanvasRenderingContext2D,
    f: FighterRuntime,
    time: number,
  ): void {
    const spriteSet = preloadFighterSprites(f.config);
    const p = f.config.palette;
    const t = f.actionFrame;
    const isHitFlash = f.flashFrames > 0 && f.flashFrames % 2 === 0;

    // Pick the REAL hand-painted pose matching the exact combat frame!
    let activePose: ProcessedPose = spriteSet.idle;
    let offsetX = 0;
    let offsetY = 0;
    let scaleX = 1;
    let scaleY = 1;
    let rotate = 0;
    let showGuardShield = false;
    let showAfterimages = false;
    let attackBurst: { x: number; y: number; r: number; color: string; streakLen?: number } | null = null;
    let heightBoost = 1;

    const breath = Math.sin(time * 5.2 + f.slot * 1.9);

    switch (f.action) {
      case 'idle':
        activePose = spriteSet.idle;
        scaleY = 1 + breath * 0.014;
        scaleX = 1 - breath * 0.008;
        break;

      case 'walkForward': {
        const hasWalk = spriteSet.walkA.ready && spriteSet.walkB.ready && spriteSet.walkC.ready;
        const framesPerStep = f.config.walkSpeed >= 340 ? 6 : f.config.walkSpeed >= 305 ? 7 : 8;
        const walkPhase = Math.floor(t / framesPerStep) % 4;
        if (hasWalk) {
          const cycle = [spriteSet.walkA, spriteSet.walkB, spriteSet.walkC, spriteSet.walkB];
          activePose = cycle[walkPhase];
          // Smooth heel-lift during passing step (walkB)
          const phaseProgress = (t % framesPerStep) / framesPerStep;
          const arcLift = Math.sin(phaseProgress * Math.PI) * 3;
          offsetY = (walkPhase === 1 || walkPhase === 3 ? -5 : 0) - arcLift;
          rotate = 0.022;
        } else {
          activePose = spriteSet.idle;
          const w = Math.sin(time * 13);
          offsetY = -Math.abs(w) * 10;
          rotate = 0.055 + w * 0.02;
        }
        break;
      }

      case 'walkBack': {
        const hasWalk = spriteSet.walkA.ready && spriteSet.walkB.ready && spriteSet.walkC.ready;
        const framesPerStep = f.config.walkSpeed >= 340 ? 7 : f.config.walkSpeed >= 305 ? 8 : 9;
        const walkPhase = Math.floor(t / framesPerStep) % 4;
        if (hasWalk) {
          const revCycle = [spriteSet.walkC, spriteSet.walkB, spriteSet.walkA, spriteSet.walkB];
          activePose = revCycle[walkPhase];
          const phaseProgress = (t % framesPerStep) / framesPerStep;
          const arcLift = Math.sin(phaseProgress * Math.PI) * 2.4;
          offsetY = (walkPhase === 1 || walkPhase === 3 ? -4 : 0) - arcLift;
          rotate = -0.022;
        } else {
          activePose = spriteSet.idle;
          const w = Math.sin(time * 11.5);
          offsetY = -Math.abs(w) * 8;
          rotate = -0.05 + w * 0.018;
        }
        break;
      }

      case 'crouch':
        if (spriteSet.crouch.ready) {
          activePose = spriteSet.crouch;
          scaleY = 1 + breath * 0.012;
          scaleX = 1 - breath * 0.008;
        } else {
          activePose = spriteSet.idle;
          scaleY = 0.72;
          scaleX = 1.09;
          rotate = 0.04;
        }
        break;

      case 'crouchBlock':
        if (spriteSet.crouch.ready) {
          activePose = spriteSet.crouch;
          offsetX = -10;
          rotate = -0.04;
        } else {
          activePose = spriteSet.idle;
          scaleY = 0.7;
          scaleX = 1.07;
          rotate = -0.07;
          offsetX = -8;
        }
        showGuardShield = true;
        break;

      case 'jump':
        activePose = spriteSet.idle;
        offsetY = -6;
        rotate = f.vx * 0.00022;
        break;

      case 'block':
        activePose = spriteSet.idle;
        rotate = -0.08;
        offsetX = -12;
        scaleX = 0.98;
        scaleY = 0.98;
        showGuardShield = true;
        break;

      case 'lightPunch': {
        if (t < 3) {
          // Anticipation pull-back
          activePose = spriteSet.idle;
          offsetX = -10;
          rotate = -0.05;
        } else if (t <= 10) {
          // REAL full-extension punch sprite!
          activePose = spriteSet.punch.ready ? spriteSet.punch : spriteSet.idle;
          offsetX = 24;
          if (t >= 4 && t <= 7) {
            attackBurst = { x: 145, y: -178, r: 30, color: '#fef08a', streakLen: 75 };
          }
        } else {
          activePose = spriteSet.idle;
          offsetX = 6;
        }
        break;
      }

      case 'heavyPunch': {
        if (t < 6) {
          activePose = spriteSet.idle;
          offsetX = -18;
          rotate = -0.09;
          scaleX = 0.95;
        } else if (t <= 16) {
          // REAL full-extension heavy punch sprite + afterimages!
          activePose = spriteSet.punch.ready ? spriteSet.punch : spriteSet.idle;
          offsetX = 42;
          showAfterimages = t <= 12;
          if (t >= 7 && t <= 12) {
            attackBurst = { x: 168, y: -182, r: 48, color: p.glow, streakLen: 120 };
          }
        } else {
          activePose = spriteSet.idle;
          offsetX = 10;
        }
        break;
      }

      case 'lightKick': {
        if (t < 4) {
          activePose = spriteSet.idle;
          offsetX = -10;
          scaleY = 0.94;
        } else if (t <= 12) {
          // REAL high kick sprite!
          activePose = spriteSet.kick.ready ? spriteSet.kick : spriteSet.idle;
          offsetX = 26;
          if (f.config.id === 'ruzgar') {
            offsetY = -22; // Acrobatic flying kick lift!
          }
          if (t >= 5 && t <= 9) {
            attackBurst = { x: 148, y: -156, r: 32, color: '#fef08a', streakLen: 75 };
          }
        } else {
          activePose = spriteSet.idle;
        }
        break;
      }

      case 'heavyKick': {
        if (t < 7) {
          activePose = spriteSet.idle;
          offsetX = -18;
          scaleY = 0.9;
        } else if (t <= 18) {
          // REAL full-power high roundhouse/side kick sprite + afterimages!
          activePose = spriteSet.kick.ready ? spriteSet.kick : spriteSet.idle;
          offsetX = 42;
          showAfterimages = t <= 14;
          if (f.config.id === 'ruzgar') {
            offsetY = -42; // Rüzgar leaps into his signature flying kick!
          }
          if (t >= 9 && t <= 15) {
            attackBurst = { x: 170, y: -184, r: 52, color: p.glow, streakLen: 130 };
          }
        } else {
          activePose = spriteSet.idle;
        }
        break;
      }

      case 'special': {
        if (t < 8) {
          // Charge up energy glow in idle stance
          activePose = spriteSet.idle;
          offsetX = -14;
          scaleX = 0.96;
          attackBurst = { x: 74, y: -162, r: 22 + t * 3, color: p.glow };
        } else if (t <= 22) {
          // REAL two-handed Hadouken / throw / palm blast sprite!
          activePose = spriteSet.special.ready ? spriteSet.special : spriteSet.punch;
          offsetX = 32;
          if (t <= 15) {
            attackBurst = { x: 148, y: -172, r: 44, color: p.glow, streakLen: 65 };
          }
        } else {
          activePose = spriteSet.idle;
        }
        break;
      }

      case 'uppercut': {
        activePose = spriteSet.punch.ready ? spriteSet.punch : spriteSet.idle;
        offsetY = -20;
        rotate = -0.34;
        heightBoost = 1.04;
        showAfterimages = true;
        if (t >= 5 && t <= 18) {
          attackBurst = { x: 88, y: -236, r: 58, color: p.glow };
        }
        break;
      }

      case 'super': {
        if (t < 11) {
          activePose = spriteSet.idle;
          offsetX = -20;
          attackBurst = { x: 68, y: -160, r: 30 + t * 3.5, color: p.glow };
        } else {
          activePose = spriteSet.special.ready ? spriteSet.special : spriteSet.punch;
          offsetX = 52;
          heightBoost = 1.04;
          showAfterimages = true;
          attackBurst = { x: 158, y: -168, r: 66, color: p.glow, streakLen: 150 };
        }
        break;
      }

      case 'hit':
        activePose = spriteSet.koHit.ready ? spriteSet.koHit : spriteSet.idle;
        offsetX = -18;
        rotate = spriteSet.koHit.ready ? -0.04 : -0.2;
        break;

      case 'knockdown':
      case 'ko': {
        const hasKo = spriteSet.koHit.ready && spriteSet.koFall.ready && spriteSet.koDown.ready;
        if (hasKo) {
          const isGrounded = f.y >= GROUND_Y - 12 && (f.vy >= -40 || t > 26);
          if (t < 8) {
            // 1. Devastating stagger recoil frame
            activePose = spriteSet.koHit;
            offsetX = -16;
            offsetY = 0;
          } else if (!isGrounded && t < 38) {
            // 2. Tumbling backwards mid-air
            activePose = spriteSet.koFall;
            offsetX = -22;
            offsetY = -6;
          } else {
            // 3. Lying completely flat knocked out on the cobblestone street
            activePose = spriteSet.koDown;
            offsetX = -24;
            offsetY = 6;
          }
          rotate = 0;
        } else {
          activePose = spriteSet.idle;
          const fallAngle = Math.min(Math.PI * 0.48, t * 0.15);
          rotate = -fallAngle;
          offsetY = Math.min(34, t * 4);
          offsetX = -18;
        }
        break;
      }

      case 'getUp': {
        activePose = spriteSet.koFall.ready && t < 6 ? spriteSet.koFall : spriteSet.idle;
        const progress = Math.min(1, t / 14);
        scaleY = 0.72 + progress * 0.28;
        scaleX = 1.06 - progress * 0.06;
        break;
      }

      case 'victory': {
        activePose = spriteSet.special.ready && Math.floor(time * 2.5) % 2 === 0 ? spriteSet.special : spriteSet.idle;
        const bounce = Math.abs(Math.sin(time * 5.8)) * 12;
        offsetY = -bounce;
        break;
      }
    }

    // Fallback to idle if chosen pose is still decoding
    const drawPose = activePose.ready ? activePose : spriteSet.idle;

    // Uniform CPS-1 arcade pixel scale across ALL poses (keeps lying-flat KO bodies exact same size as standing!)
    const baseHeight =
      (f.config.id === 'kemal' ? 286 : f.config.id === 'huseyin' ? 282 : 274) *
      (f.config.renderScale ?? 1) *
      heightBoost;
    const pixelScale = baseHeight / (ARCADE_PIXEL_HEIGHT + 2);
    const drawW = drawPose.ready ? Math.round(drawPose.width * pixelScale) : Math.round(baseHeight * 0.72);
    const drawH = drawPose.ready ? Math.round(drawPose.height * pixelScale) : Math.round(baseHeight);
    const anchorOffsetX = Math.round(-drawW * drawPose.anchorX);

    ctx.save();
    ctx.translate(Math.round(f.x), Math.round(f.y));
    ctx.scale(f.facing, 1);

    // Super-ready glowing aura behind fighter
    if (f.superMeter >= 100) {
      const auraPulse = 0.28 + Math.sin(time * 10) * 0.14;
      const aura = ctx.createRadialGradient(0, -125, 18, 0, -125, 150);
      aura.addColorStop(0, `rgba(245, 166, 35, ${auraPulse})`);
      aura.addColorStop(0.55, `rgba(245, 120, 25, ${auraPulse * 0.42})`);
      aura.addColorStop(1, 'rgba(245, 166, 35, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, -125, 150, 0, Math.PI * 2);
      ctx.fill();
    }

    if (drawPose.ready) {
      // Disable smoothing strictly for fighter sprites so every CPS-1 pixel stays razor-sharp!
      ctx.imageSmoothingEnabled = false;

      // Dynamic afterimages on heavy attacks, uppercuts & supers
      if (showAfterimages) {
        for (const ghostOffset of [-52, -26]) {
          ctx.save();
          ctx.imageSmoothingEnabled = false;
          ctx.globalAlpha = ghostOffset === -52 ? 0.18 : 0.34;
          ctx.translate(Math.round(offsetX + ghostOffset), Math.round(offsetY));
          ctx.rotate(rotate * 0.85);
          ctx.scale(scaleX, scaleY);
          ctx.drawImage(drawPose.flashCanvas, anchorOffsetX, -drawH, drawW, drawH);
          ctx.restore();
        }
      }

      // Main crisp 1991 Street Fighter II pixelated action pose planted on the cobblestone floor
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.translate(Math.round(offsetX), Math.round(offsetY));
      ctx.rotate(rotate);
      ctx.scale(scaleX, scaleY);

      const imgToDraw = isHitFlash ? drawPose.flashCanvas : drawPose.canvas;
      ctx.drawImage(imgToDraw, anchorOffsetX, -drawH, drawW, drawH);
      ctx.restore();

      ctx.imageSmoothingEnabled = true;
    } else {
      ctx.fillStyle = 'rgba(24, 15, 12, 0.65)';
      ctx.beginPath();
      ctx.ellipse(0, -120, 52, 118, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Glowing impact flare & smear line
    if (attackBurst) {
      if (attackBurst.streakLen) {
        const smearGrad = ctx.createLinearGradient(
          attackBurst.x - attackBurst.streakLen,
          attackBurst.y,
          attackBurst.x + 18,
          attackBurst.y,
        );
        smearGrad.addColorStop(0, 'rgba(255,255,255,0)');
        smearGrad.addColorStop(0.65, attackBurst.color);
        smearGrad.addColorStop(1, 'rgba(255,255,255,0.92)');
        ctx.save();
        ctx.globalAlpha = 0.68;
        ctx.fillStyle = smearGrad;
        ctx.beginPath();
        ctx.moveTo(attackBurst.x - attackBurst.streakLen, attackBurst.y - 14);
        ctx.quadraticCurveTo(attackBurst.x - 10, attackBurst.y - 30, attackBurst.x + 20, attackBurst.y);
        ctx.quadraticCurveTo(attackBurst.x - 10, attackBurst.y + 30, attackBurst.x - attackBurst.streakLen, attackBurst.y + 14);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      const burstGrad = ctx.createRadialGradient(
        attackBurst.x,
        attackBurst.y,
        4,
        attackBurst.x,
        attackBurst.y,
        attackBurst.r,
      );
      burstGrad.addColorStop(0, 'rgba(255,255,255,0.96)');
      burstGrad.addColorStop(0.45, attackBurst.color);
      burstGrad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = burstGrad;
      ctx.beginPath();
      ctx.arc(attackBurst.x, attackBurst.y, attackBurst.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Translucent curved guard shield when blocking
    if (showGuardShield) {
      const sy = f.action === 'crouchBlock' ? -98 : -160;
      const gGrad = ctx.createRadialGradient(54, sy, 6, 54, sy, 52);
      gGrad.addColorStop(0, 'rgba(224, 242, 254, 0.5)');
      gGrad.addColorStop(0.65, 'rgba(56, 189, 248, 0.3)');
      gGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = gGrad;
      ctx.beginPath();
      ctx.arc(54, sy, 52, -Math.PI * 0.5, Math.PI * 0.5);
      ctx.fill();
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.95)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(54, sy, 44, -Math.PI * 0.45, Math.PI * 0.45);
      ctx.stroke();
    }

    ctx.restore();

    // Crisp 1P / 2P indicator chevron floating cleanly above fighter's head
    ctx.save();
    ctx.translate(f.x, f.y + offsetY - drawH * scaleY - 18);
    ctx.fillStyle = f.slot === 0 ? '#f5a623' : '#38bdf8';
    ctx.strokeStyle = '#160c0a';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(0, 12);
    ctx.lineTo(-9, 0);
    ctx.lineTo(9, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private drawProjectile(ctx: CanvasRenderingContext2D, p: Projectile, time: number): void {
    ctx.save();
    ctx.translate(p.x, p.y);

    const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, p.radius * 2);
    glow.addColorStop(0, 'rgba(255,255,255,0.88)');
    glow.addColorStop(0.45, p.color);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, p.radius * 2, 0, Math.PI * 2);
    ctx.fill();

    if (p.type === 'pide') {
      ctx.rotate(p.rotation);
      const crust = ctx.createLinearGradient(-p.radius, 0, p.radius, 0);
      crust.addColorStop(0, '#92400e');
      crust.addColorStop(0.5, '#f59e0b');
      crust.addColorStop(1, '#b45309');
      ctx.fillStyle = crust;
      ctx.strokeStyle = '#451a03';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-p.radius * 1.25, 0);
      ctx.quadraticCurveTo(0, -p.radius * 0.9, p.radius * 1.25, 0);
      ctx.quadraticCurveTo(0, p.radius * 0.9, -p.radius * 1.25, 0);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.ellipse(0, 0, p.radius * 0.72, p.radius * 0.34, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#b91c1c';
      ctx.beginPath();
      ctx.arc(-6, -2, 3.5, 0, Math.PI * 2);
      ctx.arc(6, 2, 3.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.type === 'wave') {
      ctx.scale(Math.sign(p.vx) || 1, 1);
      const wGrad = ctx.createRadialGradient(4, 0, 2, 0, 0, p.radius);
      wGrad.addColorStop(0, '#ffffff');
      wGrad.addColorStop(0.55, '#bae6fd');
      wGrad.addColorStop(1, '#0284c7');
      ctx.fillStyle = wGrad;
      ctx.strokeStyle = '#0369a1';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.arc(0, 0, p.radius, -Math.PI * 0.55, Math.PI * 0.55);
      ctx.quadraticCurveTo(6, 0, 0, -p.radius * 0.98);
      ctx.fill();
      ctx.stroke();
    } else if (p.type === 'tea') {
      ctx.rotate(Math.sin(time * 18) * 0.25);
      ctx.fillStyle = 'rgba(255,255,255,0.88)';
      ctx.strokeStyle = '#1c120d';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-12, -p.radius * 0.95);
      ctx.quadraticCurveTo(-7, 0, -15, p.radius * 0.85);
      ctx.lineTo(15, p.radius * 0.85);
      ctx.quadraticCurveTo(7, 0, 12, -p.radius * 0.95);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      const teaGrad = ctx.createLinearGradient(0, -6, 0, p.radius * 0.72);
      teaGrad.addColorStop(0, '#ef4444');
      teaGrad.addColorStop(0.45, '#b91c1c');
      teaGrad.addColorStop(1, '#7f1d1d');
      ctx.fillStyle = teaGrad;
      ctx.beginPath();
      ctx.moveTo(-9, -6);
      ctx.quadraticCurveTo(-6, 4, -12, p.radius * 0.72);
      ctx.lineTo(12, p.radius * 0.72);
      ctx.quadraticCurveTo(6, 4, 9, -6);
      ctx.closePath();
      ctx.fill();
    } else if (p.type === 'keys') {
      ctx.rotate(p.rotation);
      // Red leather Turkish keychain tassel + brass ring + two spinning keys
      ctx.fillStyle = '#b91c1c';
      ctx.strokeStyle = '#140b08';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-p.radius * 0.2, 0);
      ctx.lineTo(-p.radius * 1.1, -7);
      ctx.lineTo(-p.radius * 1.1, 7);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(-4, 0, p.radius * 0.38, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#fde047';
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 2;
      // Key 1
      ctx.fillRect(2, -5, p.radius * 0.92, 6);
      ctx.strokeRect(2, -5, p.radius * 0.92, 6);
      ctx.fillRect(p.radius * 0.58, 1, 5, 6);
      ctx.fillRect(p.radius * 0.78, 1, 5, 5);
      // Key 2 angled
      ctx.save();
      ctx.rotate(0.55);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(2, -2, p.radius * 0.78, 5);
      ctx.strokeRect(2, -2, p.radius * 0.78, 5);
      ctx.restore();
    } else if (p.type === 'plane') {
      ctx.scale(Math.sign(p.vx) || 1, 1);
      // Jet flame exhaust
      ctx.fillStyle = '#fb923c';
      ctx.beginPath();
      ctx.moveTo(-p.radius * 1.0, -5);
      ctx.lineTo(-p.radius * (1.8 + Math.sin(time * 40) * 0.25), 0);
      ctx.lineTo(-p.radius * 1.0, 5);
      ctx.closePath();
      ctx.fill();
      // Gleaming miniature jetliner fuselage
      ctx.fillStyle = '#f8fafc';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(p.radius * 1.35, 0);
      ctx.quadraticCurveTo(p.radius * 0.55, -p.radius * 0.42, -p.radius * 1.0, -p.radius * 0.26);
      ctx.lineTo(-p.radius * 1.0, p.radius * 0.28);
      ctx.quadraticCurveTo(p.radius * 0.55, p.radius * 0.36, p.radius * 1.35, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Red tail fin & blue wing stripe
      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.moveTo(-p.radius * 0.55, -p.radius * 0.24);
      ctx.lineTo(-p.radius * 1.15, -p.radius * 0.85);
      ctx.lineTo(-p.radius * 0.96, -p.radius * 0.24);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#0284c7';
      ctx.beginPath();
      ctx.moveTo(p.radius * 0.25, 0);
      ctx.lineTo(-p.radius * 0.5, p.radius * 0.65);
      ctx.lineTo(-p.radius * 0.22, 0);
      ctx.closePath();
      ctx.fill();
      // Cockpit window
      ctx.fillStyle = '#0c4a6e';
      ctx.fillRect(p.radius * 0.55, -5, 9, 4);
    } else if (p.type === 'wheel') {
      ctx.rotate(p.rotation);
      // Chrome rim & dark rubber road-bike tire
      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, p.radius * 1.05, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Inner cutout sky/glow ring
      ctx.fillStyle = 'rgba(34, 211, 238, 0.25)';
      ctx.beginPath();
      ctx.arc(0, 0, p.radius * 0.78, 0, Math.PI * 2);
      ctx.fill();

      // Bright teal/chrome rim
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, p.radius * 0.8, 0, Math.PI * 2);
      ctx.stroke();

      // Spinning chrome spokes
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1.8;
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(ang) * p.radius * 0.78, Math.sin(ang) * p.radius * 0.78);
        ctx.stroke();
      }

      // Yellow hubcap center
      ctx.fillStyle = '#facc15';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (p.type === 'beachball') {
      ctx.rotate(p.rotation);
      const colors = ['#f43f5e', '#facc15', '#38bdf8', '#ffffff', '#14b8a6', '#ffffff'];
      for (let i = 0; i < 6; i++) {
        ctx.fillStyle = colors[i];
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, p.radius, (i * Math.PI) / 3, ((i + 1) * Math.PI) / 3);
        ctx.closePath();
        ctx.fill();
      }
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(0, 0, p.radius, 0, Math.PI * 2);
      ctx.stroke();
      // White center circle
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, p.radius * 0.28, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.rotate(p.rotation);
      ctx.fillStyle = '#0f766e';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2.8;
      this.roundRect(ctx, -p.radius, -p.radius * 0.68, p.radius * 2, p.radius * 1.36, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(-p.radius * 0.78, -p.radius * 0.42, p.radius * 1.56, p.radius * 0.56);
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.arc(-p.radius * 0.36, -p.radius * 0.14, 5, 0, Math.PI * 2);
      ctx.arc(p.radius * 0.36, -p.radius * 0.14, 5, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  private drawParticle(ctx: CanvasRenderingContext2D, pt: Particle): void {
    const alpha = Math.max(0, pt.life / pt.maxLife);
    ctx.save();
    ctx.globalAlpha = alpha;
    if (pt.shape === 'ring') {
      ctx.strokeStyle = pt.color;
      ctx.lineWidth = 4 * alpha + 1;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
      ctx.stroke();
    } else if (pt.shape === 'spark') {
      ctx.strokeStyle = pt.color;
      ctx.lineWidth = pt.size;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(pt.x, pt.y);
      ctx.lineTo(pt.x - pt.vx * 0.036, pt.y - pt.vy * 0.036);
      ctx.stroke();
    } else {
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size * (pt.shape === 'steam' ? 1.5 - alpha * 0.5 : alpha), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawCallout(ctx: CanvasRenderingContext2D, c: FloatingCallout): void {
    const alpha = Math.min(1, (c.life / c.maxLife) * 1.8);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(c.x, c.y);
    ctx.scale(c.scale, c.scale);
    ctx.font = '900 34px "Big Shoulders Display", Impact, sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#140b09';
    ctx.strokeText(c.text, 0, 0);
    ctx.fillStyle = c.color;
    ctx.fillText(c.text, 0, 0);
    ctx.restore();
  }

  private roundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
  ): void {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }
}
