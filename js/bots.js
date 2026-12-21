import * as THREE from 'three';
import { resolveCircleCollision } from './map.js';
import { audioEngine } from './audio.js';

const ALPHA_NAMES = ['Viper-1', 'Ghost-2', 'Reaper-3', 'Kestrel-4'];
const BRAVO_NAMES = ['Kobra-X', 'Jackal-7', 'Valkyrie', 'Shadow-9', 'Phantom-5'];

const DIFF_CONFIG = {
  easy:    { react: 0.72, spread: 0.13, fireMul: 1.55, speed: 4.3, dmgMul: 0.65 },
  normal:  { react: 0.45, spread: 0.085, fireMul: 1.25, speed: 5.0, dmgMul: 0.85 },
  hard:    { react: 0.28, spread: 0.055, fireMul: 1.0,  speed: 5.6, dmgMul: 1.05 },
  veteran: { react: 0.16, spread: 0.032, fireMul: 0.82, speed: 6.1, dmgMul: 1.22 }
};

// Pre-allocated scratch vectors (zero per-frame GC allocation)
const _playerEye = new THREE.Vector3();
const _eye = new THREE.Vector3();
const _otherEye = new THREE.Vector3();
const _losDir = new THREE.Vector3();
const _shotEnd = new THREE.Vector3();
const _toBot = new THREE.Vector3();
const _playerRight = new THREE.Vector3();

function createSharedBotAssets() {
  const geo = {
    leg: new THREE.BoxGeometry(0.19, 0.78, 0.22),
    torso: new THREE.BoxGeometry(0.48, 0.66, 0.28),
    vest: new THREE.BoxGeometry(0.52, 0.46, 0.32),
    band: new THREE.BoxGeometry(0.56, 0.08, 0.14),
    arm: new THREE.BoxGeometry(0.15, 0.54, 0.16),
    head: new THREE.BoxGeometry(0.28, 0.28, 0.28),
    helmet: new THREE.BoxGeometry(0.32, 0.16, 0.32),
    visor: new THREE.BoxGeometry(0.26, 0.07, 0.06),
    rifle: new THREE.BoxGeometry(0.08, 0.10, 0.62),
    flash: new THREE.SphereGeometry(0.10, 5, 5)
  };

  // MeshLambertMaterial: jauh lebih ringan di GPU HP dibanding MeshStandardMaterial
  const mat = {
    alphaUniform: new THREE.MeshLambertMaterial({ color: 0x1e3a5f }),
    bravoUniform: new THREE.MeshLambertMaterial({ color: 0x4c1d24 }),
    vest: new THREE.MeshLambertMaterial({ color: 0x1f252e }),
    skin: new THREE.MeshLambertMaterial({ color: 0xc69977 }),
    alphaAccent: new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
    bravoAccent: new THREE.MeshBasicMaterial({ color: 0xef4444 }),
    gun: new THREE.MeshLambertMaterial({ color: 0x151920 }),
    flash: new THREE.MeshBasicMaterial({ color: 0xffd166 })
  };

  return { geo, mat };
}

