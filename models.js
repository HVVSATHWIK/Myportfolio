// Everything on the island, built from simple shapes.
import {
  BoxGeometry, BufferAttribute, Color, ConeGeometry, CylinderGeometry, Group, IcosahedronGeometry, Mesh,
  MeshStandardMaterial, RoundedBoxGeometry, SphereGeometry, TorusGeometry, Vector3, mergeGeometries,
} from 'three';

const solid = new MeshStandardMaterial({ vertexColors: true, roughness: 0.82 });
// Windows and lamps. The scene turns these up at night.
export const glowing = new MeshStandardMaterial({ color: '#fff1c9', emissive: '#ffc861', emissiveIntensity: 0, roughness: 0.5 });

// Collects coloured shapes, then merges them into one mesh to keep drawing cheap.
class Kit {
  constructor() {
    this.parts = [];
    this.lamps = [];
  }

  put(shape, color, [x, y, z], { rx = 0, ry = 0, rz = 0, scale = [1, 1, 1], facet = false } = {}) {
    const g = shape.index ? shape.toNonIndexed() : shape.clone();
    g.deleteAttribute('uv');
    if (facet) g.computeVertexNormals();
    g.scale(...scale);
    if (rx) g.rotateX(rx);
    if (rz) g.rotateZ(rz);
    if (ry) g.rotateY(ry);
    g.translate(x, y, z);
    if (color === 'lamp') {
      this.lamps.push(g);
      return this;
    }
    const c = new Color(color);
    const paint = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < paint.length; i += 3) paint.set([c.r, c.g, c.b], i);
    g.setAttribute('color', new BufferAttribute(paint, 3));
    this.parts.push(g);
    return this;
  }

  box(color, size, at, turn) {
    const r = Math.min(0.07, Math.min(...size) * 0.3);
    return this.put(new RoundedBoxGeometry(...size, 2, r), color, [at[0], at[1] + size[1] / 2, at[2]], turn);
  }

  tube(color, top, bottom, height, at, turn = {}, sides = 20) {
    return this.put(new CylinderGeometry(top, bottom, height, sides), color, [at[0], at[1] + height / 2, at[2]], turn);
  }

  build() {
    const group = new Group();
    if (this.parts.length) {
      const mesh = new Mesh(mergeGeometries(this.parts), solid);
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
    }
    if (this.lamps.length) group.add(new Mesh(mergeGeometries(this.lamps), glowing));
    return group;
  }
}

// Repeatable random numbers, so the island is the same on every visit.
function dice(seed) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

function tree(kit, x, z, size, tone) {
  kit.tube('#7a5236', 0.07 * size, 0.1 * size, 0.6 * size, [x, 0, z], {}, 7);
  kit.put(new IcosahedronGeometry(0.52 * size, 1), tone, [x, 0.95 * size, z], { ry: x, scale: [1, 1.1, 1], facet: true });
  kit.put(new IcosahedronGeometry(0.36 * size, 1), tone, [x + 0.24 * size, 1.4 * size, z - 0.08], { ry: z, facet: true });
}

function pine(kit, x, z, size) {
  kit.tube('#7a5236', 0.06 * size, 0.09 * size, 0.4 * size, [x, 0, z], {}, 7);
  [[0.55, 0.8, 0.3], [0.43, 0.7, 0.72], [0.3, 0.6, 1.12]].forEach(([r, h, y], i) => {
    kit.put(new ConeGeometry(r * size, h * size, 8), ['#2f6b4a', '#377a54', '#41895f'][i], [x, (y + h / 2) * size, z], { ry: i, facet: true });
  });
}

