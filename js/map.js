import * as THREE from 'three';

export function buildWarehouseMap(scene, textures) {
  const colliders = [];
  const colliderMeshes = [];

  const W = 54;
  const L = 66;
  const H = 12;

  const matFloor = new THREE.MeshStandardMaterial({ map: textures.floor, roughness: 0.85, metalness: 0.1 });
  const matWall = new THREE.MeshStandardMaterial({ map: textures.wall, roughness: 0.8, metalness: 0.15 });
  const matRoof = new THREE.MeshStandardMaterial({ color: 0x181f29, roughness: 0.9 });
  const matBlue = new THREE.MeshStandardMaterial({ map: textures.containerBlue, roughness: 0.55, metalness: 0.45 });
  const matRed = new THREE.MeshStandardMaterial({ map: textures.containerRed, roughness: 0.55, metalness: 0.45 });
  const matOlive = new THREE.MeshStandardMaterial({ map: textures.containerOlive, roughness: 0.6, metalness: 0.35 });
  const matCrate = new THREE.MeshStandardMaterial({ map: textures.crate, roughness: 0.85, metalness: 0.05 });
  const matBarrier = new THREE.MeshStandardMaterial({ map: textures.barrier, roughness: 0.82, metalness: 0.1 });
  const matSteel = new THREE.MeshStandardMaterial({ color: 0x26303d, roughness: 0.5, metalness: 0.7 });

  const addSolidBox = (x, y, z, w, h, d, mat, castShadow = true) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y + h / 2, z);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    scene.add(mesh);
    colliderMeshes.push(mesh);
    colliders.push({
      minX: x - w / 2,
      maxX: x + w / 2,
      minY: y,
      maxY: y + h,
      minZ: z - d / 2,
      maxZ: z + d / 2
    });
    return mesh;
  };

  // Floor
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, L), matFloor);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  colliderMeshes.push(floor);

  // Outer Warehouse Walls
  addSolidBox(0, 0, -L / 2 - 0.5, W + 2, H, 1, matWall, false);
  addSolidBox(0, 0,  L / 2 + 0.5, W + 2, H, 1, matWall, false);
  addSolidBox(-W / 2 - 0.5, 0, 0, 1, H, L, matWall, false);
  addSolidBox( W / 2 + 0.5, 0, 0, 1, H, L, matWall, false);

  // Industrial Steel Roof Beams + Skylight Gaps
  for (let z = -26; z <= 26; z += 13) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(W, 0.7, 0.8), matSteel);
    beam.position.set(0, H - 0.5, z);
    scene.add(beam);
  }
  const roofSideL = new THREE.Mesh(new THREE.BoxGeometry(14, 0.4, L), matRoof);
  roofSideL.position.set(-W / 2 + 7, H, 0);
  const roofSideR = new THREE.Mesh(new THREE.BoxGeometry(14, 0.4, L), matRoof);
  roofSideR.position.set(W / 2 - 7, H, 0);
  scene.add(roofSideL, roofSideR);

  // Spawn Zone Team Markers on Floor
  const alphaMark = new THREE.Mesh(
    new THREE.PlaneGeometry(18, 6),
    new THREE.MeshBasicMaterial({ color: 0x0ea5e9, transparent: true, opacity: 0.22 })
  );
  alphaMark.rotation.x = -Math.PI / 2;
  alphaMark.position.set(0, 0.02, 27);
  scene.add(alphaMark);

  const bravoMark = new THREE.Mesh(
    new THREE.PlaneGeometry(18, 6),
    new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.22 })
  );
  bravoMark.rotation.x = -Math.PI / 2;
  bravoMark.position.set(0, 0.02, -27);
  scene.add(bravoMark);

  // --- SYMMETRICAL WAREHOUSE LAYOUT (POINT BLANK / COD CQB STYLE) ---
  // Center Cargo Hub
  addSolidBox(0, 0, 0, 4.2, 3.4, 9.5, matOlive);
  addSolidBox(-6.5, 0, 0, 2.2, 1.35, 3.6, matBarrier);
  addSolidBox( 6.5, 0, 0, 2.2, 1.35, 3.6, matBarrier);

  // Mid Flank Shipping Containers
  addSolidBox(-14.5, 0, -9.5, 3.6, 3.4, 10.5, matRed);
  addSolidBox( 14.5, 0,  9.5, 3.6, 3.4, 10.5, matBlue);
  addSolidBox(-14.5, 0,  11.5, 3.6, 3.4, 8.5, matBlue);
  addSolidBox( 14.5, 0, -11.5, 3.6, 3.4, 8.5, matRed);

  // Stacked Double-Height Tactical Containers on Far Edges
  addSolidBox(-22.5, 0, 0, 3.6, 3.4, 11.0, matOlive);
  addSolidBox(-22.5, 3.4, 0, 3.6, 3.4, 11.0, matBlue);
  addSolidBox( 22.5, 0, 0, 3.6, 3.4, 11.0, matOlive);
  addSolidBox( 22.5, 3.4, 0, 3.6, 3.4, 11.0, matRed);

  // Spawn Protection Walls (prevent direct cross-map spawn killing)
  addSolidBox(0, 0,  20.5, 9.5, 2.8, 1.6, matBarrier);
  addSolidBox(0, 0, -20.5, 9.5, 2.8, 1.6, matBarrier);

  // Supply Crate Clusters (Head-glitch & CQB Cover)
  addSolidBox(-7.5, 0,  13.5, 2.2, 2.0, 2.2, matCrate);
  addSolidBox(-5.2, 0,  14.2, 1.8, 1.3, 1.8, matCrate);
  addSolidBox( 7.5, 0, -13.5, 2.2, 2.0, 2.2, matCrate);
  addSolidBox( 5.2, 0, -14.2, 1.8, 1.3, 1.8, matCrate);

  addSolidBox( 8.2, 0,  13.5, 2.0, 1.5, 2.0, matCrate);
  addSolidBox(-8.2, 0, -13.5, 2.0, 1.5, 2.0, matCrate);

  addSolidBox(-19.5, 0,  21.0, 2.6, 1.8, 2.6, matCrate);
  addSolidBox( 19.5, 0, -21.0, 2.6, 1.8, 2.6, matCrate);
  addSolidBox( 19.5, 0,  21.0, 2.6, 1.8, 2.6, matCrate);
  addSolidBox(-19.5, 0, -21.0, 2.6, 1.8, 2.6, matCrate);

  // Structural Concrete Columns
  const pillarCoords = [
    [-11, -22], [11, -22], [-11, 22], [11, 22]
  ];
  pillarCoords.forEach(([px, pz]) => {
    addSolidBox(px, 0, pz, 1.8, H, 1.8, matSteel);
  });

  // Overhead Warm Industrial Lights (emissive panels)
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xfef3c7 });
  [-18, 0, 18].forEach((z) => {
    [-12, 12].forEach((x) => {
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.15, 0.8), lampMat);
      lamp.position.set(x, H - 0.9, z);
      scene.add(lamp);
    });
  });

  // Tactical Waypoints (guaranteed outside all colliders)
  const waypoints = [
    new THREE.Vector3(-18, 0,  27), new THREE.Vector3(  0, 0,  27), new THREE.Vector3( 18, 0,  27),
    new THREE.Vector3(-21, 0,  14), new THREE.Vector3(-10, 0,  18), new THREE.Vector3( 10, 0,  18), new THREE.Vector3( 21, 0,  14),
    new THREE.Vector3(-10, 0,   8), new THREE.Vector3(  0, 0,   9), new THREE.Vector3( 10, 0,   8),
    new THREE.Vector3(-18, 0,   0), new THREE.Vector3(-10, 0,   0), new THREE.Vector3( 10, 0,   0), new THREE.Vector3( 18, 0,   0),
    new THREE.Vector3(-10, 0,  -8), new THREE.Vector3(  0, 0,  -9), new THREE.Vector3( 10, 0,  -8),
    new THREE.Vector3(-21, 0, -14), new THREE.Vector3(-10, 0, -18), new THREE.Vector3( 10, 0, -18), new THREE.Vector3( 21, 0, -14),
    new THREE.Vector3(-18, 0, -27), new THREE.Vector3(  0, 0, -27), new THREE.Vector3( 18, 0, -27)
  ];

  const alphaSpawns = [
    new THREE.Vector3(-12, 0, 28),
    new THREE.Vector3(-6, 0, 29),
    new THREE.Vector3(0, 0, 28),
    new THREE.Vector3(6, 0, 29),
    new THREE.Vector3(12, 0, 28)
  ];

  const bravoSpawns = [
    new THREE.Vector3(-12, 0, -28),
    new THREE.Vector3(-6, 0, -29),
    new THREE.Vector3(0, 0, -28),
    new THREE.Vector3(6, 0, -29),
    new THREE.Vector3(12, 0, -28)
  ];

  return {
    colliders,
    colliderMeshes,
    waypoints,
    alphaSpawns,
    bravoSpawns,
    mapBounds: { w: W, l: L }
  };
}