function createSoldierModel(botId, team, assets) {
  const root = new THREE.Group();
  const isAlpha = team === 'alpha';
  const uniformMat = isAlpha ? assets.mat.alphaUniform : assets.mat.bravoUniform;
  const accentMat = isAlpha ? assets.mat.alphaAccent : assets.mat.bravoAccent;
  const { geo, mat } = assets;

  const hitMeshes = [];
  const makePart = (geometry, material, x, y, z, hitbox) => {
    const m = new THREE.Mesh(geometry, material);
    m.position.set(x, y, z);
    m.userData = { botId, hitbox };
    root.add(m);
    if (hitbox) hitMeshes.push(m);
    return m;
  };

  const legL = makePart(geo.leg, uniformMat, -0.14, 0.39, 0, 'limb');
  const legR = makePart(geo.leg, uniformMat,  0.14, 0.39, 0, 'limb');

  makePart(geo.torso, uniformMat, 0, 1.10, 0, 'body');
  makePart(geo.vest, mat.vest, 0, 1.12, 0, 'body');
  makePart(geo.band, accentMat, 0, 1.36, 0, 'body');

  makePart(geo.arm, uniformMat, -0.32, 1.12, 0.06, 'limb');
  makePart(geo.arm, uniformMat,  0.32, 1.12, 0.12, 'limb');

  makePart(geo.head, mat.skin, 0, 1.58, 0, 'head');
  makePart(geo.helmet, mat.vest, 0, 1.68, 0, 'head');
  makePart(geo.visor, accentMat, 0, 1.60, 0.14, 'head');

  const rifle = new THREE.Mesh(geo.rifle, mat.gun);
  rifle.position.set(0.24, 1.14, 0.36);
  root.add(rifle);

  const flash = new THREE.Mesh(geo.flash, mat.flash);
  flash.position.set(0.24, 1.15, 0.72);
  flash.visible = false;
  root.add(flash);

  return { root, hitMeshes, legL, legR, flash };
}

export class BotManager {
  constructor(scene, mapData, difficulty, callbacks) {
    this.scene = scene;
    this.mapData = mapData;
    this.diff = DIFF_CONFIG[difficulty] || DIFF_CONFIG.normal;
    this.cb = callbacks;
    this.bots = [];
    this.raycaster = new THREE.Raycaster();
    this.assets = createSharedBotAssets();
    this._enemyHitMeshes = [];
    this._hitCacheDirty = true;

    let id = 0;
    ALPHA_NAMES.forEach((name, idx) => {
      this._createBot(id++, name, 'alpha', mapData.alphaSpawns[idx % mapData.alphaSpawns.length]);
    });
    BRAVO_NAMES.forEach((name, idx) => {
      this._createBot(id++, name, 'bravo', mapData.bravoSpawns[idx % mapData.bravoSpawns.length]);
    });
  }

  _createBot(id, name, team, spawnPos) {
    const model = createSoldierModel(id, team, this.assets);
    model.root.position.copy(spawnPos);
    this.scene.add(model.root);

    this.bots.push({
      id,
      name,
      team,
      weaponId: id % 3 === 0 ? 'mp7' : 'm4a1',
      model,
      hp: 100,
      alive: true,
      respawnTimer: 0,
      kills: 0,
      deaths: 0,
      waypointIdx: Math.floor(Math.random() * this.mapData.waypoints.length),
      fireCooldown: 0.4 + Math.random() * 0.5,
      reactTimer: 0,
      // Staggered scan timer agar tidak semua bot raycast di frame yang sama
      scanTimer: id * 0.024,
      cachedTarget: null,
      strafeDir: Math.random() > 0.5 ? 1 : -1,
      strafeSwap: 1.2 + Math.random(),
      walkPhase: Math.random() * 6,
      flashTimer: 0,
      radarReveal: 0
    });
  }

  getEnemyHitMeshes() {
    if (this._hitCacheDirty) {
      this._enemyHitMeshes.length = 0;
      for (let i = 0; i < this.bots.length; i++) {
        const b = this.bots[i];
        if (b.alive && b.team === 'bravo') {
          const hm = b.model.hitMeshes;
          for (let j = 0; j < hm.length; j++) {
            this._enemyHitMeshes.push(hm[j]);
          }
        }
      }
      this._hitCacheDirty = false;
    }
    return this._enemyHitMeshes;
  }

  getBotById(id) {
    return this.bots[id] || null;
  }