export function makeIsland(stops, radius) {
  const kit = new Kit();
  const rand = dice(11);
  const top = new CylinderGeometry(radius, radius - 0.25, 0.7, 56, 1);
  kit.put(top, '#86b85c', [0, -0.35, 0]);
  kit.put(new CylinderGeometry(radius - 0.25, radius - 1.1, 0.8, 26, 1), '#bd875a', [0, -1.08, 0], { facet: true });

  // The rocky underside.
  const rock = new ConeGeometry(radius - 1.1, 6, 22, 5).toNonIndexed();
  const p = rock.attributes.position;
  const v = new Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    if (v.y > 2.9) continue;
    const n = Math.sin(v.x * 2.1 + v.y) * Math.cos(v.z * 1.9 - v.y * 1.3);
    p.setXYZ(i, v.x * (1 + n * 0.09), v.y + n * 0.25, v.z * (1 + n * 0.09));
  }
  rock.rotateX(Math.PI);
  kit.put(rock, '#a87b58', [0, -4.45, 0], { facet: true });

  // The plaza, and a path to every stop.
  kit.tube('#ecd6ae', 1.75, 1.75, 0.06, [0, 0, 0], {}, 44);
  kit.tube('#d9bd8c', 1.3, 1.3, 0.075, [0, 0, 0], {}, 44);
  for (const { x, z, angle } of stops) {
    const length = Math.hypot(x, z);
    for (let d = 1.95; d < length - 1.0; d += 0.52) {
      const wobble = (rand() - 0.5) * 0.12;
      kit.put(new CylinderGeometry(0.27, 0.27, 0.07, 9), rand() > 0.5 ? '#ecd6ae' : '#dfc597', [
        (x / length) * d - (z / length) * wobble, 0.02, (z / length) * d + (x / length) * wobble,
      ], { ry: angle, scale: [1, 1, 0.8] });
    }
  }

  // Trees, stones and flowers wherever there is room.
  const clear = (x, z, gap) => stops.every((s) => Math.hypot(s.x - x, s.z - z) > gap)
    && stops.every((s) => {
      const along = Math.max(0, Math.min(1, (x * s.x + z * s.z) / (s.x ** 2 + s.z ** 2)));
      return Math.hypot(x - s.x * along, z - s.z * along) > gap * 0.27;
    }) && Math.hypot(x, z) > 2.2;
  // Keep the camera's line of sight to each stop free of trees.
  const blocksView = (x, z) => stops.some((s) => {
    const front = (x - s.x) * 0.565 + (z - s.z) * 0.825;
    const side = (x - s.x) * 0.825 - (z - s.z) * 0.565;
    return front > 0 && front < 4.2 && Math.abs(side) < 1.9;
  });
  let trees = 0;
  for (let i = 0; i < 900 && trees < 24; i++) {
    const a = rand() * Math.PI * 2;
    const d = 3 + rand() * (radius - 3.7);
    const [x, z] = [Math.cos(a) * d, Math.sin(a) * d];
    if (!clear(x, z, 2.45) || blocksView(x, z)) continue;
    const size = 0.65 + rand() * 0.55;
    if (rand() > 0.5) pine(kit, x, z, size);
    else tree(kit, x, z, size, ['#5f9c4b', '#75ad4d', '#e0a13e'][Math.floor(rand() * 2.35)]);
    trees++;
  }
  for (let i = 0; i < 150; i++) {
    const a = rand() * Math.PI * 2;
    const d = 2.2 + rand() * (radius - 2.7);
    const [x, z] = [Math.cos(a) * d, Math.sin(a) * d];
    if (!clear(x, z, 2)) continue;
    if (i % 6 === 0) kit.put(new IcosahedronGeometry(0.1 + rand() * 0.13, 0), '#b9b6a8', [x, 0.05, z], { ry: a, facet: true });
    else if (i % 2) kit.put(new SphereGeometry(0.055, 7, 5), ['#fff7e2', '#f4c542', '#e8746a'][i % 3], [x, 0.09, z]);
    else kit.put(new ConeGeometry(0.06, 0.2, 4), '#6da04a', [x, 0.09, z], { ry: a, facet: true });
  }
  return kit.build();
}