export function resolveCircleCollision(pos, radius, colliders, footY = 0) {
  let groundY = 0;
  for (let i = 0; i < colliders.length; i++) {
    const b = colliders[i];
    const insideXZ =
      pos.x + radius > b.minX && pos.x - radius < b.maxX &&
      pos.z + radius > b.minZ && pos.z - radius < b.maxZ;

    if (!insideXZ) continue;

    // Allow standing on top of low crates/barriers
    if (footY >= b.maxY - 0.35 && b.maxY <= 2.1) {
      if (b.maxY > groundY) groundY = b.maxY;
      continue;
    }

    if (footY < b.maxY - 0.1) {
      const closestX = Math.max(b.minX, Math.min(pos.x, b.maxX));
      const closestZ = Math.max(b.minZ, Math.min(pos.z, b.maxZ));
      const dx = pos.x - closestX;
      const dz = pos.z - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq < radius * radius) {
        if (distSq > 0.00001) {
          const dist = Math.sqrt(distSq);
          const push = radius - dist;
          pos.x += (dx / dist) * push;
          pos.z += (dz / dist) * push;
        } else {
          // Center inside box fallback
          const penL = Math.abs(pos.x - b.minX);
          const penR = Math.abs(b.maxX - pos.x);
          const penT = Math.abs(pos.z - b.minZ);
          const penB = Math.abs(b.maxZ - pos.z);
          const m = Math.min(penL, penR, penT, penB);
          if (m === penL) pos.x = b.minX - radius;
          else if (m === penR) pos.x = b.maxX + radius;
          else if (m === penT) pos.z = b.minZ - radius;
          else pos.z = b.maxZ + radius;
        }
      }
    }
  }
  return groundY;
}