  damageBot(bot, amount, attackerName, attackerTeam, weaponName, isHeadshot, isPlayerAttacker = false) {
    if (!bot.alive) return false;
    bot.hp -= amount;
    if (bot.hp <= 0) {
      bot.alive = false;
      bot.hp = 0;
      bot.deaths += 1;
      bot.respawnTimer = 3.5;
      bot.cachedTarget = null;
      bot.model.root.rotation.x = -Math.PI / 2;
      bot.model.root.position.y = 0.2;
      bot.model.flash.visible = false;
      if (bot.team === 'bravo') this._hitCacheDirty = true;

      if (this.cb.onBotKilled) {
        this.cb.onBotKilled(bot, attackerName, attackerTeam, weaponName, isHeadshot, isPlayerAttacker);
      }
      return true;
    }
    return false;
  }

  _hasLineOfSight(fromPos, toPos, dist) {
    if (dist < 0.5) return true;
    _losDir.subVectors(toPos, fromPos).multiplyScalar(1 / dist);
    this.raycaster.set(fromPos, _losDir);
    this.raycaster.far = dist - 0.3;
    const hits = this.raycaster.intersectObjects(this.mapData.colliderMeshes, false);
    return hits.length === 0;
  }

  _scanTarget(bot, eye, playerState) {
    let bestTarget = null;
    let bestDist = 34;

    if (bot.team === 'bravo' && playerState.alive) {
      const d = eye.distanceTo(_playerEye);
      if (d < bestDist && this._hasLineOfSight(eye, _playerEye, d)) {
        bestDist = d;
        bestTarget = 'player';
      }
    }

    for (let j = 0; j < this.bots.length; j++) {
      const other = this.bots[j];
      if (!other.alive || other.team === bot.team) continue;
      const op = other.model.root.position;
      _otherEye.set(op.x, 1.45, op.z);
      const d = eye.distanceTo(_otherEye);
      if (d < bestDist && this._hasLineOfSight(eye, _otherEye, d)) {
        bestDist = d;
        bestTarget = other;
      }
    }

    return bestTarget;
  }

