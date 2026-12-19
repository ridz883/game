import * as THREE from 'three';

export const WEAPONS = {
  m4a1: {
    id: 'm4a1',
    name: 'M4A1-TAC',
    shortName: 'M4A1',
    category: 'ASSAULT RIFLE',
    slot: 0,
    auto: true,
    damage: 29,
    fireRate: 0.095,
    magSize: 30,
    reserve: 120,
    reloadTime: 1.85,
    recoil: 0.022,
    spreadHip: 0.024,
    spreadAds: 0.005,
    adsFov: 52,
    range: 95,
    speedMult: 1.0,
    stats: { dmg: 68, rof: 78, acc: 76, mob: 74 },
    hipPos: [0.24, -0.22, -0.44],
    adsPos: [0.0, -0.145, -0.32]
  },
  mp7: {
    id: 'mp7',
    name: 'MP7-SPEC',
    shortName: 'MP7',
    category: 'SMG',
    slot: 0,
    auto: true,
    damage: 22,
    fireRate: 0.068,
    magSize: 40,
    reserve: 160,
    reloadTime: 1.5,
    recoil: 0.017,
    spreadHip: 0.030,
    spreadAds: 0.009,
    adsFov: 56,
    range: 65,
    speedMult: 1.12,
    stats: { dmg: 52, rof: 94, acc: 64, mob: 92 },
    hipPos: [0.22, -0.21, -0.40],
    adsPos: [0.0, -0.14, -0.30]
  },
  awm: {
    id: 'awm',
    name: 'AWM-RECON',
    shortName: 'AWM',
    category: 'SNIPER RIFLE',
    slot: 0,
    auto: false,
    isSniper: true,
    damage: 98,
    fireRate: 1.15,
    magSize: 5,
    reserve: 25,
    reloadTime: 2.35,
    recoil: 0.075,
    spreadHip: 0.075,
    spreadAds: 0.0008,
    adsFov: 22,
    range: 140,
    speedMult: 0.88,
    stats: { dmg: 99, rof: 24, acc: 98, mob: 56 },
    hipPos: [0.26, -0.24, -0.48],
    adsPos: [0.0, -0.16, -0.30]
  },
  glock: {
    id: 'glock',
    name: 'GLOCK-18T',
    shortName: 'GLOCK',
    category: 'PISTOL',
    slot: 1,
    auto: false,
    damage: 24,
    fireRate: 0.16,
    magSize: 17,
    reserve: 68,
    reloadTime: 1.25,
    recoil: 0.02,
    spreadHip: 0.026,
    spreadAds: 0.008,
    adsFov: 58,
    range: 55,
    speedMult: 1.15,
    stats: { dmg: 54, rof: 65, acc: 72, mob: 96 },
    hipPos: [0.21, -0.22, -0.38],
    adsPos: [0.0, -0.135, -0.32]
  },
  karambit: {
    id: 'karambit',
    name: 'KARAMBIT-X',
    shortName: 'KNIFE',
    category: 'MELEE',
    slot: 2,
    auto: false,
    isMelee: true,
    damage: 65,
    fireRate: 0.45,
    magSize: 1,
    reserve: 0,
    reloadTime: 0,
    recoil: 0.0,
    spreadHip: 0,
    spreadAds: 0,
    adsFov: 70,
    range: 2.9,
    speedMult: 1.25,
    stats: { dmg: 85, rof: 70, acc: 100, mob: 100 },
    hipPos: [0.24, -0.24, -0.36],
    adsPos: [0.24, -0.24, -0.36]
  }
};

export const LOADOUT_PRIMARIES = ['m4a1', 'mp7', 'awm'];

