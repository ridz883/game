import * as THREE from 'three';
import { WEAPONS, LOADOUT_PRIMARIES, createWeaponModel } from './weapons.js';
import { buildWarehouseMap, resolveCircleCollision } from './map.js';
import { BotManager } from './bots.js';
import { InputController } from './controls.js';
import { audioEngine } from './audio.js';

// Reusable scratch vectors (zero per-frame GC allocation)
const _vForward = new THREE.Vector3();
const _vRight = new THREE.Vector3();
const _vOrigin = new THREE.Vector3();
const _vMuzzle = new THREE.Vector3();
const _vEnd = new THREE.Vector3();
const _vCamDir = new THREE.Vector3();
const _vCamPos = new THREE.Vector3();
const _vTarget = new THREE.Vector3();
const _vNormal = new THREE.Vector3();
const _vLook = new THREE.Vector3();
const _ray2D = new THREE.Vector2();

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

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.25));
    this.renderer.setSize(window.innerWidth, window.innerHeight);

    const key = new THREE.DirectionalLight(0xfff4e0, 2.2);
    key.position.set(2, 3, 2);
    const rim = new THREE.DirectionalLight(0x38bdf8, 1.6);
    rim.position.set(-2, 1, -2);
    const amb = new THREE.AmbientLight(0x475569, 1.0);
    this.scene.add(key, rim, amb);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.38, 0.42, 32),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b, side: THREE.DoubleSide, transparent: true, opacity: 0.45 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -0.26;
    this.scene.add(ring);

    this.weaponPivot = new THREE.Group();
    this.scene.add(this.weaponPivot);
    this.setWeapon('m4a1');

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
    this.matchTime = 300;
    this.scoreAlpha = 0;
    this.scoreBravo = 0;
    this._rafId = null;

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

    // Throttling & DOM diff caches
    this.minimapTimer = 0;
    this._lastTimerSec = -1;
    this._lastRespawnSec = -1;
    this._lastCrosshairGap = -1;
    this._lastCrosshairHidden = false;
    this._lastShowScope = false;

    this.raycaster = new THREE.Raycaster();
    this._shotTargets = [];

    this._initThree();
    this._initEffectPools();
    this._initHUD();
    this._initMinimapCache();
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
    this.scene.fog = new THREE.FogExp2(0x16202e, 0.013);

    this.camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.06, 120);
    this.scene.add(this.camera);

    const q = this.settings.graphics;
    const pr = q === 'low' ? 0.72 : q === 'high' ? Math.min(window.devicePixelRatio, 1.35) : Math.min(window.devicePixelRatio, 1.0);

    // Antialias hanya di HIGH agar GPU HP tidak tercekik di LOW/MEDIUM
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: q === 'high',
      powerPreference: 'high-performance'
    });
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(window.innerWidth, window.innerHeight);

    // Shadow map hanya di HIGH (BasicShadowMap jauh lebih enteng daripada PCFSoft)
    this.renderer.shadowMap.enabled = q === 'high';
    if (q === 'high') {
      this.renderer.shadowMap.type = THREE.BasicShadowMap;
    }

    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x334155, 1.0);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff1db, 1.45);
    sun.position.set(16, 26, 14);
    if (q === 'high') {
      sun.castShadow = true;
      sun.shadow.mapSize.set(512, 512);
      sun.shadow.camera.left = -34;
      sun.shadow.camera.right = 34;
      sun.shadow.camera.top = 36;
      sun.shadow.camera.bottom = -36;
    }
    this.scene.add(sun);

    this.mapData = buildWarehouseMap(this.scene, this.textures, q);
    this.botManager = new BotManager(this.scene, this.mapData, this.settings.botDifficulty, {
      spawnTracer: (a, b, type) => this._spawnTracer(a, b, type),
      onPlayerHit: (dmg, killerName, killerPos) => this._damagePlayer(dmg, killerName, killerPos),
      onBotKilled: (bot, killerName, killerTeam, weaponName, isHs, isPlayerKiller) => {
        if (killerTeam === 'alpha') this.scoreAlpha += 1;
        else this.scoreBravo += 1;
        this._pushKillFeed(killerName, killerTeam, bot.name, bot.team, weaponName, isHs);
        if (isPlayerKiller) this._handlePlayerKill(isHs);
        this._updateScoreNumbers();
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

  _initEffectPools() {
    // 1. Tracer Pool (16 reusable lines, 3 shared materials)
    this.matTracerPlayer = new THREE.LineBasicMaterial({ color: 0xfff3b0, transparent: true, opacity: 0.78 });
    this.matTracerAlpha = new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.65 });
    this.matTracerBravo = new THREE.LineBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.65 });
    this.tracerPool = [];
    this.tracerIdx = 0;

    for (let i = 0; i < 16; i++) {
      const geom = new THREE.BufferGeometry();
      const arr = new Float32Array(6);
      geom.setAttribute('position', new THREE.BufferAttribute(arr, 3));
      const line = new THREE.Line(geom, this.matTracerPlayer);
      line.visible = false;
      line.frustumCulled = false;
      this.scene.add(line);
      this.tracerPool.push({ line, life: 0 });
    }

    // 2. Decal Pool (28 reusable bullet holes, 1 shared geo + 1 shared mat)
    this.decalGeo = new THREE.CircleGeometry(0.055, 6);
    this.decalMat = new THREE.MeshBasicMaterial({ color: 0x0b0d10, depthWrite: false });
    this.decalPool = [];
    this.decalIdx = 0;
    for (let i = 0; i < 28; i++) {
      const m = new THREE.Mesh(this.decalGeo, this.decalMat);
      m.visible = false;
      this.scene.add(m);
      this.decalPool.push(m);
    }

    // 3. Particle Pool (32 reusable sparks/blood cubes, 1 shared geo + 2 shared mats)
    this.partGeo = new THREE.BoxGeometry(0.05, 0.05, 0.05);
    this.matSpark = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
    this.matBlood = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    this.partPool = [];
    this.partIdx = 0;
    for (let i = 0; i < 32; i++) {
      const m = new THREE.Mesh(this.partGeo, this.matSpark);
      m.visible = false;
      this.scene.add(m);
      this.partPool.push({ mesh: m, vx: 0, vy: 0, vz: 0, life: 0 });
    }
  }

  _setupWeaponModels() {
    this.weaponRig = new THREE.Group();
    this.camera.add(this.weaponRig);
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
    // Cache semua referensi DOM sekali di awal agar tidak query tiap frame
    this.minimapCanvas = document.getElementById('minimap-canvas');
    this.minimapCtx = this.minimapCanvas.getContext('2d');
    this.elScoreAlpha = document.getElementById('hud-score-alpha');
    this.elScoreBravo = document.getElementById('hud-score-bravo');
    this.elTimer = document.getElementById('hud-timer');
    this.elHpVal = document.getElementById('hud-hp-val');
    this.elHpFill = document.getElementById('hud-hp-fill');
    this.elArmVal = document.getElementById('hud-arm-val');
    this.elArmFill = document.getElementById('hud-arm-fill');
    this.elAmmoMag = document.getElementById('hud-ammo-mag');
    this.elAmmoRes = document.getElementById('hud-ammo-res');
    this.elCrosshair = document.getElementById('crosshair');
    this.elHitmarker = document.getElementById('hitmarker');
    this.elKillBanner = document.getElementById('kill-banner');
    this.elKillTitle = document.getElementById('kill-banner-title');
    this.elKillSub = document.getElementById('kill-banner-sub');
    this.elReloadWrap = document.getElementById('reload-bar-wrap');
    this.elReloadFill = document.getElementById('reload-fill');
    this.elScope = document.getElementById('sniper-scope');
    this.elDamageVig = document.getElementById('damage-vignette');
    this.elDamageArc = document.getElementById('damage-arc');
    this.elRespawnOverlay = document.getElementById('respawn-overlay');
    this.elRespawnKiller = document.getElementById('respawn-killer');
    this.elRespawnCount = document.getElementById('respawn-count');
    this.elKillFeed = document.getElementById('kill-feed');
    this.elSlotBtns = Array.from(document.querySelectorAll('.w-slot'));

    // Gunakan GPU opacity pada vignette luka (jauh lebih ringan daripada animasi box-shadow)
    this.elDamageVig.style.transition = 'none';
    this.elDamageVig.style.boxShadow = 'inset 0 0 85px rgba(239, 68, 68, 0.72)';
    this.elDamageVig.style.opacity = '0';
    this.elDamageArc.style.transition = 'none';
    this.elDamageArc.style.opacity = '0';

    document.getElementById('slot-name-0').textContent = WEAPONS[this.primaryId].shortName;
    this.elSlotBtns.forEach((btn) => {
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
      } else {
        this.lastFrame = performance.now();
      }
    };

    document.getElementById('btn-hud-pause').onclick = togglePause;
    document.getElementById('btn-hud-scoreboard').onclick = togglePause;
    document.getElementById('btn-resume-game').onclick = togglePause;
    document.getElementById('btn-quit-match').onclick = () => {
      this.destroy();
      this.onQuit();
    };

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

    this.elKillFeed.innerHTML = '';
    document.getElementById('end-overlay').classList.add('hidden');
    this.elRespawnOverlay.classList.add('hidden');
    pauseOverlay.classList.add('hidden');
  }

  _initMinimapCache() {
    const S = this.minimapCanvas.width;
    this.minimapScaleX = S / this.mapData.mapBounds.w;
    this.minimapScaleZ = S / this.mapData.mapBounds.l;

    // Pre-render dinding & kontainer ke kanvas offscreen sekali saja
    this.minimapStatic = document.createElement('canvas');
    this.minimapStatic.width = S;
    this.minimapStatic.height = S;
    const ctx = this.minimapStatic.getContext('2d');

    ctx.fillStyle = '#090f18';
    ctx.fillRect(0, 0, S, S);

    ctx.fillStyle = '#334155';
    const halfW = this.mapData.mapBounds.w / 2;
    const halfL = this.mapData.mapBounds.l / 2;
    for (let i = 0; i < this.mapData.colliders.length; i++) {
      const c = this.mapData.colliders[i];
      if (c.maxY >= 11 && (c.maxX - c.minX > 40 || c.maxZ - c.minZ > 40)) continue;
      ctx.fillRect(
        (c.minX + halfW) * this.minimapScaleX,
        (c.minZ + halfL) * this.minimapScaleZ,
        (c.maxX - c.minX) * this.minimapScaleX,
        (c.maxZ - c.minZ) * this.minimapScaleZ
      );
    }
  }

  getCurrentWeapon() {
    return WEAPONS[this.slotWeapons[this.activeSlot]];
  }

  switchSlot(slot) {
    if (!this.player.alive || slot === this.activeSlot) return;
    this.activeSlot = slot;
    this.reloading = false;
    this.elReloadWrap.classList.add('hidden');
    this.input.resetAds();
    this.elScope.classList.add('hidden');
    this._lastShowScope = false;
    this.weaponRig.visible = true;
    this._rebuildWeaponMesh(this.slotWeapons[slot]);

    for (let i = 0; i < this.elSlotBtns.length; i++) {
      this.elSlotBtns[i].classList.toggle('active', i === slot);
    }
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
    this.elReloadWrap.classList.remove('hidden');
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

    const spread = this.input.ads ? w.spreadAds : w.spreadHip * (this.input.crouching ? 0.7 : 1.0);
    _ray2D.set((Math.random() - 0.5) * spread, (Math.random() - 0.5) * spread);

    this.raycaster.setFromCamera(_ray2D, this.camera);
    this.raycaster.far = w.range;

    // Reuse target array without allocation
    const enemyMeshes = this.botManager.getEnemyHitMeshes();
    const mapMeshes = this.mapData.colliderMeshes;
    this._shotTargets.length = 0;
    for (let i = 0; i < enemyMeshes.length; i++) this._shotTargets.push(enemyMeshes[i]);
    for (let i = 0; i < mapMeshes.length; i++) this._shotTargets.push(mapMeshes[i]);

    const hits = this.raycaster.intersectObjects(this._shotTargets, false);

    this.camera.getWorldPosition(_vOrigin);
    _vMuzzle.set(0.12, -0.1, -0.35).applyQuaternion(this.camera.quaternion).add(_vOrigin);
    _vEnd.copy(this.raycaster.ray.direction).multiplyScalar(w.isMelee ? 2.5 : 42).add(_vOrigin);

    if (hits.length > 0) {
      const h = hits[0];
      _vEnd.copy(h.point);

      if (h.object.userData && h.object.userData.hitbox) {
        const bot = this.botManager.getBotById(h.object.userData.botId);
        if (bot && bot.alive) {
          const zone = h.object.userData.hitbox;
          const mult = zone === 'head' ? 2.5 : zone === 'limb' ? 0.75 : 1.0;
          const isHs = zone === 'head';
          this._showHitmarker(isHs);
          audioEngine.playHit(isHs);
          this._spawnImpactParticles(h.point, true, 4);
          this.botManager.damageBot(bot, Math.round(w.damage * mult), this.profile.nickname, 'alpha', w.shortName, isHs, true);
        }
      } else if (!w.isMelee) {
        if (h.face) _vNormal.copy(h.face.normal);
        else _vNormal.set(0, 1, 0);
        this._spawnDecal(h.point, _vNormal);
        this._spawnImpactParticles(h.point, false, 3);
      }
    }

    if (!w.isMelee) {
      this._spawnTracer(_vMuzzle, _vEnd, 'player');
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

    const dx = killerPos.x - this.player.pos.x;
    const dz = killerPos.z - this.player.pos.z;
    const worldAngle = Math.atan2(dx, -dz);
    this.damageAngle = (worldAngle + this.player.yaw) * (180 / Math.PI);
    this.damageDirTimer = 0.85;
    this.elDamageArc.style.transform = `rotate(${this.damageAngle.toFixed(1)}deg)`;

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
      this._lastRespawnSec = -1;
      this.scoreBravo += 1;
      this.input.resetAds();
      this.elScope.classList.add('hidden');
      this._lastShowScope = false;
      this.elRespawnKiller.textContent = `DIELIMINASI OLEH ${killerName.toUpperCase()}`;
      this.elRespawnOverlay.classList.remove('hidden');
      this._pushKillFeed(killerName, 'bravo', this.profile.nickname, 'alpha', 'RIFLE', false);
      this._updateScoreNumbers();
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

    this.elKillTitle.textContent = title;
    this.elKillSub.textContent = isHeadshot ? '+150 EXP • HEADSHOT' : '+100 EXP';
    this.elKillBanner.classList.remove('hidden');
    this.bannerTimer = 1.4;
  }

  _showHitmarker(isHs) {
    this.elHitmarker.classList.remove('hidden');
    this.elHitmarker.classList.toggle('hs', isHs);
    this.hitmarkerTimer = 0.14;
  }

  _pushKillFeed(kName, kTeam, vName, vTeam, wName, isHs) {
    const row = document.createElement('div');
    row.className = 'kf-row';
    row.innerHTML = `<span class="kf-${kTeam}">${kName}</span><span>[${wName}]</span>${isHs ? '<span class="kf-hs">HS</span>' : ''}<span class="kf-${vTeam}">${vName}</span>`;
    this.elKillFeed.prepend(row);
    while (this.elKillFeed.children.length > 4) this.elKillFeed.lastChild.remove();
    setTimeout(() => row.remove(), 4500);
  }

  _spawnTracer(start, end, type) {
    const t = this.tracerPool[this.tracerIdx];
    this.tracerIdx = (this.tracerIdx + 1) % this.tracerPool.length;
    const posAttr = t.line.geometry.attributes.position;
    posAttr.setXYZ(0, start.x, start.y, start.z);
    posAttr.setXYZ(1, end.x, end.y, end.z);
    posAttr.needsUpdate = true;
    t.line.material = type === 'player' ? this.matTracerPlayer : (type === 'alpha' ? this.matTracerAlpha : this.matTracerBravo);
    t.line.visible = true;
    t.life = 0.065;
  }

  _spawnDecal(point, normal) {
    const decal = this.decalPool[this.decalIdx];
    this.decalIdx = (this.decalIdx + 1) % this.decalPool.length;
    decal.position.copy(point).addScaledVector(normal, 0.015);
    _vLook.copy(point).add(normal);
    decal.lookAt(_vLook);
    decal.visible = true;
  }

  _spawnImpactParticles(point, isBlood, count) {
    const mat = isBlood ? this.matBlood : this.matSpark;
    for (let i = 0; i < count; i++) {
      const p = this.partPool[this.partIdx];
      this.partIdx = (this.partIdx + 1) % this.partPool.length;
      p.mesh.material = mat;
      p.mesh.position.copy(point);
      p.mesh.visible = true;
      p.vx = (Math.random() - 0.5) * 4;
      p.vy = Math.random() * 3.5;
      p.vz = (Math.random() - 0.5) * 4;
      p.life = 0.22;
    }
  }

  _applySoftAimAssist(dt) {
    if (!this.settings.aimAssist || !this.player.alive) return;
    this.camera.getWorldDirection(_vCamDir);
    this.camera.getWorldPosition(_vCamPos);

    const bots = this.botManager.bots;
    for (let i = 0; i < bots.length; i++) {
      const bot = bots[i];
      if (!bot.alive || bot.team !== 'bravo') continue;
      const bp = bot.model.root.position;
      _vTarget.set(bp.x - _vCamPos.x, 1.32 - _vCamPos.y, bp.z - _vCamPos.z);
      const distSq = _vTarget.lengthSq();
      if (distSq > 784 || distSq < 0.25) continue; // > 28m
      _vTarget.multiplyScalar(1 / Math.sqrt(distSq));
      if (_vCamDir.dot(_vTarget) > 0.992) {
        const targetYaw = Math.atan2(-_vTarget.x, -_vTarget.z);
        let diff = targetYaw - this.player.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.player.yaw += diff * Math.min(1, dt * 6);
        break;
      }
    }
  }

  _updateScoreNumbers() {
    this.elScoreAlpha.textContent = this.scoreAlpha;
    this.elScoreBravo.textContent = this.scoreBravo;
  }

  _updateHUDNumbers() {
    this._updateScoreNumbers();
    this.elHpVal.textContent = this.player.hp;
    this.elHpFill.style.width = `${this.player.hp}%`;
    this.elArmVal.textContent = this.player.armor;
    this.elArmFill.style.width = `${this.player.armor * 2}%`;

    const w = this.getCurrentWeapon();
    const a = this.ammoState[w.id];
    this.elAmmoMag.textContent = w.isMelee ? '∞' : a.mag;
    this.elAmmoRes.textContent = w.isMelee ? 'MELEE' : a.reserve;
  }

  _renderMinimap() {
    const ctx = this.minimapCtx;
    const sx = this.minimapScaleX;
    const sz = this.minimapScaleZ;
    const halfW = this.mapData.mapBounds.w / 2;
    const halfL = this.mapData.mapBounds.l / 2;

    // Salin peta statis yang sudah di-cache (1 operasi drawImage)
    ctx.drawImage(this.minimapStatic, 0, 0);

    const bots = this.botManager.bots;
    for (let i = 0; i < bots.length; i++) {
      const b = bots[i];
      if (!b.alive) continue;
      if (b.team === 'bravo' && b.radarReveal <= 0) continue;
      ctx.fillStyle = b.team === 'alpha' ? '#38bdf8' : '#ef4444';
      ctx.beginPath();
      ctx.arc((b.model.root.position.x + halfW) * sx, (b.model.root.position.z + halfL) * sz, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    if (this.player.alive) {
      const px = (this.player.pos.x + halfW) * sx;
      const py = (this.player.pos.z + halfL) * sz;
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
      this.elRespawnOverlay.classList.add('hidden');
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
    this._rafId = requestAnimationFrame(() => this._animate());

    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastFrame) / 1000);
    this.lastFrame = now;

    if (this.paused) return;

    // Update timer DOM hanya 1x per detik (saat angka detik berubah)
    this.matchTime = Math.max(0, this.matchTime - dt);
    const secInt = Math.floor(this.matchTime);
    if (secInt !== this._lastTimerSec) {
      this._lastTimerSec = secInt;
      const mins = String(Math.floor(secInt / 60)).padStart(2, '0');
      const secs = String(secInt % 60).padStart(2, '0');
      this.elTimer.textContent = `${mins}:${secs}`;
    }
    if (this.matchTime <= 0) this._checkMatchEnd();

    if (this.player.alive) {
      const w = this.getCurrentWeapon();
      const move = this.input.getMoveVector();
      const baseSpeed = 6.6 * w.speedMult * (this.input.crouching ? 0.58 : 1.0) * (this.input.ads ? 0.68 : 1.0);

      const sinY = Math.sin(this.player.yaw);
      const cosY = Math.cos(this.player.yaw);
      _vForward.set(-sinY, 0, -cosY);
      _vRight.set(cosY, 0, -sinY);

      this.player.pos.addScaledVector(_vForward, move.y * baseSpeed * dt);
      this.player.pos.addScaledVector(_vRight, move.x * baseSpeed * dt);

      const groundY = resolveCircleCollision(this.player.pos, 0.45, this.mapData.colliders, this.player.pos.y);
      this.player.velY -= 22 * dt;
      this.player.pos.y += this.player.velY * dt;
      if (this.player.pos.y <= groundY) {
        this.player.pos.y = groundY;
        this.player.velY = 0;
        this.player.onGround = true;
      }

      const targetEye = this.input.crouching ? 1.08 : 1.65;
      this.player.eyeHeight += (targetEye - this.player.eyeHeight) * Math.min(1, dt * 12);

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

      this.camera.position.set(this.player.pos.x, this.player.pos.y + this.player.eyeHeight, this.player.pos.z);
      this.camera.rotation.order = 'YXZ';
      this.camera.rotation.y = this.player.yaw;
      this.camera.rotation.x = this.player.pitch;

      if (this.fireTimer > 0) this.fireTimer -= dt;
      if (this.input.firing && w.auto) this._tryFire(false);

      if (this.reloading) {
        this.reloadElapsed += dt;
        const pct = Math.min(100, (this.reloadElapsed / w.reloadTime) * 100);
        this.elReloadFill.style.width = `${pct.toFixed(0)}%`;
        if (this.reloadElapsed >= w.reloadTime) {
          const a = this.ammoState[w.id];
          const needed = w.magSize - a.mag;
          const taken = Math.min(needed, a.reserve);
          a.mag += taken;
          a.reserve -= taken;
          this.reloading = false;
          this.elReloadWrap.classList.add('hidden');
          this._updateHUDNumbers();
        }
      }

      const targetAds = this.input.ads && !this.reloading && !w.isMelee ? 1 : 0;
      this.adsLerp += (targetAds - this.adsLerp) * Math.min(1, dt * 14);
      const targetFov = 72 + (w.adsFov - 72) * this.adsLerp;
      if (Math.abs(this.camera.fov - targetFov) > 0.15) {
        this.camera.fov = targetFov;
        this.camera.updateProjectionMatrix();
      }

      const showScope = Boolean(w.isSniper && this.adsLerp > 0.72);
      if (showScope !== this._lastShowScope) {
        this._lastShowScope = showScope;
        this.elScope.classList.toggle('hidden', !showScope);
        this.weaponRig.visible = !showScope;
      }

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

      // Update crosshair DOM hanya saat berubah signifikan
      this.spreadVisual = Math.max(0, this.spreadVisual - dt * 35);
      const hideCh = showScope || this.adsLerp > 0.8;
      if (hideCh !== this._lastCrosshairHidden) {
        this._lastCrosshairHidden = hideCh;
        this.elCrosshair.classList.toggle('hidden', hideCh);
      }
      if (!hideCh) {
        const gap = 6 + moveMag * 7 + this.spreadVisual;
        if (Math.abs(gap - this._lastCrosshairGap) > 0.45) {
          this._lastCrosshairGap = gap;
          this.elCrosshair.style.setProperty('--gap', `${gap.toFixed(1)}px`);
        }
      }
    } else {
      this.player.respawnTimer -= dt;
      const rSec = Math.max(1, Math.ceil(this.player.respawnTimer));
      if (rSec !== this._lastRespawnSec) {
        this._lastRespawnSec = rSec;
        this.elRespawnCount.textContent = rSec;
      }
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
        for (let i = 0; i < this.elSlotBtns.length; i++) {
          this.elSlotBtns[i].classList.toggle('active', i === 0);
        }
        this.elRespawnOverlay.classList.add('hidden');
        this._updateHUDNumbers();
      }
    }

    if (this.flashTimer > 0) {
      this.flashTimer -= dt;
      if (this.flashTimer <= 0 && this.currentWeaponMesh?.userData.muzzleFlash) {
        this.currentWeaponMesh.userData.muzzleFlash.visible = false;
      }
    }
    if (this.hitmarkerTimer > 0) {
      this.hitmarkerTimer -= dt;
      if (this.hitmarkerTimer <= 0) this.elHitmarker.classList.add('hidden');
    }
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.elKillBanner.classList.add('hidden');
    }
    if (this.damageFlash > 0) {
      this.damageFlash = Math.max(0, this.damageFlash - dt * 2.4);
      this.elDamageVig.style.opacity = this.damageFlash.toFixed(2);
    }
    if (this.damageDirTimer > 0) {
      this.damageDirTimer = Math.max(0, this.damageDirTimer - dt);
      this.elDamageArc.style.opacity = this.damageDirTimer.toFixed(2);
    }

    // Update Bots
    this.botManager.update(dt, this.player);

    // Update Pooled Tracers
    for (let i = 0; i < this.tracerPool.length; i++) {
      const t = this.tracerPool[i];
      if (t.life > 0) {
        t.life -= dt;
        if (t.life <= 0) t.line.visible = false;
      }
    }

    // Update Pooled Particles
    for (let i = 0; i < this.partPool.length; i++) {
      const p = this.partPool[i];
      if (p.life > 0) {
        p.life -= dt;
        if (p.life <= 0) {
          p.mesh.visible = false;
        } else {
          p.vy -= 11 * dt;
          p.mesh.position.x += p.vx * dt;
          p.mesh.position.y += p.vy * dt;
          p.mesh.position.z += p.vz * dt;
        }
      }
    }

    // Throttle Minimap ke ~12 FPS
    this.minimapTimer += dt;
    if (this.minimapTimer >= 0.08) {
      this.minimapTimer = 0;
      this._renderMinimap();
    }

    this.renderer.render(this.scene, this.camera);
  }

  destroy() {
    this.running = false;
    if (this._rafId) cancelAnimationFrame(this._rafId);
    window.removeEventListener('resize', this._onResize);
    this.input?.destroy();
    this.botManager?.destroy();

    this.tracerPool?.forEach((t) => t.line.geometry.dispose());
    this.matTracerPlayer?.dispose();
    this.matTracerAlpha?.dispose();
    this.matTracerBravo?.dispose();
    this.decalGeo?.dispose();
    this.decalMat?.dispose();
    this.partGeo?.dispose();
    this.matSpark?.dispose();
    this.matBlood?.dispose();
    this.renderer?.dispose();
  }
}
