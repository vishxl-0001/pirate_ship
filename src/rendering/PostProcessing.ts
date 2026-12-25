import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { GraphicsSettings } from '../types/game';

/**
 * Balanced cinematic post-processing pipeline:
 * RenderPass -> Subtle thresholded UnrealBloomPass -> OutputPass (ACES Filmic + sRGB).
 */
export class PostProcessingPipeline {
  public readonly composer: EffectComposer;
  private bloomPass: UnrealBloomPass;
  private enabled = true;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    settings: GraphicsSettings
  ) {
    this.composer = new EffectComposer(renderer);
    this.composer.setPixelRatio(settings.pixelRatio);
    this.composer.setSize(window.innerWidth, window.innerHeight);

    const renderPass = new RenderPass(scene, camera);
    this.composer.addPass(renderPass);

    // Subtle bloom strictly for lanterns, lightning, sun glints, and bioluminescence
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.26, // strength (subtle, never blown out)
      0.55, // radius
      0.88  // high threshold
    );
    this.composer.addPass(this.bloomPass);

    const outputPass = new OutputPass();
    this.composer.addPass(outputPass);

    this.enabled = settings.preset !== 'low';
  }

  public setQuality(settings: GraphicsSettings): void {
    this.enabled = settings.preset !== 'low';
    this.bloomPass.enabled = settings.preset === 'high' || settings.preset === 'ultra';
    this.composer.setPixelRatio(settings.pixelRatio);
  }

  public resize(width: number, height: number, pixelRatio: number): void {
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
    this.bloomPass.setSize(width, height);
  }

  public render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): void {
    if (!this.enabled) {
      renderer.render(scene, camera);
      return;
    }
    this.composer.render();
  }
}