export function createWeaponModel(weaponId, textures) {
  const group = new THREE.Group();
  const darkMetal = new THREE.MeshStandardMaterial({
    color: 0x1c222a,
    map: textures ? textures.gunmetal : null,
    roughness: 0.42,
    metalness: 0.72
  });
  const polymer = new THREE.MeshStandardMaterial({
    color: 0x2a313b,
    roughness: 0.75,
    metalness: 0.15
  });
  const accentAmber = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    roughness: 0.4,
    metalness: 0.55
  });
  const oliveBody = new THREE.MeshStandardMaterial({
    color: 0x3f4e37,
    roughness: 0.65,
    metalness: 0.2
  });
  const steel = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.25,
    metalness: 0.9
  });
  const holoGlass = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.28
  });
  const redDot = new THREE.MeshBasicMaterial({ color: 0xef4444 });

  const addBox = (w, h, d, mat, x, y, z, rx = 0) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    if (rx) m.rotation.x = rx;
    group.add(m);
    return m;
  };

  let muzzleZ = -0.58;

  if (weaponId === 'm4a1') {
    addBox(0.068, 0.088, 0.34, darkMetal, 0, 0, 0);          // Receiver
    addBox(0.056, 0.062, 0.30, polymer, 0, 0.008, -0.29);     // Tactical handguard
    addBox(0.072, 0.016, 0.28, accentAmber, 0, 0.008, -0.28); // Side rail accents
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.26, 10), steel);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.014, -0.50);
    group.add(barrel);
    addBox(0.044, 0.15, 0.072, darkMetal, 0, -0.10, -0.05, 0.18); // Magazine
    addBox(0.042, 0.12, 0.055, polymer, 0, -0.09, 0.10, -0.28);   // Pistol grip
    addBox(0.048, 0.095, 0.22, polymer, 0, -0.01, 0.26);          // Stock
    // Holographic sight
    addBox(0.05, 0.018, 0.10, darkMetal, 0, 0.055, -0.02);
    addBox(0.048, 0.042, 0.006, holoGlass, 0, 0.082, -0.02);
    addBox(0.005, 0.005, 0.005, redDot, 0, 0.082, -0.02);
    muzzleZ = -0.65;
  } else if (weaponId === 'mp7') {
    addBox(0.062, 0.095, 0.34, polymer, 0, 0, -0.04);
    addBox(0.066, 0.022, 0.24, accentAmber, 0, 0.032, -0.06);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.14, 10), darkMetal);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.012, -0.27);
    group.add(barrel);
    addBox(0.038, 0.19, 0.05, darkMetal, 0, -0.12, 0.04, -0.12); // Extended grip mag
    addBox(0.03, 0.09, 0.035, polymer, 0, -0.08, -0.15);          // Foregrip
    addBox(0.04, 0.034, 0.065, darkMetal, 0, 0.064, -0.04);       // Red dot housing
    addBox(0.005, 0.005, 0.005, redDot, 0, 0.068, -0.04);
    muzzleZ = -0.36;
  } else if (weaponId === 'awm') {
    addBox(0.066, 0.082, 0.48, oliveBody, 0, -0.005, 0.02); // Chassis
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.020, 0.56, 12), darkMetal);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.02, -0.45);
    group.add(barrel);
    addBox(0.046, 0.036, 0.065, steel, 0, 0.02, -0.73); // Muzzle brake
    addBox(0.048, 0.09, 0.09, darkMetal, 0, -0.07, -0.06); // Mag
    addBox(0.05, 0.10, 0.25, oliveBody, 0, -0.015, 0.34);  // Stock
    // Sniper Scope
    const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.022, 0.28, 12), darkMetal);
    scope.rotation.x = Math.PI / 2;
    scope.position.set(0, 0.085, -0.06);
    group.add(scope);
    addBox(0.02, 0.04, 0.02, steel, 0, 0.055, -0.13);
    addBox(0.02, 0.04, 0.02, steel, 0, 0.055, 0.01);
    muzzleZ = -0.78;
  } else if (weaponId === 'glock') {
    addBox(0.046, 0.052, 0.24, darkMetal, 0, 0.02, -0.05); // Slide
    addBox(0.044, 0.03, 0.22, polymer, 0, -0.015, -0.04);  // Frame
    addBox(0.04, 0.125, 0.058, polymer, 0, -0.08, 0.04, -0.24); // Grip
    addBox(0.012, 0.012, 0.01, accentAmber, 0, 0.05, -0.15);    // Front sight
    muzzleZ = -0.19;
  } else {
    // Karambit Tactical Knife
    addBox(0.024, 0.032, 0.13, polymer, 0, -0.02, 0.03);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.006, 8, 16), accentAmber);
    ring.position.set(0, -0.02, 0.105);
    ring.rotation.y = Math.PI / 2;
    group.add(ring);
    const blade = addBox(0.008, 0.038, 0.16, steel, 0, 0.005, -0.09, 0.22);
    blade.rotation.z = 0.08;
    muzzleZ = -0.20;
  }

  // Muzzle flash sprite-like star mesh
  const flashMat = new THREE.MeshBasicMaterial({
    color: 0xffd166,
    transparent: true,
    opacity: 0.95,
    side: THREE.DoubleSide
  });
  const flash = new THREE.Group();
  const p1 = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.16), flashMat);
  const p2 = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.16), flashMat);
  p2.rotation.z = Math.PI / 4;
  flash.add(p1, p2);
  flash.position.set(0, 0.015, muzzleZ);
  flash.visible = false;
  group.add(flash);

  group.userData.muzzleFlash = flash;
  return group;
}
