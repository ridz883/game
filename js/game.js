import * as THREE from 'three';
import { WEAPONS, LOADOUT_PRIMARIES, createWeaponModel } from './weapons.js';
import { buildWarehouseMap, resolveCircleCollision } from './map.js';
import { BotManager } from './bots.js';
import { InputController } from './controls.js';
import { audioEngine } from './audio.js';

export class LobbyShowcase {
  constructor(canvas, textures) {
    this.canvas = canvas;
    this.textures = textures;
    this.active = true;
    this.rotY = 0.6;
    this.dragging = false;
    this.lastX = 0;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.1, 20);
    this.camera.position.set(0, 0.12, 1.35);

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.setSize(window.innerWidth, window.innerHeight);

    const key = new THREE.DirectionalLight(0xfff4e0, 2.2);
    key.position.set(2, 3, 2);
    const rim = new THREE.DirectionalLight(0x38bdf8, 1.6);
    rim.position.set(-2, 1, -2);
    const amb = new THREE.AmbientLight(0x475569, 1.0);
    this.scene.add(key, rim, amb);

    // Tactical pedestal ring
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.38, 0.42, 40),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b, side: THREE.DoubleSide, transparent: true, opacity: 0.45 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -0.26;
    this.scene.add(ring);

    this.weaponPivot = new THREE.Group();
    this.scene.add(this.weaponPivot);
    this.setWeapon('m4a1');

    // Touch/Mouse drag to spin 3D weapon
    const onDown = (x) => { this.dragging = true; this.lastX = x; };
    const onMove = (x) => {
      if (!this.dragging) return;
      this.rotY += (x - this.lastX) * 0.012;
      this.lastX = x;
    };
    const onUp = () => { this.dragging = false; };

    canvas.addEventListener('mousedown', (e) => onDown(e.clientX));
    window.addEventListener('mousemove', (e) => onMove(e.clientX));
    window.addEventListener('mouseup', onUp);
    canvas.addEventListener('touchstart', (e) => onDown(e.touches[0].clientX), { passive: true });
    canvas.addEventListener('touchmove', (e) => onMove(e.touches[0].clientX), { passive: true });
    canvas.addEventListener('touchend', onUp);

    window.addEventListener('resize', () => {
      if (!this.active) return;
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });

    this._loop();
  }

  setWeapon(weaponId) {
    while (this.weaponPivot.children.length) {
      this.weaponPivot.remove(this.weaponPivot.children[0]);
    }
    const model = createWeaponModel(weaponId, this.textures);
    model.scale.setScalar(1.35);
    model.rotation.y = Math.PI / 2;
    this.weaponPivot.add(model);
  }

  setActive(flag) {
    this.active = flag;
    if (flag) this._loop();
  }

  _loop() {
    if (!this.active) return;
    requestAnimationFrame(() => this._loop());
    if (!this.dragging) this.rotY += 0.006;
    this.weaponPivot.rotation.y = this.rotY;
    this.weaponPivot.position.y = Math.sin(performance.now() * 0.002) * 0.025;
    this.renderer.render(this.scene, this.camera);
  }
}

