import * as THREE from 'three';
import { GLTFLoader, GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

export interface LoadedModelReport {
  id: string;
  url: string;
  loadedFromGLB: boolean;
  fallbackReason?: string;
  sha256?: string;
  bytes?: number;
  meshCount: number;
  triangleCount: number;
  skeletonCount: number;
  boneCount: number;
  clipCount: number;
  clipNames: string[];
}

export interface SkinnedCloneInstance {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
  materials: THREE.MeshStandardMaterial[];
  report: LoadedModelReport;
}

/**
 * Local GLTF/GLB asset loader with pending-load deduplication, SHA-256 provenance,
 * SkeletonUtils cloning, and explicit fallback reporting.
 */
export class ModelLoader {
  private loader = new GLTFLoader();
  private cache = new Map<string, GLTF>();
  private pending = new Map<string, Promise<GLTF | null>>();
  public reports: LoadedModelReport[] = [];

  public getReport(id: string): LoadedModelReport | undefined {
    return this.reports.find((r) => r.id === id);
  }

  public isLoaded(id: string): boolean {
    return this.cache.has(id);
  }

  public async tryLoadGLB(id: string, url: string): Promise<GLTF | null> {
    if (this.cache.has(id)) return this.cache.get(id)!;
    if (this.pending.has(id)) return this.pending.get(id)!;

    const promise = this.loadInternal(id, url);
    this.pending.set(id, promise);
    try {
      return await promise;
    } finally {
      this.pending.delete(id);
    }
  }

  private async loadInternal(id: string, url: string): Promise<GLTF | null> {
    try {
      const res = await fetch(url);
      if (!res.ok) {
        this.recordReport({
          id,
          url,
          loadedFromGLB: false,
          fallbackReason: `HTTP ${res.status} (file not present; using procedural Three.js stand-in)`,
          meshCount: 0,
          triangleCount: 0,
          skeletonCount: 0,
          boneCount: 0,
          clipCount: 0,
          clipNames: [],
        });
        return null;
      }

      const buffer = await res.arrayBuffer();
      let sha256 = '';
      try {
        if (globalThis.crypto?.subtle) {
          const hashBuf = await globalThis.crypto.subtle.digest('SHA-256', buffer);
          sha256 = Array.from(new Uint8Array(hashBuf))
            .map((b) => b.toString(16).padStart(2, '0'))
            .join('');
        }
      } catch {
        sha256 = 'unavailable';
      }

      const baseDir = url.slice(0, url.lastIndexOf('/') + 1);
      const gltf = await this.loader.parseAsync(buffer, baseDir);
      this.cache.set(id, gltf);

      let meshCount = 0;
      let triangleCount = 0;
      let skeletonCount = 0;
      const boneIds = new Set<string>();
      gltf.scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          meshCount++;
          const g = (obj as THREE.Mesh).geometry;
          g.userData.sharedGLBGeometry = true;
          if (g.index) triangleCount += g.index.count / 3;
          else if (g.attributes.position) triangleCount += g.attributes.position.count / 3;
        }
        if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
          skeletonCount++;
          const sm = obj as THREE.SkinnedMesh;
          sm.skeleton?.bones.forEach((b) => boneIds.add(b.uuid));
        }
      });

      this.recordReport({
        id,
        url,
        loadedFromGLB: true,
        sha256,
        bytes: buffer.byteLength,
        meshCount,
        triangleCount: Math.round(triangleCount),
        skeletonCount,
        boneCount: boneIds.size,
        clipCount: gltf.animations.length,
        clipNames: gltf.animations.map((c) => c.name),
      });
      return gltf;
    } catch (err) {
      this.recordReport({
        id,
        url,
        loadedFromGLB: false,
        fallbackReason: `Load failed (${String(err)}); using procedural Three.js stand-in`,
        meshCount: 0,
        triangleCount: 0,
        skeletonCount: 0,
        boneCount: 0,
        clipCount: 0,
        clipNames: [],
      });
      return null;
    }
  }

  private recordReport(report: LoadedModelReport): void {
    const idx = this.reports.findIndex((r) => r.id === report.id);
    if (idx >= 0) this.reports[idx] = report;
    else this.reports.push(report);
  }

  /**
   * Clones a cached skinned GLTF scene with independent skeleton & mutable per-instance materials.
   */
  public createSkinnedClone(id: string): SkinnedCloneInstance | null {
    const gltf = this.cache.get(id);
    const report = this.getReport(id);
    if (!gltf || !report) return null;

    const cloned = SkeletonUtils.clone(gltf.scene) as THREE.Group;
    const materials: THREE.MeshStandardMaterial[] = [];

    cloned.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        const cloneMat = (m: THREE.Material) => {
          const cm = m.clone() as THREE.MeshStandardMaterial;
          if (mesh.geometry.attributes.color) {
            cm.vertexColors = true;
          }
          cm.roughness = Math.min(0.65, cm.roughness ?? 0.45);
          cm.needsUpdate = true;
          materials.push(cm);
          return cm;
        };
        if (Array.isArray(mesh.material)) {
          mesh.material = mesh.material.map(cloneMat);
        } else if (mesh.material) {
          mesh.material = cloneMat(mesh.material);
        }
      }
    });

    return {
      scene: cloned,
      animations: gltf.animations,
      materials,
      report,
    };
  }
}
