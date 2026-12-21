import * as THREE from 'three';

export function buildWarehouseMap(scene, textures, graphics = 'medium') {
  const colliders = [];
  const colliderMeshes = [];
  const isHigh = graphics === 'high';

  const W = 54;
  const L = 66;
  const H = 12;

  const makeMat = (opts) => {
    if (isHigh) return new THREE.MeshStandardMaterial(opts);
    const lambertOpts = {};
    if (opts.color !== undefined) lambertOpts.color = opts.color;
    if (opts.map !== undefined) lambertOpts.map = opts.map;
    return new THREE.MeshLambertMaterial(lambertOpts);
  };

  const matFloor = makeMat({ map: textures.floor, roughness: 0.85, metalness: 0.1 });
  const matWall = makeMat({ map: textures.wall, roughness: 0.8, metalness: 0.15 });
  const matRoof = makeMat({ color: 0x181f29, roughness: 0.9 });
  const matBlue = makeMat({ map: textures.containerBlue, roughness: 0.55, metalness: 0.45 });
  const matRed = makeMat({ map: textures.containerRed, roughness: 0.55, metalness: 0.45 });
  const matOlive = makeMat({ map: textures.containerOlive, roughness: 0.6, metalness: 0.35 });
  const matCrate = makeMat({ map: textures.crate, roughness: 0.85, metalness: 0.05 });
  const matBarrier = makeMat({ map: textures.barrier, roughness: 0.82, metalness: 0.1 });
  const matSteel = makeMat({ color: 0x26303d, roughness: 0.5, metalness: 0.7 });

  const addSolidBox = (x, y, z, w, h, d, mat, castShadow = false) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y + h / 2, z);
    mesh.castShadow = isHigh && castShadow;
    mesh.receiveShadow = isHigh;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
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
  floor.receiveShadow = isHigh;
  floor.matrixAutoUpdate = false;
  floor.updateMatrix();
  scene.add(floor);
  colliderMeshes.push(floor);

  // Outer Warehouse Walls
  addSolidBox(0, 0, -L / 2 - 0.5, W + 2, H, 1, matWall, false);
  addSolidBox(0, 0,  L / 2 + 0.5, W + 2, H, 1, matWall, false);
  addSolidBox(-W / 2 - 0.5, 0, 0, 1, H, L, matWall, false);
  addSolidBox( W / 2 + 0.5, 0, 0, 1, H, L, matWall, false);

  // Industrial Steel Roof Beams (shared geometry)
  const beamGeo = new THREE.BoxGeometry(W, 0.7, 0.8);
  for (let z = -26; z <= 26; z += 13) {
    const beam = new THREE.Mesh(beamGeo, matSteel);
    beam.position.set(0, H - 0.5, z);
    beam.matrixAutoUpdate = false;
    beam.updateMatrix();
    scene.add(beam);
  }
  const roofGeo = new THREE.BoxGeometry(14, 0.4, L);
  const roofSideL = new THREE.Mesh(roofGeo, matRoof);
  roofSideL.position.set(-W / 2 + 7, H, 0);
  roofSideL.matrixAutoUpdate = false;
  roofSideL.updateMatrix();
  const roofSideR = new THREE.Mesh(roofGeo, matRoof);
  roofSideR.position.set(W / 2 - 7, H, 0);
  roofSideR.matrixAutoUpdate = false;
  roofSideR.updateMatrix();
  scene.add(roofSideL, roofSideR);

  // Spawn Zone Team Markers on Floor
  const spawnMarkGeo = new THREE.PlaneGeometry(18, 6);
  const alphaMark = new THREE.Mesh(
    spawnMarkGeo,
    new THREE.MeshBasicMaterial({ color: 0x0ea5e9, transparent: true, opacity: 0.22 })
  );
  alphaMark.rotation.x = -Math.PI / 2;
  alphaMark.position.set(0, 0.02, 27);
  alphaMark.matrixAutoUpdate = false;
  alphaMark.updateMatrix();
  scene.add(alphaMark);

  const bravoMark = new THREE.Mesh(
    spawnMarkGeo,
    new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.22 })
  );
  bravoMark.rotation.x = -Math.PI / 2;
  bravoMark.position.set(0, 0.02, -27);
  bravoMark.matrixAutoUpdate = false;
  bravoMark.updateMatrix();
  scene.add(bravoMark);

  // Center Cargo Hub
  addSolidBox(0, 0, 0, 4.2, 3.4, 9.5, matOlive, true);
  addSolidBox(-6.5, 0, 0, 2.2, 1.35, 3.6, matBarrier, false);
  addSolidBox( 6.5, 0, 0, 2.2, 1.35, 3.6, matBarrier, false);

  // Mid Flank Shipping Containers
  addSolidBox(-14.5, 0, -9.5, 3.6, 3.4, 10.5, matRed, true);
  addSolidBox( 14.5, 0,  9.5, 3.6, 3.4, 10.5, matBlue, true);
  addSolidBox(-14.5, 0,  11.5, 3.6, 3.4, 8.5, matBlue, true);
  addSolidBox( 14.5, 0, -11.5, 3.6, 3.4, 8.5, matRed, true);

  // Stacked Double-Height Tactical Containers on Far Edges
  addSolidBox(-22.5, 0, 0, 3.6, 3.4, 11.0, matOlive, true);
  addSolidBox(-22.5, 3.4, 0, 3.6, 3.4, 11.0, matBlue, false);
  addSolidBox( 22.5, 0, 0, 3.6, 3.4, 11.0, matOlive, true);
  addSolidBox( 22.5, 3.4, 0, 3.6, 3.4, 11.0, matRed, false);

  // Spawn Protection Walls
  addSolidBox(0, 0,  20.5, 9.5, 2.8, 1.6, matBarrier, false);
  addSolidBox(0, 0, -20.5, 9.5, 2.8, 1.6, matBarrier, false);

  // Supply Crate Clusters
  addSolidBox(-7.5, 0,  13.5, 2.2, 2.0, 2.2, matCrate, false);
  addSolidBox(-5.2, 0,  14.2, 1.8, 1.3, 1.8, matCrate, false);
  addSolidBox( 7.5, 0, -13.5, 2.2, 2.0, 2.2, matCrate, false);
  addSolidBox( 5.2, 0, -14.2, 1.8, 1.3, 1.8, matCrate, false);

  addSolidBox( 8.2, 0,  13.5, 2.0, 1.5, 2.0, matCrate, false);
  addSolidBox(-8.2, 0, -13.5, 2.0, 1.5, 2.0, matCrate, false);

  addSolidBox(-19.5, 0,  21.0, 2.6, 1.8, 2.6, matCrate, false);
  addSolidBox( 19.5, 0, -21.0, 2.6, 1.8, 2.6, matCrate, false);
  addSolidBox( 19.5, 0,  21.0, 2.6, 1.8, 2.6, matCrate, false);
  addSolidBox(-19.5, 0, -21.0, 2.6, 1.8, 2.6, matCrate, false);

  // Structural Concrete Columns
  const pillarCoords = [
    [-11, -22], [11, -22], [-11, 22], [11, 22]
  ];
  pillarCoords.forEach(([px, pz]) => {
    addSolidBox(px, 0, pz, 1.8, H, 1.8, matSteel, false);
  });

  // Overhead Warm Industrial Lights (shared geometry + material)
  const lampGeo = new THREE.BoxGeometry(3.2, 0.15, 0.8);
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xfef3c7 });
  [-18, 0, 18].forEach((z) => {
    [-12, 12].forEach((x) => {
      const lamp = new THREE.Mesh(lampGeo, lampMat);
      lamp.position.set(x, H - 0.9, z);
      lamp.matrixAutoUpdate = false;
      lamp.updateMatrix();
      scene.add(lamp);
    });
  });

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
  const rSq = radius * radius;
  for (let i = 0; i < colliders.length; i++) {
    const b = colliders[i];
    if (
      pos.x + radius <= b.minX || pos.x - radius >= b.maxX ||
      pos.z + radius <= b.minZ || pos.z - radius >= b.maxZ
    ) {
      continue;
    }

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

      if (distSq < rSq) {
        if (distSq > 0.00001) {
          const dist = Math.sqrt(distSq);
          const push = radius - dist;
          pos.x += (dx / dist) * push;
          pos.z += (dz / dist) * push;
        } else {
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