export class FPSGame {
  constructor({ textures, profile, settings, onMatchEnd, onQuit }) {
    this.textures = textures;
    this.profile = profile;
    this.settings = settings;
    this.onMatchEnd = onMatchEnd;
    this.onQuit = onQuit;

    this.running = true;
    this.paused = false;
    this.ended = false;
    this.targetScore = 40;
    this.matchTime = 300; // 5 minutes
    this.scoreAlpha = 0;
    this.scoreBravo = 0;

    // Player combat state
    this.player = {
      pos: new THREE.Vector3(0, 0, 28),
      velY: 0,
      onGround: true,
      yaw: 0,
      pitch: 0,
      hp: 100,
      armor: 50,
      alive: true,
      respawnTimer: 0,
      kills: 0,
      deaths: 0,
      headshots: 0,
      streak: 0,
      lastKillTime: 0,
      stepTimer: 0,
      walkBob: 0,
      eyeHeight: 1.65
    };

    // Loadout slots: 0=Primary, 1=Pistol, 2=Knife
    this.primaryId = profile.selectedPrimary || 'm4a1';
    this.slotWeapons = [this.primaryId, 'glock', 'karambit'];
    this.activeSlot = 0;
    this.ammoState = {};
    this._resetAmmo();

    this.fireTimer = 0;
    this.reloading = false;
    this.reloadElapsed = 0;
    this.adsLerp = 0;
    this.recoilKick = 0;
    this.knifeSwing = 0;
    this.spreadVisual = 0;
    this.flashTimer = 0;
    this.hitmarkerTimer = 0;
    this.damageFlash = 0;
    this.damageAngle = 0;
    this.damageDirTimer = 0;
    this.bannerTimer = 0;

    this.tracers = [];
    this.decals = [];
    this.particles = [];
    this.raycaster = new THREE.Raycaster();

    this._initThree();
    this._initHUD();
    this._setupWeaponModels();
    this.input = new InputController({
      isRunning: () => this.running && !this.paused && this.player.alive,
      onLook: (dx, dy) => this._handleLook(dx, dy),
      onTriggerPress: () => this._tryFire(true),
      onReload: () => this._startReload(),
      onJump: () => this._jump(),
      onSwitchSlot: (s) => this.switchSlot(s)
    });

    this.lastFrame = performance.now();
    this._updateHUDNumbers();
    this._animate();
  }

  _resetAmmo() {
    this.slotWeapons.forEach((id) => {
      const w = WEAPONS[id];
      this.ammoState[id] = { mag: w.magSize, reserve: w.reserve };
    });
  }

  _initThree() {
    const canvas = document.getElementById('game-canvas');
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x16202e);
    this.scene.fog = new THREE.FogExp2(0x16202e, 0.014);