const makers = {
  dojo() {
    const kit = new Kit();
    kit.box('#7d3b33', [3.5, 0.3, 3.5], [0, 0, 0]);
    kit.box('#f0e6d2', [3.2, 0.1, 3.2], [0, 0.28, 0]);
    kit.put(new TorusGeometry(0.85, 0.045, 8, 40), '#c94f43', [0, 0.385, 0], { rx: Math.PI / 2, scale: [1, 1, 0.3] });
    const post = [[-1.5, -1.5], [1.5, -1.5], [1.5, 1.5], [-1.5, 1.5]];
    post.forEach(([x, z], i) => {
      kit.box(i % 2 ? '#2f5fc4' : '#c94f43', [0.2, 1.15, 0.2], [x, 0.3, z]);
      const [nx, nz] = post[(i + 1) % 4];
      for (const y of [0.72, 1.0, 1.28]) {
        kit.put(new CylinderGeometry(0.026, 0.026, 3, 6), y === 1 ? '#c94f43' : '#fbf6ea', [(x + nx) / 2, y, (z + nz) / 2], x === nx ? { rx: Math.PI / 2 } : { rz: Math.PI / 2 });
      }
    });
    // Gate behind the ring.
    kit.tube('#c94f43', 0.1, 0.12, 2.1, [-1.05, 0, -2.05]);
    kit.tube('#c94f43', 0.1, 0.12, 2.1, [1.05, 0, -2.05]);
    kit.box('#3c3a3a', [3, 0.17, 0.32], [0, 2.1, -2.05]);
    kit.box('#c94f43', [2.5, 0.13, 0.16], [0, 1.72, -2.05]);
    for (const x of [-1.05, 1.05]) kit.put(new SphereGeometry(0.17, 12, 10), 'lamp', [x, 1.45, -1.86]);
    return { group: kit.build(), height: 2.5 };
  },

  farm() {
    const kit = new Kit();
    kit.box('#7b5238', [3.1, 0.16, 2.3], [0.15, 0, 0.45]);
    const plants = [];
    for (let r = 0; r < 4; r++) {
      kit.box('#65412b', [2.8, 0.12, 0.3], [0.15, 0.12, -0.38 + r * 0.55]);
      for (let c = 0; c < 6; c++) {
        const sick = r === 2 && c === 3;
        const k = new Kit();
        k.tube('#5d9440', 0.02, 0.03, 0.4, [0, 0, 0], {}, 6);
        for (let l = 0; l < 5; l++) {
          k.put(new SphereGeometry(0.15, 8, 6), sick ? '#d39a37' : l % 2 ? '#6fb047' : '#5a9c3e', [
            Math.cos(l * 2.4) * 0.12, 0.17 + l * 0.075, Math.sin(l * 2.4) * 0.12,
          ], { ry: -l * 2.4, scale: [1, 0.28, 0.55] });
        }
        const plant = k.build();
        plant.position.set(-1.02 + c * 0.47, 0.22, -0.38 + r * 0.55);
        plants.push(plant);
      }
    }
    // Barn.
    kit.box('#b8483d', [1.35, 1.0, 1.05], [-0.75, 0, -1.45]);
    kit.put(new CylinderGeometry(0.78, 0.78, 1.38, 3), '#b8483d', [-0.75, 1.18, -1.45], { rx: -Math.PI / 2, ry: 0, scale: [0.98, 1, 0.98], facet: true });
    for (const s of [-1, 1]) kit.box('#5a3a35', [1.0, 0.09, 1.6], [-0.75 + s * 0.42, 1.16, -1.45], { rz: -s * 0.86 });
    kit.box('#f7ecd8', [0.5, 0.66, 0.05], [-0.75, 0, -0.91]);
    kit.box('#8a332b', [0.4, 0.58, 0.06], [-0.75, 0, -0.9]);
    kit.box('lamp', [0.2, 0.2, 0.05], [-0.75, 1.18, -0.75]);
    // Silo.
    kit.tube('#d8d4c7', 0.36, 0.36, 1.55, [0.6, 0, -1.5]);
    kit.put(new SphereGeometry(0.37, 18, 10), '#8d9aa0', [0.6, 1.55, -1.5], { scale: [1, 0.75, 1] });
    const group = kit.build();
    plants.forEach((plant) => group.add(plant));
    const beam = new Mesh(new BoxGeometry(0.05, 0.75, 2.2), new MeshStandardMaterial({
      color: '#ffffff', emissive: '#ffe27a', emissiveIntensity: 1.4, transparent: true, opacity: 0,
    }));
    beam.position.set(0, 0.6, 0.45);
    group.add(beam);
    return {
      group, height: 2.3,
      update(t, active, still) {
        plants.forEach((plant, i) => { plant.rotation.z = still ? 0 : Math.sin(t * 1.6 + i * 0.7) * 0.06; });
        beam.material.opacity += ((active ? 0.5 : 0) - beam.material.opacity) * 0.1;
        beam.position.x = 0.15 + Math.sin(t * 1.3) * 1.4;
      },
    };
  },

  library() {
    const kit = new Kit();
    // An open book on a stack of closed ones.
    kit.box('#d9833f', [2.7, 0.3, 1.9], [0, 0, 0.1], { ry: 0.05 });
    kit.box('#fbf3e0', [2.62, 0.2, 1.84], [0.05, 0.05, 0.13], { ry: 0.05 });
    kit.box('#35628f', [2.5, 0.28, 1.75], [0, 0.3, 0.1], { ry: -0.07 });
    kit.box('#fbf3e0', [2.42, 0.18, 1.7], [0.05, 0.35, 0.13], { ry: -0.07 });
    kit.box('#7a3f5d', [2.5, 0.07, 1.65], [0, 0.6, 0.1]);
    // Desk lamp.
    kit.tube('#2f3b45', 0.32, 0.36, 0.1, [-1.05, 0, -1.35]);
    kit.put(new CylinderGeometry(0.045, 0.045, 1.9, 8), '#2f3b45', [-0.95, 0.98, -1.33], { rz: -0.12 });
    kit.put(new CylinderGeometry(0.045, 0.045, 1.25, 8), '#2f3b45', [-0.42, 2.1, -1.0], { rz: -1.15, ry: -0.55 });
    kit.put(new ConeGeometry(0.42, 0.5, 20, 1, true), '#e3b23c', [0.1, 2.16, -0.65]);
    kit.put(new SphereGeometry(0.17, 14, 10), 'lamp', [0.1, 1.98, -0.65]);
    // Mug.
    kit.tube('#e8746a', 0.17, 0.15, 0.34, [1.55, 0, 1.0]);
    kit.put(new TorusGeometry(0.11, 0.032, 8, 16), '#e8746a', [1.74, 0.18, 1.0]);
    const group = kit.build();
    const paper = new MeshStandardMaterial({ color: '#fffaf0', roughness: 0.9 });
    const ink = new MeshStandardMaterial({ color: '#6c6a66', roughness: 0.9 });
    for (const s of [-1, 1]) {
      const page = new Mesh(new RoundedBoxGeometry(1.18, 0.09, 1.55, 2, 0.03), paper);
      page.position.set(s * 0.59, 0.75, 0.1);
      page.rotation.z = s * 0.09;
      page.castShadow = page.receiveShadow = true;
      for (let i = 0; i < 7; i++) {
        const width = i === 6 ? 0.5 : 0.88 - ((i * 37) % 5) * 0.04;
        const line = new Mesh(new BoxGeometry(width, 0.012, i === 0 && s < 0 ? 0.11 : 0.05), ink);
        line.position.set((width - 0.9) / 2, 0.048, -0.58 + i * 0.185);
        page.add(line);
      }
      group.add(page);
    }
    const colors = { paper: [new Color('#fffaf0'), new Color('#1b2133')], ink: [new Color('#6c6a66'), new Color('#cfe0ff')] };
    return {
      group, height: 2.6,
      update(t, active, still, night) {
        paper.color.lerpColors(...colors.paper, night);
        ink.color.lerpColors(...colors.ink, night);
      },
    };
  },

  city() {
    const kit = new Kit();
    const rand = dice(5);
    kit.box('#5b6470', [3.7, 0.08, 3.3], [0, 0, 0]);
    const tones = ['#f1e4cd', '#e39a6b', '#7fa9c4', '#d96f5f', '#cdd5d6', '#e8c063', '#8fb3a0', '#f1e4cd', '#7fa9c4'];
    const tall = [2.5, 1.7, 2.1, 1.1, 0.75, 1.45, 0.6, 0.85, 0.55];
    for (let i = 0; i < 9; i++) {
      const x = -1.18 + (i % 3) * 1.18;
      const z = -1.05 + Math.floor(i / 3) * 1.05;
      const h = tall[i];
      kit.box('#a9b0b3', [0.86, 0.06, 0.76], [x, 0.07, z]);
      kit.box(tones[i], [0.7, h, 0.6], [x, 0.12, z]);
      kit.box('#f8f3e6', [0.76, 0.07, 0.66], [x, 0.12 + h, z]);
      if (i % 2 === 0) kit.box('#8b9397', [0.22, 0.16, 0.2], [x + 0.12, 0.18 + h, z - 0.08]);
      for (let y = 0.34; y < h - 0.1; y += 0.3) {
        for (const w of [-0.2, 0, 0.2]) {
          const color = rand() > 0.3 ? 'lamp' : '#4d6172';
          kit.put(new BoxGeometry(0.11, 0.15, 0.02), color, [x + w, 0.12 + y, z + 0.305]);
          if (w) kit.put(new BoxGeometry(0.02, 0.15, 0.11), rand() > 0.3 ? 'lamp' : '#4d6172', [x + 0.355, 0.12 + y, z + w * 0.8]);
        }
      }
    }
    kit.tube('#8b9397', 0.015, 0.025, 0.6, [-1.18, 2.68, -1.05], {}, 6);
    const group = kit.build();
    const cars = ['#e8746a', '#f4c542', '#fbf6ea', '#4b8fd0', '#5a9c6e'].map((color, i) => {
      const k = new Kit();
      k.box(color, [0.36, 0.11, 0.18], [0, 0.03, 0]);
      k.box('#33404c', [0.19, 0.09, 0.16], [-0.02, 0.13, 0]);
      k.put(new BoxGeometry(0.02, 0.04, 0.13), 'lamp', [0.18, 0.09, 0]);
      const car = k.build();
      group.add(car);
      return { car, lane: i % 2, offset: i * 1.7 };
    });
    // Two loops: the outer road and the one around the middle block.
    const loops = [[1.77, 1.57], [0.59, 0.53]];
    const place = ({ car, lane, offset }, t) => {
      const [hx, hz] = loops[lane];
      let d = (t * (lane ? 0.45 : 0.75) + offset) % (4 * (hx + hz));
      const sides = [[-hx, -hz, 1, 0, 2 * hx], [hx, -hz, 0, 1, 2 * hz], [hx, hz, -1, 0, 2 * hx], [-hx, hz, 0, -1, 2 * hz]];
      for (const [x, z, dx, dz, length] of sides) {
        if (d <= length) {
          car.position.set(x + dx * d, 0.08, z + dz * d);
          car.rotation.y = Math.atan2(-dz, dx);
          return;
        }
        d -= length;
      }
    };
    return { group, height: 3.2, update: (t, active, still) => cars.forEach((c) => place(c, still ? 0 : t)) };
  },

  factory() {
    const kit = new Kit();
    kit.box('#b9b6a8', [3.5, 0.08, 2.9], [0, 0, 0]);
    kit.box('#dcd3c0', [2.1, 1.05, 1.5], [-0.5, 0.06, -0.35]);
    for (let i = 0; i < 3; i++) {
      kit.put(new CylinderGeometry(0.4, 0.4, 1.52, 3), '#4c7f96', [-1.2 + i * 0.7, 1.2, -0.35], { rx: -Math.PI / 2, scale: [1, 0.85, 1], facet: true });
    }
    for (let i = 0; i < 4; i++) kit.put(new BoxGeometry(0.3, 0.32, 0.03), 'lamp', [-1.25 + i * 0.5, 0.72, 0.41]);
    kit.box('#4c7f96', [0.5, 0.42, 0.05], [0.18, 0.08, 0.4]);
    for (const [x, h] of [[0.95, 2.2], [1.42, 1.75]]) {
      kit.tube('#c9664d', 0.15, 0.21, h, [x, 0.06, -0.75]);
      kit.tube('#f4ecdc', 0.165, 0.175, 0.2, [x, h - 0.35, -0.75]);
    }
    kit.tube('#8d9aa0', 0.32, 0.32, 0.7, [1.2, 0.06, 0.2]);
    const group = kit.build();

    // Sensors, with a light that runs from one to the next.
    const spots = [[-1.35, 0.2, 1.05], [-0.45, 0.2, 1.15], [0.5, 0.2, 1.05], [1.35, 0.2, 0.95]];
    const wire = new Kit();
    spots.forEach(([x, , z], i) => {
      wire.tube('#4a5560', 0.05, 0.08, 0.42, [x, 0.06, z], {}, 8);
      const next = spots[i + 1];
      if (next) {
        const dx = next[0] - x;
        const dz = next[2] - z;
        wire.put(new CylinderGeometry(0.018, 0.018, Math.hypot(dx, dz), 5), '#4a5560', [x + dx / 2, 0.56, z + dz / 2], { rz: Math.PI / 2, ry: Math.atan2(-dz, dx) });
      }
    });
    group.add(wire.build());
    const bulbs = spots.map(([x, , z]) => {
      const bulb = new Mesh(new SphereGeometry(0.12, 14, 10), new MeshStandardMaterial({ color: '#58c08a', emissive: '#58c08a', emissiveIntensity: 0.4 }));
      bulb.position.set(x, 0.56, z);
      group.add(bulb);
      return bulb;
    });
    const smoke = Array.from({ length: 8 }, (_, i) => {
      const puff = new Mesh(new IcosahedronGeometry(0.2, 1), new MeshStandardMaterial({ color: '#ffffff', transparent: true, roughness: 1 }));
      puff.userData = { x: i % 2 ? 1.42 : 0.95, y: i % 2 ? 1.85 : 2.3, offset: i / 8 };
      group.add(puff);
      return puff;
    });
    const red = new Color('#ef5a4c');
    const green = new Color('#58c08a');
    return {
      group, height: 2.8,
      update(t, active, still) {
        bulbs.forEach((bulb, i) => {
          const fault = active && i === 2 && Math.sin(t * 5) > -0.2;
          bulb.material.color.copy(fault ? red : green);
          bulb.material.emissive.copy(fault ? red : green);
          bulb.material.emissiveIntensity = fault ? 1.6 : 0.3 + Math.max(0, Math.sin(t * 2.4 - i * 1.1)) * 0.9;
        });
        smoke.forEach((puff) => {
          const life = still ? puff.userData.offset : (t * 0.16 + puff.userData.offset) % 1;
          puff.position.set(puff.userData.x + life * 0.7, puff.userData.y + life * 1.7, -0.75);
          puff.scale.setScalar(0.4 + life * 1.5);
          puff.material.opacity = (1 - life) * 0.75;
        });
      },
    };
  },
};

export const makeStop = (id) => makers[id]();

export function makeCloud(seed) {
  const kit = new Kit();
  const rand = dice(seed);
  for (let i = 0; i < 5; i++) {
    kit.put(new IcosahedronGeometry(0.45 + rand() * 0.35, 2), '#ffffff', [(i - 2) * 0.55, rand() * 0.25, (rand() - 0.5) * 0.4], { scale: [1.1, 0.75, 1] });
  }
  const cloud = kit.build();
  cloud.children[0].castShadow = false;
  return cloud;
}