  update(dt, playerState) {
    _playerEye.set(playerState.pos.x, playerState.pos.y + 1.45, playerState.pos.z);
    _playerRight.set(Math.cos(playerState.yaw), 0, -Math.sin(playerState.yaw));

    for (let i = 0; i < this.bots.length; i++) {
      const bot = this.bots[i];

      if (bot.flashTimer > 0) {
        bot.flashTimer -= dt;
        if (bot.flashTimer <= 0) bot.model.flash.visible = false;
      }
      if (bot.radarReveal > 0) bot.radarReveal -= dt;

      if (!bot.alive) {
        bot.respawnTimer -= dt;
        if (bot.respawnTimer <= 0) {
          const spawns = bot.team === 'alpha' ? this.mapData.alphaSpawns : this.mapData.bravoSpawns;
          const sp = spawns[Math.floor(Math.random() * spawns.length)];
          bot.model.root.position.set(sp.x + (Math.random() - 0.5) * 2, 0, sp.z + (Math.random() - 0.5) * 2);
          bot.model.root.rotation.set(0, bot.team === 'alpha' ? Math.PI : 0, 0);
          bot.hp = 100;
          bot.alive = true;
          bot.cachedTarget = null;
          bot.waypointIdx = Math.floor(Math.random() * this.mapData.waypoints.length);
          if (bot.team === 'bravo') this._hitCacheDirty = true;
        }
        continue;
      }

      const pos = bot.model.root.position;
      _eye.set(pos.x, 1.45, pos.z);

      // Throttled LOS target scan (~5-6x per second per bot)
      bot.scanTimer -= dt;
      if (bot.scanTimer <= 0) {
        bot.scanTimer = 0.17 + Math.random() * 0.05;
        bot.cachedTarget = this._scanTarget(bot, _eye, playerState);
      } else if (bot.cachedTarget === 'player') {
        if (!playerState.alive) bot.cachedTarget = null;
      } else if (bot.cachedTarget && !bot.cachedTarget.alive) {
        bot.cachedTarget = null;
      }

      const target = bot.cachedTarget;

      if (target) {
        const isPlayer = target === 'player';
        const tx = isPlayer ? _playerEye.x : target.model.root.position.x;
        const ty = isPlayer ? _playerEye.y : 1.45;
        const tz = isPlayer ? _playerEye.z : target.model.root.position.z;

        const dx = tx - pos.x;
        const dz = tz - pos.z;
        const dist = Math.hypot(dx, dz);
        bot.model.root.rotation.y = Math.atan2(dx, dz);

        // Tactical strafe
        bot.strafeSwap -= dt;
        if (bot.strafeSwap <= 0) {
          bot.strafeDir *= -1;
          bot.strafeSwap = 0.8 + Math.random() * 1.1;
        }
        const ry = bot.model.root.rotation.y;
        const strafeStep = this.diff.speed * 0.52 * bot.strafeDir * dt;
        pos.x += Math.cos(ry) * strafeStep;
        pos.z += -Math.sin(ry) * strafeStep;

        // Shoot after reaction delay
        bot.reactTimer += dt;
        bot.fireCooldown -= dt;
        if (bot.reactTimer >= this.diff.react && bot.fireCooldown <= 0) {
          bot.fireCooldown = (0.18 + Math.random() * 0.14) * this.diff.fireMul;
          bot.model.flash.visible = true;
          bot.flashTimer = 0.055;
          bot.radarReveal = 1.6;

          const distToPlayer = pos.distanceTo(playerState.pos);
          if (distToPlayer < 48) {
            _toBot.subVectors(pos, playerState.pos).normalize();
            const pan = _toBot.dot(_playerRight);
            audioEngine.playShoot(bot.weaponId, distToPlayer, pan);
          }

          const spreadDist = this.diff.spread * dist;
          _shotEnd.set(
            tx + (Math.random() - 0.5) * spreadDist,
            ty + (Math.random() - 0.5) * spreadDist * 0.7,
            tz + (Math.random() - 0.5) * spreadDist
          );
          if (this.cb.spawnTracer) {
            this.cb.spawnTracer(_eye, _shotEnd, bot.team === 'alpha' ? 'alpha' : 'bravo');
          }

          const hitChance = Math.max(0.14, (0.62 - dist * 0.011) / (this.diff.spread * 11));
          if (Math.random() < hitChance) {
            const dmg = Math.round((11 + Math.random() * 7) * this.diff.dmgMul);
            if (isPlayer) {
              if (this.cb.onPlayerHit) this.cb.onPlayerHit(dmg, bot.name, pos);
            } else {
              const isHs = Math.random() < 0.16;
              const died = this.damageBot(
                target,
                isHs ? dmg * 2.2 : dmg,
                bot.name,
                bot.team,
                bot.weaponId.toUpperCase(),
                isHs,
                false
              );
              if (died) bot.kills += 1;
            }
          }
        }
      } else {
        bot.reactTimer = Math.max(0, bot.reactTimer - dt * 2);
        const wp = this.mapData.waypoints[bot.waypointIdx];
        const dx = wp.x - pos.x;
        const dz = wp.z - pos.z;
        const dist = Math.hypot(dx, dz);

        if (dist < 1.8) {
          bot.waypointIdx = Math.floor(Math.random() * this.mapData.waypoints.length);
        } else {
          const step = this.diff.speed * dt;
          pos.x += (dx / dist) * step;
          pos.z += (dz / dist) * step;
          bot.model.root.rotation.y = Math.atan2(dx, dz);
        }
      }

      resolveCircleCollision(pos, 0.48, this.mapData.colliders, 0);

      bot.walkPhase += dt * 10;
      const swing = Math.sin(bot.walkPhase) * 0.35;
      bot.model.legL.rotation.x = swing;
      bot.model.legR.rotation.x = -swing;
    }
  }

  destroy() {
    Object.values(this.assets.geo).forEach((g) => g.dispose());
    Object.values(this.assets.mat).forEach((m) => m.dispose());
  }
}