    this.camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.06, 160);
    this.scene.add(this.camera);

    const q = this.settings.graphics;
    const pr = q === 'low' ? 0.75 : q === 'high' ? Math.min(window.devicePixelRatio, 1.75) : Math.min(window.devicePixelRatio, 1.25);

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: q !== 'low', powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = q !== 'low';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    // Industrial PBR Lighting
    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x334155, 0.95);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff1db, 1.55);
    sun.position.set(16, 26, 14);
    if (q !== 'low') {
      sun.castShadow = true;
      const smSize = q === 'high' ? 1024 : 512;
      sun.shadow.mapSize.set(smSize, smSize);
      sun.shadow.camera.left = -36;
      sun.shadow.camera.right = 36;
      sun.shadow.camera.top = 38;
      sun.shadow.camera.bottom = -38;
    }
    this.scene.add(sun);

    this.mapData = buildWarehouseMap(this.scene, this.textures);
    this.botManager = new BotManager(this.scene, this.mapData, this.settings.botDifficulty, {
      spawnTracer: (a, b, col) => this._spawnTracer(a, b, col),
      onPlayerHit: (dmg, killerName, killerPos) => this._damagePlayer(dmg, killerName, killerPos),
      onBotKilled: (bot, killerName, killerTeam, weaponName, isHs, isPlayerKiller) => {
        if (killerTeam === 'alpha') this.scoreAlpha += 1;
        else this.scoreBravo += 1;
        this._pushKillFeed(killerName, killerTeam, bot.name, bot.team, weaponName, isHs);
        if (isPlayerKiller) this._handlePlayerKill(isHs);
        this._checkMatchEnd();
      }
    });

    this._onResize = () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    };
    window.addEventListener('resize', this._onResize);
  }

  _setupWeaponModels() {
    this.weaponRig = new THREE.Group();
    this.camera.add(this.weaponRig);
    this.weaponModels = {};
    this._rebuildWeaponMesh(this.slotWeapons[this.activeSlot]);
  }

  _rebuildWeaponMesh(weaponId) {
    while (this.weaponRig.children.length) {
      this.weaponRig.remove(this.weaponRig.children[0]);
    }
    const model = createWeaponModel(weaponId, this.textures);
    this.currentWeaponMesh = model;
    this.weaponRig.add(model);
  }

  _initHUD() {
    this.minimapCanvas = document.getElementById('minimap-canvas');
    this.minimapCtx = this.minimapCanvas.getContext('2d');

    document.getElementById('slot-name-0').textContent = WEAPONS[this.primaryId].shortName;
    document.querySelectorAll('.w-slot').forEach((btn) => {
      btn.onclick = () => this.switchSlot(parseInt(btn.dataset.slot, 10));
    });

    const pauseOverlay = document.getElementById('pause-overlay');
    const togglePause = () => {
      if (this.ended) return;
      this.paused = !this.paused;
      pauseOverlay.classList.toggle('hidden', !this.paused);
      if (this.paused) {
        document.exitPointerLock?.();
        this._renderScoreboard();
      }
    };

    document.getElementById('btn-hud-pause').onclick = togglePause;
    document.getElementById('btn-hud-scoreboard').onclick = togglePause;
    document.getElementById('btn-resume-game').onclick = togglePause;
    document.getElementById('btn-quit-match').onclick = () => {
      this.destroy();
      this.onQuit();
    };

    // Respawn primary weapon swap buttons
    const swapWrap = document.getElementById('respawn-weapon-btns');
    swapWrap.innerHTML = '';
    LOADOUT_PRIMARIES.forEach((id) => {
      const b = document.createElement('button');
      b.className = 'btn-tactical';
      b.textContent = WEAPONS[id].shortName;
      b.onclick = () => {
        this.primaryId = id;
        this.slotWeapons[0] = id;
        const w = WEAPONS[id];
        this.ammoState[id] = { mag: w.magSize, reserve: w.reserve };
        document.getElementById('slot-name-0').textContent = w.shortName;
        audioEngine.playClick();
      };
      swapWrap.appendChild(b);
    });

    document.getElementById('kill-feed').innerHTML = '';
    document.getElementById('end-overlay').classList.add('hidden');
    document.getElementById('respawn-overlay').classList.add('hidden');
    pauseOverlay.classList.add('hidden');
  }

  getCurrentWeapon() {
    return WEAPONS[this.slotWeapons[this.activeSlot]];
  }

  switchSlot(slot) {
    if (!this.player.alive || slot === this.activeSlot) return;
    this.activeSlot = slot;
    this.reloading = false;
    document.getElementById('reload-bar-wrap').classList.add('hidden');
    this.input.resetAds();
    document.getElementById('sniper-scope').classList.add('hidden');
    this._rebuildWeaponMesh(this.slotWeapons[slot]);

    document.querySelectorAll('.w-slot').forEach((el, idx) => {
      el.classList.toggle('active', idx === slot);
    });
    audioEngine.playClick();
    this._updateHUDNumbers();
  }

  _handleLook(dx, dy) {
    if (!this.player.alive || this.paused) return;
    const sens = (this.input.ads ? this.settings.adsSensitivity : this.settings.sensitivity) * 0.0042;
    this.player.yaw -= dx * sens;
    this.player.pitch = Math.max(-1.35, Math.min(1.35, this.player.pitch - dy * sens));
  }

  _jump() {
    if (this.player.alive && this.player.onGround) {
      this.player.velY = 7.6;
      this.player.onGround = false;
    }
  }

  _startReload() {
    const w = this.getCurrentWeapon();
    if (w.isMelee || this.reloading) return;
    const ammo = this.ammoState[w.id];
    if (ammo.mag >= w.magSize || ammo.reserve <= 0) return;

    this.reloading = true;
    this.reloadElapsed = 0;
    this.input.resetAds();
    document.getElementById('reload-bar-wrap').classList.remove('hidden');
    audioEngine.playReload();
  }

  _tryFire(isInitialTap = false) {
    if (!this.player.alive || this.paused || this.reloading || this.fireTimer > 0) return;
    const w = this.getCurrentWeapon();
    if (!w.auto && !isInitialTap) return;

    const ammo = this.ammoState[w.id];
    if (!w.isMelee) {
      if (ammo.mag <= 0) {
        audioEngine.playDryFire();
        this._startReload();
        return;
      }
      ammo.mag -= 1;
    }

    this.fireTimer = w.fireRate;
    audioEngine.playShoot(w.id, 0, 0);

    if (w.isMelee) {
      this.knifeSwing = 1.0;
    } else {
      this.recoilKick = Math.min(0.14, this.recoilKick + 0.065);
      this.player.pitch = Math.min(1.35, this.player.pitch + w.recoil * (this.input.ads ? 0.55 : 1.0));
      this.player.yaw += (Math.random() - 0.5) * w.recoil * 0.45;
      this.spreadVisual = Math.min(22, this.spreadVisual + 7);
      if (this.currentWeaponMesh.userData.muzzleFlash) {
        this.currentWeaponMesh.userData.muzzleFlash.visible = true;
        this.currentWeaponMesh.userData.muzzleFlash.rotation.z = Math.random() * Math.PI;
        this.flashTimer = 0.045;
      }
    }

    // Raycast shot with spread
    const spread = this.input.ads ? w.spreadAds : w.spreadHip * (this.input.crouching ? 0.7 : 1.0);
    const sx = (Math.random() - 0.5) * spread;
    const sy = (Math.random() - 0.5) * spread;

    this.raycaster.setFromCamera(new THREE.Vector2(sx, sy), this.camera);
    this.raycaster.far = w.range;

    const enemyMeshes = this.botManager.getEnemyHitMeshes();
    const targets = [...enemyMeshes, ...this.mapData.colliderMeshes];
    const hits = this.raycaster.intersectObjects(targets, false);

    const origin = new THREE.Vector3();
    this.camera.getWorldPosition(origin);
    const muzzleOrigin = origin.clone().add(new THREE.Vector3(0.12, -0.1, -0.35).applyQuaternion(this.camera.quaternion));
    let endPoint = origin.clone().add(this.raycaster.ray.direction.clone().multiplyScalar(w.isMelee ? 2.5 : 42));

    if (hits.length > 0) {
      const h = hits[0];
      endPoint = h.point;

      if (h.object.userData && h.object.userData.hitbox) {
        const bot = this.botManager.getBotById(h.object.userData.botId);
        if (bot && bot.alive) {
          const zone = h.object.userData.hitbox;
          const mult = zone === 'head' ? 2.5 : zone === 'limb' ? 0.75 : 1.0;
          const isHs = zone === 'head';
          this._showHitmarker(isHs);
          audioEngine.playHit(isHs);
          this._spawnImpactParticles(h.point, 0xef4444, 5);
          this.botManager.damageBot(bot, Math.round(w.damage * mult), this.profile.nickname, 'alpha', w.shortName, isHs, true);
        }
      } else {
        // Wall / container hit -> decal + spark
        if (!w.isMelee) {
          this._spawnDecal(h.point, h.face ? h.face.normal : new THREE.Vector3(0, 1, 0));
          this._spawnImpactParticles(h.point, 0xfbbf24, 4);
        }
      }
    }

    if (!w.isMelee) {
      this._spawnTracer(muzzleOrigin, endPoint, 0xfff3b0);
    }

    if (!w.isMelee && ammo.mag === 0 && ammo.reserve > 0) {
      setTimeout(() => this._startReload(), 180);
    }

    this._updateHUDNumbers();
  }

  _damagePlayer(dmg, killerName, killerPos) {
    if (!this.player.alive || this.ended) return;
    audioEngine.playDamage();
    this.damageFlash = 1.0;

    // Calculate relative angle for directional damage arc
    const dx = killerPos.x - this.player.pos.x;
    const dz = killerPos.z - this.player.pos.z;
    const worldAngle = Math.atan2(dx, -dz);
    this.damageAngle = (worldAngle + this.player.yaw) * (180 / Math.PI);
    this.damageDirTimer = 0.85;

    // Armor absorbs 40% damage
    if (this.player.armor > 0) {
      const absorb = Math.min(this.player.armor, Math.ceil(dmg * 0.4));
      this.player.armor -= absorb;
      dmg -= absorb;
    }
    this.player.hp = Math.max(0, this.player.hp - dmg);
    this._updateHUDNumbers();

    if (this.player.hp <= 0) {
      this.player.alive = false;
      this.player.deaths += 1;
      this.player.streak = 0;
      this.player.respawnTimer = 3.0;
      this.scoreBravo += 1;
      this.input.resetAds();
      document.getElementById('sniper-scope').classList.add('hidden');
      document.getElementById('respawn-killer').textContent = `DIELIMINASI OLEH ${killerName.toUpperCase()}`;
      document.getElementById('respawn-overlay').classList.remove('hidden');
      this._pushKillFeed(killerName, 'bravo', this.profile.nickname, 'alpha', 'RIFLE', false);
      this._checkMatchEnd();
    }
  }

  _handlePlayerKill(isHeadshot) {
    const now = performance.now();
    this.player.kills += 1;
    if (isHeadshot) this.player.headshots += 1;

    if (now - this.player.lastKillTime < 4500) {
      this.player.streak += 1;
    } else {
      this.player.streak = 1;
    }
    this.player.lastKillTime = now;

    audioEngine.playKill(isHeadshot, this.player.streak);

    let title = isHeadshot ? 'HEADSHOT!' : 'ELIMINATED';
    if (this.player.streak === 2) title = isHeadshot ? 'DOUBLE HEADSHOT!' : 'DOUBLE KILL!';
    else if (this.player.streak === 3) title = 'TRIPLE KILL!';
    else if (this.player.streak >= 4) title = 'MEGA KILL!';

    document.getElementById('kill-banner-title').textContent = title;
    document.getElementById('kill-banner-sub').textContent = isHeadshot ? '+150 EXP • HEADSHOT' : '+100 EXP';
    document.getElementById('kill-banner').classList.remove('hidden');
    this.bannerTimer = 1.4;
  }

  _showHitmarker(isHs) {
    const hm = document.getElementById('hitmarker');
    hm.classList.remove('hidden');
    hm.classList.toggle('hs', isHs);
    this.hitmarkerTimer = 0.14;
  }

  _pushKillFeed(kName, kTeam, vName, vTeam, wName, isHs) {
    const feed = document.getElementById('kill-feed');
    const row = document.createElement('div');
    row.className = 'kf-row';
    row.innerHTML = `<span class="kf-${kTeam}">${kName}</span><span>[${wName}]</span>${isHs ? '<span class="kf-hs">HS</span>' : ''}<span class="kf-${vTeam}">${vName}</span>`;
    feed.prepend(row);
    while (feed.children.length > 5) feed.lastChild.remove();
    setTimeout(() => row.remove(), 5000);
  }

  _spawnTracer(start, end, colorHex) {
    const geom = new THREE.BufferGeometry().setFromPoints([start, end]);
    const mat = new THREE.LineBasicMaterial({ color: colorHex, transparent: true, opacity: 0.75 });
    const line = new THREE.Line(geom, mat);
    this.scene.add(line);
    this.tracers.push({ line, life: 0.07 });
  }

  _spawnDecal(point, normal) {
    const decal = new THREE.Mesh(
      new THREE.CircleGeometry(0.055, 6),
      new THREE.MeshBasicMaterial({ color: 0x0b0d10, depthWrite: false })
    );
    decal.position.copy(point).addScaledVector(normal, 0.015);
    decal.lookAt(point.clone().add(normal));
    this.scene.add(decal);
    this.decals.push(decal);
    if (this.decals.length > 35) {
      const old = this.decals.shift();
      this.scene.remove(old);
      old.geometry.dispose();
    }
  }

  _spawnImpactParticles(point, colorHex, count) {
    const mat = new THREE.MeshBasicMaterial({ color: colorHex });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.05), mat);
      m.position.copy(point);
      this.scene.add(m);
      this.particles.push({
        mesh: m,
        vel: new THREE.Vector3((Math.random() - 0.5) * 4, Math.random() * 3.5, (Math.random() - 0.5) * 4),
        life: 0.25
      });
    }
  }

  _applySoftAimAssist(dt) {
    if (!this.settings.aimAssist || !this.player.alive) return;
    const camDir = new THREE.Vector3();
    this.camera.getWorldDirection(camDir);
    const camPos = new THREE.Vector3();
    this.camera.getWorldPosition(camPos);

    for (const bot of this.botManager.bots) {
      if (!bot.alive || bot.team !== 'bravo') continue;
      const targetPos = new THREE.Vector3(bot.model.root.position.x, 1.32, bot.model.root.position.z);
      const toBot = targetPos.clone().sub(camPos);
      const dist = toBot.length();
      if (dist > 28) continue;
      toBot.normalize();
      if (camDir.dot(toBot) > 0.992) {
        const targetYaw = Math.atan2(-toBot.x, -toBot.z);
        let diff = targetYaw - this.player.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.player.yaw += diff * Math.min(1, dt * 6);
        break;
      }
    }
  }

  _updateHUDNumbers() {
    document.getElementById('hud-score-alpha').textContent = this.scoreAlpha;
    document.getElementById('hud-score-bravo').textContent = this.scoreBravo;
    document.getElementById('hud-hp-val').textContent = this.player.hp;
    document.getElementById('hud-hp-fill').style.width = `${this.player.hp}%`;
    document.getElementById('hud-arm-val').textContent = this.player.armor;
    document.getElementById('hud-arm-fill').style.width = `${this.player.armor * 2}%`;

    const w = this.getCurrentWeapon();
    const a = this.ammoState[w.id];
    document.getElementById('hud-ammo-mag').textContent = w.isMelee ? '∞' : a.mag;
    document.getElementById('hud-ammo-res').textContent = w.isMelee ? 'MELEE' : a.reserve;
  }

  _renderMinimap() {
    const ctx = this.minimapCtx;
    const S = this.minimapCanvas.width;
    const scaleX = S / this.mapData.mapBounds.w;
    const scaleZ = S / this.mapData.mapBounds.l;
    const toMX = (wx) => (wx + this.mapData.mapBounds.w / 2) * scaleX;
    const toMY = (wz) => (wz + this.mapData.mapBounds.l / 2) * scaleZ;

    ctx.fillStyle = '#090f18';
    ctx.fillRect(0, 0, S, S);

    // Draw obstacles
    ctx.fillStyle = '#334155';
    for (const c of this.mapData.colliders) {
      if (c.maxY >= 11 && (c.maxX - c.minX > 40 || c.maxZ - c.minZ > 40)) continue;
      ctx.fillRect(toMX(c.minX), toMY(c.minZ), (c.maxX - c.minX) * scaleX, (c.maxZ - c.minZ) * scaleZ);
    }

    // Bots
    for (const b of this.botManager.bots) {
      if (!b.alive) continue;
      if (b.team === 'bravo' && b.radarReveal <= 0) continue;
      ctx.fillStyle = b.team === 'alpha' ? '#38bdf8' : '#ef4444';
      ctx.beginPath();
      ctx.arc(toMX(b.model.root.position.x), toMY(b.model.root.position.z), 3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Player dot + look direction
    if (this.player.alive) {
      const px = toMX(this.player.pos.x);
      const py = toMY(this.player.pos.z);
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.55)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px - Math.sin(this.player.yaw) * 14, py - Math.cos(this.player.yaw) * 14);
      ctx.stroke();

      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.arc(px, py, 3.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  _renderScoreboard() {
    const buildRows = (rows) =>
      `<tr><th>OPERATOR</th><th>K</th><th>D</th></tr>` +
      rows.sort((a, b) => b.k - a.k).map((r) =>
        `<tr class="${r.me ? 'me-row' : ''}"><td>${r.name}</td><td>${r.k}</td><td>${r.d}</td></tr>`
      ).join('');

    const alphas = [{ name: this.profile.nickname, k: this.player.kills, d: this.player.deaths, me: true }];
    const bravos = [];
    for (const b of this.botManager.bots) {
      const row = { name: b.name, k: b.kills, d: b.deaths, me: false };
      if (b.team === 'alpha') alphas.push(row);
      else bravos.push(row);
    }
    document.getElementById('sb-table-alpha').innerHTML = buildRows(alphas);
    document.getElementById('sb-table-bravo').innerHTML = buildRows(bravos);
  }

  _checkMatchEnd() {
    if (this.ended) return;
    if (this.scoreAlpha >= this.targetScore || this.scoreBravo >= this.targetScore || this.matchTime <= 0) {
      this.ended = true;
      this.running = false;
      document.exitPointerLock?.();
      document.getElementById('respawn-overlay').classList.add('hidden');
      document.getElementById('pause-overlay').classList.add('hidden');

      const won = this.scoreAlpha >= this.scoreBravo;
      this.onMatchEnd({
        won,
        scoreAlpha: this.scoreAlpha,
        scoreBravo: this.scoreBravo,
        kills: this.player.kills,
        deaths: this.player.deaths,
        headshots: this.player.headshots
      });
    }
  }

  _animate() {
    if (!this.running) return;
    requestAnimationFrame(() => this._animate());

    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastFrame) / 1000);
    this.lastFrame = now;

    if (this.paused) return;

    // Match timer
    this.matchTime = Math.max(0, this.matchTime - dt);
    const mins = String(Math.floor(this.matchTime / 60)).padStart(2, '0');
    const secs = String(Math.floor(this.matchTime % 60)).padStart(2, '0');
    document.getElementById('hud-timer').textContent = `${mins}:${secs}`;
    if (this.matchTime <= 0) this._checkMatchEnd();

    // Update Player
    if (this.player.alive) {
      const w = this.getCurrentWeapon();
      const move = this.input.getMoveVector();
      const baseSpeed = 6.6 * w.speedMult * (this.input.crouching ? 0.58 : 1.0) * (this.input.ads ? 0.68 : 1.0);

      const forward = new THREE.Vector3(-Math.sin(this.player.yaw), 0, -Math.cos(this.player.yaw));
      const right = new THREE.Vector3(Math.cos(this.player.yaw), 0, -Math.sin(this.player.yaw));

      this.player.pos.addScaledVector(forward, move.y * baseSpeed * dt);
      this.player.pos.addScaledVector(right, move.x * baseSpeed * dt);

      // Gravity & Ground / Crate height
      const groundY = resolveCircleCollision(this.player.pos, 0.45, this.mapData.colliders, this.player.pos.y);
      this.player.velY -= 22 * dt;
      this.player.pos.y += this.player.velY * dt;
      if (this.player.pos.y <= groundY) {
        this.player.pos.y = groundY;
        this.player.velY = 0;
        this.player.onGround = true;
      }

      // Smooth crouch eye height
      const targetEye = this.input.crouching ? 1.08 : 1.65;
      this.player.eyeHeight += (targetEye - this.player.eyeHeight) * Math.min(1, dt * 12);

      // Footsteps & weapon walk bob
      const moveMag = Math.hypot(move.x, move.y);
      if (moveMag > 0.25 && this.player.onGround) {
        this.player.walkBob += dt * (this.input.crouching ? 7 : 11);
        this.player.stepTimer -= dt;
        if (this.player.stepTimer <= 0) {
          audioEngine.playFootstep();
          this.player.stepTimer = this.input.crouching ? 0.55 : 0.36;
        }
      }

      this._applySoftAimAssist(dt);

      // Apply camera transform
      this.camera.position.set(this.player.pos.x, this.player.pos.y + this.player.eyeHeight, this.player.pos.z);
      this.camera.rotation.order = 'YXZ';
      this.camera.rotation.y = this.player.yaw;
      this.camera.rotation.x = this.player.pitch;

      // Auto fire
      if (this.fireTimer > 0) this.fireTimer -= dt;
      if (this.input.firing && w.auto) this._tryFire(false);

      // Reload timer
      if (this.reloading) {
        this.reloadElapsed += dt;
        const pct = Math.min(100, (this.reloadElapsed / w.reloadTime) * 100);
        document.getElementById('reload-fill').style.width = `${pct}%`;
        if (this.reloadElapsed >= w.reloadTime) {
          const a = this.ammoState[w.id];
          const needed = w.magSize - a.mag;
          const taken = Math.min(needed, a.reserve);
          a.mag += taken;
          a.reserve -= taken;
          this.reloading = false;
          document.getElementById('reload-bar-wrap').classList.add('hidden');
          this._updateHUDNumbers();
        }
      }

      // ADS interpolation & Sniper Scope
      const targetAds = this.input.ads && !this.reloading && !w.isMelee ? 1 : 0;
      this.adsLerp += (targetAds - this.adsLerp) * Math.min(1, dt * 14);
      const targetFov = 72 + (w.adsFov - 72) * this.adsLerp;
      if (Math.abs(this.camera.fov - targetFov) > 0.05) {
        this.camera.fov = targetFov;
        this.camera.updateProjectionMatrix();
      }

      const showScope = Boolean(w.isSniper && this.adsLerp > 0.72);
      document.getElementById('sniper-scope').classList.toggle('hidden', !showScope);
      this.weaponRig.visible = !showScope;

      // Weapon viewmodel positioning + recoil + reload tilt
      this.recoilKick = Math.max(0, this.recoilKick - dt * 0.45);
      this.knifeSwing = Math.max(0, this.knifeSwing - dt * 3.5);
      const bx = Math.cos(this.player.walkBob) * 0.008 * moveMag * (1 - this.adsLerp * 0.8);
      const by = Math.abs(Math.sin(this.player.walkBob)) * 0.009 * moveMag * (1 - this.adsLerp * 0.8);

      const px = w.hipPos[0] + (w.adsPos[0] - w.hipPos[0]) * this.adsLerp + bx;
      const py = w.hipPos[1] + (w.adsPos[1] - w.hipPos[1]) * this.adsLerp - by - (this.reloading ? 0.09 : 0);
      const pz = w.hipPos[2] + (w.adsPos[2] - w.hipPos[2]) * this.adsLerp + this.recoilKick - this.knifeSwing * 0.14;

      this.weaponRig.position.set(px, py, pz);
      this.weaponRig.rotation.x = this.recoilKick * 1.4 - (this.reloading ? 0.5 : 0) - this.knifeSwing * 0.7;
      this.weaponRig.rotation.z = this.knifeSwing * 0.8;

      // Crosshair dynamic gap
      this.spreadVisual = Math.max(0, this.spreadVisual - dt * 35);
      const ch = document.getElementById('crosshair');
      ch.classList.toggle('hidden', showScope || this.adsLerp > 0.8);
      ch.style.setProperty('--gap', `${6 + moveMag * 7 + this.spreadVisual}px`);
    } else {
      // Respawn countdown
      this.player.respawnTimer -= dt;
      document.getElementById('respawn-count').textContent = Math.max(1, Math.ceil(this.player.respawnTimer));
      if (this.player.respawnTimer <= 0) {
        const sp = this.mapData.alphaSpawns[Math.floor(Math.random() * this.mapData.alphaSpawns.length)];
        this.player.pos.set(sp.x, 0, sp.z);
        this.player.yaw = 0;
        this.player.pitch = 0;
        this.player.hp = 100;
        this.player.armor = 50;
        this.player.alive = true;
        this._resetAmmo();
        this.activeSlot = 0;
        this._rebuildWeaponMesh(this.slotWeapons[0]);
        document.querySelectorAll('.w-slot').forEach((el, idx) => el.classList.toggle('active', idx === 0));
        document.getElementById('respawn-overlay').classList.add('hidden');
        this._updateHUDNumbers();
      }
    }

    // Muzzle flash & UI timers
    if (this.flashTimer > 0) {
      this.flashTimer -= dt;
      if (this.flashTimer <= 0 && this.currentWeaponMesh?.userData.muzzleFlash) {
        this.currentWeaponMesh.userData.muzzleFlash.visible = false;
      }
    }
    if (this.hitmarkerTimer > 0) {
      this.hitmarkerTimer -= dt;
      if (this.hitmarkerTimer <= 0) document.getElementById('hitmarker').classList.add('hidden');
    }
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) document.getElementById('kill-banner').classList.add('hidden');
    }
    if (this.damageFlash > 0) {
      this.damageFlash = Math.max(0, this.damageFlash - dt * 2.4);
      document.getElementById('damage-vignette').style.boxShadow =
        `inset 0 0 95px rgba(239, 68, 68, ${(this.damageFlash * 0.65).toFixed(2)})`;
    }
    if (this.damageDirTimer > 0) {
      this.damageDirTimer -= dt;
      const arc = document.getElementById('damage-arc');
      arc.style.opacity = Math.max(0, this.damageDirTimer).toFixed(2);
      arc.style.transform = `rotate(${this.damageAngle}deg)`;
    }

    // Update Bots, Tracers, Particles
    this.botManager.update(dt, this.player);

    for (let i = this.tracers.length - 1; i >= 0; i--) {
      this.tracers[i].life -= dt;
      if (this.tracers[i].life <= 0) {
        this.scene.remove(this.tracers[i].line);
        this.tracers[i].line.geometry.dispose();
        this.tracers.splice(i, 1);
      }
    }
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      p.vel.y -= 11 * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        p.mesh.geometry.dispose();
        this.particles.splice(i, 1);
      }
    }

    this._renderMinimap();
    this.renderer.render(this.scene, this.camera);
  }

  destroy() {
    this.running = false;
    window.removeEventListener('resize', this._onResize);
    this.input?.destroy();
    this.renderer?.dispose();
  }
}
