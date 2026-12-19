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

function createSoldierModel(botId, team) {
  const root = new THREE.Group();
  const isAlpha = team === 'alpha';
  const uniformMat = new THREE.MeshStandardMaterial({
    color: isAlpha ? 0x1e3a5f : 0x4c1d24,
    roughness: 0.78
  });
  const vestMat = new THREE.MeshStandardMaterial({
    color: 0x1f252e,
    roughness: 0.65,
    metalness: 0.25
  });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xc69977, roughness: 0.8 });
  const accentMat = new THREE.MeshBasicMaterial({ color: isAlpha ? 0x38bdf8 : 0xef4444 });
  const gunMat = new THREE.MeshStandardMaterial({ color: 0x151920, roughness: 0.4, metalness: 0.7 });

  const hitMeshes = [];
  const makePart = (geo, mat, x, y, z, hitbox) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.userData = { botId, hitbox };
    root.add(m);
    if (hitbox) hitMeshes.push(m);
    return m;
  };

  // Legs
  const legL = makePart(new THREE.BoxGeometry(0.19, 0.78, 0.22), uniformMat, -0.14, 0.39, 0, 'limb');
  const legR = makePart(new THREE.BoxGeometry(0.19, 0.78, 0.22), uniformMat,  0.14, 0.39, 0, 'limb');

  // Torso + Tactical Vest
  makePart(new THREE.BoxGeometry(0.48, 0.66, 0.28), uniformMat, 0, 1.10, 0, 'body');
  makePart(new THREE.BoxGeometry(0.52, 0.46, 0.32), vestMat, 0, 1.12, 0, 'body');
  // Team shoulder bands
  makePart(new THREE.BoxGeometry(0.56, 0.08, 0.14), accentMat, 0, 1.36, 0, 'body');

  // Arms
  makePart(new THREE.BoxGeometry(0.15, 0.54, 0.16), uniformMat, -0.32, 1.12, 0.06, 'limb');
  makePart(new THREE.BoxGeometry(0.15, 0.54, 0.16), uniformMat,  0.32, 1.12, 0.12, 'limb');

  // Head + Tactical Helmet + Glowing Team Visor
  makePart(new THREE.BoxGeometry(0.28, 0.28, 0.28), skinMat, 0, 1.58, 0, 'head');
  makePart(new THREE.BoxGeometry(0.32, 0.16, 0.32), vestMat, 0, 1.68, 0, 'head');
  makePart(new THREE.BoxGeometry(0.26, 0.07, 0.06), accentMat, 0, 1.60, 0.14, 'head');

  // Bot Rifle + Muzzle Flash
  const rifle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.10, 0.62), gunMat);
  rifle.position.set(0.24, 1.14, 0.36);
  root.add(rifle);

  const flash = new THREE.Mesh(
    new THREE.SphereGeometry(0.10, 6, 6),
    new THREE.MeshBasicMaterial({ color: 0xffd166 })
  );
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

    let id = 0;
    ALPHA_NAMES.forEach((name, idx) => {
      this._createBot(id++, name, 'alpha', mapData.alphaSpawns[idx % mapData.alphaSpawns.length]);
    });
    BRAVO_NAMES.forEach((name, idx) => {
      this._createBot(id++, name, 'bravo', mapData.bravoSpawns[idx % mapData.bravoSpawns.length]);
    });
  }

  _createBot(id, name, team, spawnPos) {
    const model = createSoldierModel(id, team);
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
      strafeDir: Math.random() > 0.5 ? 1 : -1,
      strafeSwap: 1.2 + Math.random(),
      walkPhase: Math.random() * 6,
      flashTimer: 0,
      radarReveal: 0
    });
  }

  getEnemyHitMeshes() {
    const list = [];
    for (const b of this.bots) {
      if (b.alive && b.team === 'bravo') {
        for (const m of b.model.hitMeshes) list.push(m);
      }
    }
    return list;
  }

  getBotById(id) {
    return this.bots.find((b) => b.id === id);
  }

  damageBot(bot, amount, attackerName, attackerTeam, weaponName, isHeadshot, isPlayerAttacker = false) {
    if (!bot.alive) return false;
    bot.hp -= amount;
    if (bot.hp <= 0) {
      bot.alive = false;
      bot.hp = 0;
      bot.deaths += 1;
      bot.respawnTimer = 3.5;
      bot.model.root.rotation.x = -Math.PI / 2;
      bot.model.root.position.y = 0.2;
      bot.model.flash.visible = false;

      if (this.cb.onBotKilled) {
        this.cb.onBotKilled(bot, attackerName, attackerTeam, weaponName, isHeadshot, isPlayerAttacker);
      }
      return true;
    }
    return false;
  }

  _hasLineOfSight(fromPos, toPos) {
    const dir = new THREE.Vector3().subVectors(toPos, fromPos);
    const dist = dir.length();
    if (dist < 0.5) return true;
    dir.normalize();
    this.raycaster.set(fromPos, dir);
    this.raycaster.far = dist - 0.3;
    const hits = this.raycaster.intersectObjects(this.mapData.colliderMeshes, false);
    return hits.length === 0;
  }

  update(dt, playerState) {
    const playerEye = new THREE.Vector3(playerState.pos.x, playerState.pos.y + 1.45, playerState.pos.z);

    for (const bot of this.bots) {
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
          bot.waypointIdx = Math.floor(Math.random() * this.mapData.waypoints.length);
        }
        continue;
      }

      const pos = bot.model.root.position;
      const eye = new THREE.Vector3(pos.x, 1.45, pos.z);

      // Find nearest visible enemy (player or opposing bot)
      let target = null;
      let bestDist = 34;

      if (bot.team === 'bravo' && playerState.alive) {
        const d = eye.distanceTo(playerEye);
        if (d < bestDist && this._hasLineOfSight(eye, playerEye)) {
          bestDist = d;
          target = { isPlayer: true, pos: playerEye };
        }
      }

      for (const other of this.bots) {
        if (!other.alive || other.team === bot.team) continue;
        const oEye = new THREE.Vector3(other.model.root.position.x, 1.45, other.model.root.position.z);
        const d = eye.distanceTo(oEye);
        if (d < bestDist && this._hasLineOfSight(eye, oEye)) {
          bestDist = d;
          target = { isPlayer: false, bot: other, pos: oEye };
        }
      }

      if (target) {
        // Face target
        const dx = target.pos.x - pos.x;
        const dz = target.pos.z - pos.z;
        bot.model.root.rotation.y = Math.atan2(dx, dz);

        // Tactical strafe
        bot.strafeSwap -= dt;
        if (bot.strafeSwap <= 0) {
          bot.strafeDir *= -1;
          bot.strafeSwap = 0.8 + Math.random() * 1.1;
        }
        const right = new THREE.Vector3(Math.cos(bot.model.root.rotation.y), 0, -Math.sin(bot.model.root.rotation.y));
        const strafeSpeed = this.diff.speed * 0.52 * bot.strafeDir;
        pos.x += right.x * strafeSpeed * dt;
        pos.z += right.z * strafeSpeed * dt;

        // Shoot after reaction delay
        bot.reactTimer += dt;
        bot.fireCooldown -= dt;
        if (bot.reactTimer >= this.diff.react && bot.fireCooldown <= 0) {
          bot.fireCooldown = (0.18 + Math.random() * 0.14) * this.diff.fireMul;
          bot.model.flash.visible = true;
          bot.flashTimer = 0.055;
          bot.radarReveal = 1.6;

          // Spatial audio relative to player
          const distToPlayer = pos.distanceTo(playerState.pos);
          const toBot = new THREE.Vector3().subVectors(pos, playerState.pos).normalize();
          const playerRight = new THREE.Vector3(Math.cos(playerState.yaw), 0, -Math.sin(playerState.yaw));
          const pan = toBot.dot(playerRight);
          audioEngine.playShoot(bot.weaponId, distToPlayer, pan);

          // Tracer visual
          const aimJitter = new THREE.Vector3(
            (Math.random() - 0.5) * this.diff.spread * bestDist,
            (Math.random() - 0.5) * this.diff.spread * bestDist * 0.7,
            (Math.random() - 0.5) * this.diff.spread * bestDist
          );
          const shotEnd = target.pos.clone().add(aimJitter);
          if (this.cb.spawnTracer) this.cb.spawnTracer(eye, shotEnd, bot.team === 'alpha' ? 0x38bdf8 : 0xfbbf24);

          // Accuracy roll scaled by distance & difficulty
          const hitChance = Math.max(0.14, (0.62 - bestDist * 0.011) / (this.diff.spread * 11));
          if (Math.random() < hitChance) {
            const dmg = Math.round((11 + Math.random() * 7) * this.diff.dmgMul);
            if (target.isPlayer) {
              if (this.cb.onPlayerHit) this.cb.onPlayerHit(dmg, bot.name, pos);
            } else {
              const isHs = Math.random() < 0.16;
              const died = this.damageBot(
                target.bot,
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
        // Move toward waypoint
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

      // Wall & container collision
      resolveCircleCollision(pos, 0.48, this.mapData.colliders, 0);

      // Walk leg animation
      bot.walkPhase += dt * 10;
      const swing = Math.sin(bot.walkPhase) * 0.35;
      bot.model.legL.rotation.x = swing;
      bot.model.legR.rotation.x = -swing;
    }
  }
}
