import * as THREE from 'three';

const PARTICLE_CAPACITY = 72;
const RING_COUNT = 8;
const GRAVITY = -7.5;
const PARTICLE_COLORS = [0xdfe8b8, 0xcfe0a0, 0xf2e6c8, 0xe8d8b0] as const;

interface RingState {
  readonly mesh: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  life: number;
  duration: number;
  active: boolean;
}

/** 落地粒子与扩散圆环，全部复用固定容量对象。 */
export class ImpactParticles {
  private readonly mesh: THREE.InstancedMesh;
  private readonly geometry: THREE.TetrahedronGeometry;
  private readonly material: THREE.MeshBasicMaterial;
  private readonly dummy = new THREE.Object3D();
  private readonly color = new THREE.Color();
  private readonly rings: RingState[] = [];
  private readonly ringGeometry: THREE.RingGeometry;
  private readonly ringMaterial: THREE.MeshBasicMaterial;

  private readonly positions = new Float32Array(PARTICLE_CAPACITY * 3);
  private readonly velocities = new Float32Array(PARTICLE_CAPACITY * 3);
  private readonly life = new Float32Array(PARTICLE_CAPACITY);
  private readonly maxLife = new Float32Array(PARTICLE_CAPACITY);
  private readonly size = new Float32Array(PARTICLE_CAPACITY);
  private count = 0;
  private ringCursor = 0;

  constructor(scene: THREE.Scene) {
    this.geometry = new THREE.TetrahedronGeometry(0.09, 0);
    this.material = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    this.mesh = new THREE.InstancedMesh(this.geometry, this.material, PARTICLE_CAPACITY);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(this.mesh);

    this.ringGeometry = new THREE.RingGeometry(0.42, 0.5, 22);
    this.ringMaterial = new THREE.MeshBasicMaterial({
      color: 0xf4f0dc,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    for (let index = 0; index < RING_COUNT; index += 1) {
      const material = this.ringMaterial.clone();
      material.opacity = 0;
      const mesh = new THREE.Mesh(this.ringGeometry, material);
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      mesh.renderOrder = 2;
      scene.add(mesh);
      this.rings.push({ mesh, life: 0, duration: 0.4, active: false });
    }
  }

  burst(x: number, y: number, z: number, accent: boolean, strength = 1): void {
    const amount = Math.max(2, Math.round((accent ? 9 : 5) * strength));
    for (let index = 0; index < amount; index += 1) {
      if (this.count >= PARTICLE_CAPACITY) break;
      const slot = this.count;
      const angle = Math.random() * Math.PI * 2;
      const speed = (0.8 + Math.random() * (accent ? 1.7 : 1.1)) * (0.75 + strength * 0.25);
      this.positions[slot * 3] = x + (Math.random() - 0.5) * 0.18;
      this.positions[slot * 3 + 1] = y + 0.06;
      this.positions[slot * 3 + 2] = z + (Math.random() - 0.5) * 0.18;
      this.velocities[slot * 3] = Math.cos(angle) * speed;
      this.velocities[slot * 3 + 1] = (1.2 + Math.random() * (accent ? 2.2 : 1.4)) * (0.7 + strength * 0.3);
      this.velocities[slot * 3 + 2] = Math.sin(angle) * speed * 0.55;
      this.life[slot] = 0.45 + Math.random() * 0.35;
      this.maxLife[slot] = this.life[slot];
      this.size[slot] = (0.55 + Math.random() * 0.75) * (0.7 + strength * 0.3);
      this.color.setHex(PARTICLE_COLORS[Math.floor(Math.random() * PARTICLE_COLORS.length)]);
      this.mesh.setColorAt(slot, this.color);
      this.count += 1;
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;

    const ring = this.rings[this.ringCursor % RING_COUNT];
    this.ringCursor += 1;
    ring.active = true;
    ring.life = 0;
    ring.duration = accent ? 0.52 : 0.38;
    ring.mesh.position.set(x, y + 0.03, z);
    ring.mesh.scale.setScalar((accent ? 0.7 : 0.5) * (0.7 + strength * 0.3));
    ring.mesh.material.opacity = (accent ? 0.6 : 0.45) * strength;
    ring.mesh.visible = true;
  }

  /** 清空所有粒子和扩散圆环，用于结束本次练习后的场景重置。 */
  clear(): void {
    this.count = 0;
    this.mesh.count = 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    for (const ring of this.rings) {
      ring.active = false;
      ring.life = 0;
      ring.mesh.visible = false;
      ring.mesh.material.opacity = 0;
    }
  }

  update(dt: number): void {
    let cursor = 0;
    for (let index = 0; index < this.count; index += 1) {      this.life[index] -= dt;
      if (this.life[index] <= 0) continue;
      this.velocities[index * 3 + 1] += GRAVITY * dt;
      this.positions[index * 3] += this.velocities[index * 3] * dt;
      this.positions[index * 3 + 1] += this.velocities[index * 3 + 1] * dt;
      this.positions[index * 3 + 2] += this.velocities[index * 3 + 2] * dt;

      if (cursor !== index) {
        this.positions[cursor * 3] = this.positions[index * 3];
        this.positions[cursor * 3 + 1] = this.positions[index * 3 + 1];
        this.positions[cursor * 3 + 2] = this.positions[index * 3 + 2];
        this.velocities[cursor * 3] = this.velocities[index * 3];
        this.velocities[cursor * 3 + 1] = this.velocities[index * 3 + 1];
        this.velocities[cursor * 3 + 2] = this.velocities[index * 3 + 2];
        this.life[cursor] = this.life[index];
        this.maxLife[cursor] = this.maxLife[index];
        this.size[cursor] = this.size[index];
        if (this.mesh.instanceColor) {
          this.mesh.getColorAt(index, this.color);
          this.mesh.setColorAt(cursor, this.color);
        }
      }

      const progress = 1 - this.life[cursor] / this.maxLife[cursor];
      const scale = this.size[cursor] * (1 - progress) * 1.3;
      this.dummy.position.set(
        this.positions[cursor * 3],
        this.positions[cursor * 3 + 1],
        this.positions[cursor * 3 + 2],
      );
      this.dummy.rotation.set(progress * 5, progress * 3, progress * 4);
      this.dummy.scale.setScalar(Math.max(0.001, scale));
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(cursor, this.dummy.matrix);
      cursor += 1;
    }

    this.count = cursor;
    this.mesh.count = cursor;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;

    for (const ring of this.rings) {
      if (!ring.active) continue;
      ring.life += dt;
      const progress = Math.min(1, ring.life / ring.duration);
      ring.mesh.scale.setScalar(ring.mesh.scale.x + dt * 4.2);
      ring.mesh.material.opacity = (1 - progress) * 0.55;
      if (progress >= 1) {
        ring.active = false;
        ring.mesh.visible = false;
        ring.mesh.material.opacity = 0;
      }
    }
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
    this.mesh.dispose();
    this.ringGeometry.dispose();
    this.ringMaterial.dispose();
    this.rings.forEach((ring) => ring.mesh.material.dispose());
  }
}
