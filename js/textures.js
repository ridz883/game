import * as THREE from 'three';

function makeCanvasTex(size, drawFn, repeatX = 1, repeatY = 1) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  drawFn(ctx, size);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function addGrain(ctx, size, alpha = 18) {
  const img = ctx.getImageData(0, 0, size, size);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() - 0.5) * alpha;
    d[i] = Math.max(0, Math.min(255, d[i] + n));
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
  }
  ctx.putImageData(img, 0, 0);
}

function makeContainerTexture(baseHex, darkHex, stripeHex) {
  return makeCanvasTex(256, (ctx, s) => {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, s, s);
    // Corrugated steel ribs
    for (let x = 0; x < s; x += 16) {
      ctx.fillStyle = darkHex;
      ctx.fillRect(x, 0, 6, s);
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.fillRect(x + 6, 0, 3, s);
    }
    // Structural top/bottom steel frame
    ctx.fillStyle = darkHex;
    ctx.fillRect(0, 0, s, 14);
    ctx.fillRect(0, s - 14, s, 14);
    // Tactical hazard stencil stripe
    ctx.fillStyle = stripeHex;
    ctx.fillRect(18, 26, 68, 12);
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.font = 'bold 14px monospace';
    ctx.fillText('SF-09', 175, 42);
    addGrain(ctx, s, 20);
  }, 1, 1);
}

export function createGameTextures() {
  const floor = makeCanvasTex(512, (ctx, s) => {
    ctx.fillStyle = '#3b414a';
    ctx.fillRect(0, 0, s, s);
    // Concrete slab joints
    ctx.strokeStyle = '#252a31';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, s - 4, s - 4);
    ctx.beginPath();
    ctx.moveTo(s / 2, 0); ctx.lineTo(s / 2, s);
    ctx.moveTo(0, s / 2); ctx.lineTo(s, s / 2);
    ctx.stroke();
    // Subtle oil/wear patches
    for (let i = 0; i < 14; i++) {
      ctx.fillStyle = `rgba(20, 24, 30, ${0.06 + Math.random() * 0.08})`;
      ctx.beginPath();
      ctx.arc(Math.random() * s, Math.random() * s, 16 + Math.random() * 44, 0, Math.PI * 2);
      ctx.fill();
    }
    addGrain(ctx, s, 26);
  }, 14, 17);

  const wall = makeCanvasTex(256, (ctx, s) => {
    ctx.fillStyle = '#474f59';
    ctx.fillRect(0, 0, s, s);
    // Lower darker concrete wainscot
    ctx.fillStyle = '#323942';
    ctx.fillRect(0, s * 0.62, s, s * 0.38);
    // Yellow tactical warning stripe
    ctx.fillStyle = '#d97706';
    ctx.fillRect(0, s * 0.59, s, 9);
    // Vertical panel seams
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    for (let x = 0; x < s; x += 64) ctx.fillRect(x, 0, 3, s);
    addGrain(ctx, s, 22);
  }, 10, 1);

  const crate = makeCanvasTex(256, (ctx, s) => {
    ctx.fillStyle = '#7c5c3b';
    ctx.fillRect(0, 0, s, s);
    // Wooden planks
    ctx.strokeStyle = '#4a351f';
    ctx.lineWidth = 4;
    for (let y = 0; y < s; y += 32) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(s, y); ctx.stroke();
    }
    // Outer frame + diagonal brace
    ctx.lineWidth = 18;
    ctx.strokeStyle = '#5c4228';
    ctx.strokeRect(9, 9, s - 18, s - 18);
    ctx.beginPath(); ctx.moveTo(16, 16); ctx.lineTo(s - 16, s - 16); ctx.stroke();
    // Stencil
    ctx.fillStyle = '#1f1710';
    ctx.font = 'bold 20px monospace';
    ctx.fillText('AMMO', 96, 134);
    addGrain(ctx, s, 24);
  });

  const barrier = makeCanvasTex(256, (ctx, s) => {
    ctx.fillStyle = '#646c75';
    ctx.fillRect(0, 0, s, s);
    // Hazard stripes top
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(0, 0, s, 28);
    ctx.fillStyle = '#111827';
    for (let x = -32; x < s + 32; x += 36) {
      ctx.beginPath();
      ctx.moveTo(x, 0); ctx.lineTo(x + 18, 0);
      ctx.lineTo(x + 4, 28); ctx.lineTo(x - 14, 28);
      ctx.closePath(); ctx.fill();
    }
    addGrain(ctx, s, 28);
  });

  const gunmetal = makeCanvasTex(128, (ctx, s) => {
    ctx.fillStyle = '#1e242c';
    ctx.fillRect(0, 0, s, s);
    addGrain(ctx, s, 16);
  });

  return {
    floor,
    wall,
    crate,
    barrier,
    gunmetal,
    containerBlue: makeContainerTexture('#1e4469', '#122b44', '#38bdf8'),
    containerRed: makeContainerTexture('#7a2424', '#4d1414', '#f59e0b'),
    containerOlive: makeContainerTexture('#3b4c32', '#24301e', '#eab308')
  };
}
