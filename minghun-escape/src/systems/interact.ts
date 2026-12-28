import * as THREE from 'three';
import { config } from '../config';

export interface InteractHit {
  id: string;
  prompt: string;
}

export class Interact {
  private ray = new THREE.Raycaster();
  private center = new THREE.Vector2(0, 0);
  private objects: THREE.Object3D[] = [];
  private current: InteractHit | null = null;

  constructor(private camera: THREE.Camera) {}

  register(obj: THREE.Object3D, id: string, prompt: string): void {
    const tag: InteractHit = { id, prompt };
    obj.userData.interact = tag;
    obj.traverse((o) => {
      o.userData.interact = tag;
    });
    this.objects.push(obj);
  }

  unregister(obj: THREE.Object3D): void {
    const i = this.objects.indexOf(obj);
    if (i >= 0) this.objects.splice(i, 1);
  }

  update(): InteractHit | null {
    this.ray.setFromCamera(this.center, this.camera);
    this.ray.far = config.interact.distance;
    const hits = this.ray.intersectObjects(this.objects, true);
    for (const h of hits) {
      const tag = h.object.userData.interact as InteractHit | undefined;
      if (tag && h.distance <= config.interact.distance) {
        this.current = tag;
        return tag;
      }
    }
    this.current = null;
    return null;
  }

  get target(): InteractHit | null {
    return this.current;
  }
}