import { initPWAGate } from './pwa.js';
import { getProfile, saveProfile, resetProfile, getSettings, saveSettings, getRankInfo, addMatchResult } from './storage.js';

let profile = getProfile();
let settings = getSettings();
let gameTextures = null;
let lobbyShowcase = null;
let activeGame = null;
let audioEngineRef = null;
let weaponsRef = null;
let gameModRef = null;

function setPatcher(pct, step, status) {
  document.getElementById('patcher-bar').style.width = `${pct}%`;
  document.getElementById('patcher-percent').textContent = `${pct}%`;
  document.getElementById('patcher-step').textContent = step;
  document.getElementById('patcher-status').textContent = status;
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function runPatcherAndBoot() {
  const patcher = document.getElementById('patcher-screen');
  patcher.classList.remove('hidden');

  setPatcher(15, 'ENGINE', 'Memuat engine WebGL 3D (Three.js)...');
  const [audioMod, texMod, wMod, gMod] = await Promise.all([
    import('./audio.js'),
    import('./textures.js'),
    import('./weapons.js'),
    import('./game.js')
  ]);
  audioEngineRef = audioMod.audioEngine;
  weaponsRef = wMod;
  gameModRef = gMod;

  setPatcher(52, 'PBR', 'Menyusun tekstur PBR HD (Warehouse, Cargo, Gunmetal)...');
  await wait(160);
  gameTextures = texMod.createGameTextures();

  setPatcher(82, 'AUDIO', 'Menyiapkan Spatial 3D Web Audio Synthesizer...');
  audioEngineRef.setVolume(settings.volume);
  await wait(160);

  setPatcher(100, 'READY', 'Semua aset siap. Membuka Tactical Lobby...');
  await wait(240);

  patcher.classList.add('hidden');
  openLobby();
}

function renderLobbyData() {
  profile = getProfile();
  const rank = getRankInfo(profile.exp);

  document.getElementById('lobby-nickname').textContent = profile.nickname;
  document.getElementById('lobby-rank-badge').textContent = rank.current.code;
  document.getElementById('lobby-rank-name').textContent = rank.current.name;
  document.getElementById('lobby-exp-fill').style.width = `${rank.progress}%`;
  document.getElementById('lobby-credits').textContent = profile.credits.toLocaleString('id-ID');

  const kd = profile.deaths > 0 ? (profile.kills / profile.deaths).toFixed(2) : profile.kills.toFixed(2);
  const hs = profile.kills > 0 ? Math.round((profile.headshots / profile.kills) * 100) : 0;

  document.getElementById('lobby-kd').textContent = kd;
  document.getElementById('lobby-hs').textContent = `${hs}%`;
  document.getElementById('lobby-kills').textContent = profile.kills;
  document.getElementById('lobby-wins').textContent = profile.wins;
  document.getElementById('lobby-bot-diff').value = settings.botDifficulty;

  // Render weapon cards
  const list = document.getElementById('weapon-list');
  list.innerHTML = '';
  weaponsRef.LOADOUT_PRIMARIES.forEach((id) => {
    const w = weaponsRef.WEAPONS[id];
    const card = document.createElement('div');
    card.className = `w-card ${profile.selectedPrimary === id ? 'active' : ''}`;
    card.innerHTML = `<strong>${w.name}</strong><small>${w.category}</small>`;
    card.onclick = () => {
      audioEngineRef.init();
      audioEngineRef.playClick();
      profile.selectedPrimary = id;
      saveProfile(profile);
      lobbyShowcase.setWeapon(id);
      renderLobbyData();
    };
    list.appendChild(card);
  });

  const sel = weaponsRef.WEAPONS[profile.selectedPrimary] || weaponsRef.WEAPONS.m4a1;
  document.getElementById('stat-w-name').textContent = sel.name;
  document.getElementById('stat-w-class').textContent = sel.category;
  document.getElementById('bar-dmg').style.width = `${sel.stats.dmg}%`;
  document.getElementById('bar-rof').style.width = `${sel.stats.rof}%`;
  document.getElementById('bar-acc').style.width = `${sel.stats.acc}%`;
  document.getElementById('bar-mob').style.width = `${sel.stats.mob}%`;
}

function openLobby() {
  document.getElementById('game-screen').classList.add('hidden');
  document.getElementById('lobby-screen').classList.remove('hidden');

  if (!lobbyShowcase) {
    lobbyShowcase = new gameModRef.LobbyShowcase(document.getElementById('lobby-canvas'), gameTextures);
    bindLobbyUI();
  }
  lobbyShowcase.setWeapon(profile.selectedPrimary || 'm4a1');
  lobbyShowcase.setActive(true);
  renderLobbyData();
}

function bindLobbyUI() {
  document.querySelectorAll('.btn-close-modal').forEach((btn) => {
    btn.onclick = () => document.getElementById(btn.dataset.close).classList.add('hidden');
  });

  // Profile modal
  document.getElementById('btn-open-profile').onclick = () => {
    audioEngineRef.init();
    audioEngineRef.playClick();
    document.getElementById('input-nickname').value = profile.nickname;
    const rank = getRankInfo(profile.exp);
    document.getElementById('profile-detail-stats').innerHTML = `
      <div>Pangkat: <b>${rank.current.name}</b> (${profile.exp} EXP)</div>
      <div>Total Match: <b>${profile.matches}</b> • Menang: <b>${profile.wins}</b></div>
      <div>Total Kill: <b>${profile.kills}</b> • Death: <b>${profile.deaths}</b> • Headshot: <b>${profile.headshots}</b></div>
    `;
    document.getElementById('modal-profile').classList.remove('hidden');
  };

  document.getElementById('btn-save-profile').onclick = () => {
    const val = document.getElementById('input-nickname').value.trim().toUpperCase();
    if (val) {
      profile.nickname = val.slice(0, 16);
      saveProfile(profile);
      renderLobbyData();
    }
    document.getElementById('modal-profile').classList.add('hidden');
  };

  // Settings modal
  const syncSettingLabels = () => {
    document.getElementById('val-sens').textContent = document.getElementById('set-sens').value;
    document.getElementById('val-ads-sens').textContent = document.getElementById('set-ads-sens').value;
    document.getElementById('val-vol').textContent = `${document.getElementById('set-vol').value}%`;
  };
  ['set-sens', 'set-ads-sens', 'set-vol'].forEach((id) => {
    document.getElementById(id).oninput = syncSettingLabels;
  });

  document.getElementById('btn-open-settings').onclick = () => {
    audioEngineRef.init();
    audioEngineRef.playClick();
    document.getElementById('set-graphics').value = settings.graphics;
    document.getElementById('set-sens').value = settings.sensitivity;
    document.getElementById('set-ads-sens').value = settings.adsSensitivity;
    document.getElementById('set-vol').value = settings.volume;
    document.getElementById('set-aim-assist').checked = settings.aimAssist;
    syncSettingLabels();
    document.getElementById('modal-settings').classList.remove('hidden');
  };

  document.getElementById('btn-save-settings').onclick = () => {
    settings.graphics = document.getElementById('set-graphics').value;
    settings.sensitivity = parseFloat(document.getElementById('set-sens').value);
    settings.adsSensitivity = parseFloat(document.getElementById('set-ads-sens').value);
    settings.volume = parseInt(document.getElementById('set-vol').value, 10);
    settings.aimAssist = document.getElementById('set-aim-assist').checked;
    saveSettings(settings);
    audioEngineRef.setVolume(settings.volume);
    document.getElementById('modal-settings').classList.add('hidden');
  };

  document.getElementById('btn-reset-data').onclick = () => {
    profile = resetProfile();
    renderLobbyData();
    document.getElementById('modal-settings').classList.add('hidden');
  };

  document.getElementById('lobby-bot-diff').onchange = (e) => {
    settings.botDifficulty = e.target.value;
    saveSettings(settings);
  };

  document.getElementById('btn-deploy-match').onclick = () => startMatch();
  document.getElementById('btn-end-lobby').onclick = () => {
    activeGame?.destroy();
    activeGame = null;
    openLobby();
  };
  document.getElementById('btn-end-rematch').onclick = () => {
    activeGame?.destroy();
    activeGame = null;
    startMatch();
  };
}

function startMatch() {
  audioEngineRef.init();
  audioEngineRef.playClick();

  // Attempt fullscreen landscape lock on deploy gesture
  try {
    if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
      document.documentElement.requestFullscreen().catch(() => {});
    }
    screen.orientation?.lock?.('landscape').catch(() => {});
  } catch (_) {}

  lobbyShowcase.setActive(false);
  document.getElementById('lobby-screen').classList.add('hidden');
  document.getElementById('game-screen').classList.remove('hidden');

  activeGame = new gameModRef.FPSGame({
    textures: gameTextures,
    profile: getProfile(),
    settings: getSettings(),
    onQuit: () => {
      activeGame = null;
      openLobby();
    },
    onMatchEnd: (res) => {
      const reward = addMatchResult(res);
      const badge = document.getElementById('end-result-badge');
      badge.textContent = res.won ? 'VICTORY' : 'DEFEAT';
      badge.className = `end-badge ${res.won ? 'victory' : 'defeat'}`;
      document.getElementById('end-score-line').textContent = `${res.scoreAlpha} — ${res.scoreBravo}`;
      document.getElementById('end-kills').textContent = res.kills;
      document.getElementById('end-deaths').textContent = res.deaths;
      document.getElementById('end-hs').textContent = res.headshots;
      document.getElementById('end-reward').textContent = `+${reward.earnedCredits} PTS`;

      const ru = document.getElementById('end-rankup');
      if (reward.rankedUp) {
        ru.textContent = `RANK UP! SEKARANG ${reward.rankedUp}`;
        ru.classList.remove('hidden');
      } else {
        ru.classList.add('hidden');
      }
      document.getElementById('end-overlay').classList.remove('hidden');
    }
  });
}

// Entry Point: Strict PWA Standalone Gate
initPWAGate(() => {
  runPatcherAndBoot();
});
