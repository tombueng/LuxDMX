// R54-2: the camera as the last frame drew it. A click picks from this one, so it lands on what's on
// the screen. The live camera's matrices can move on between two frames: a view button and a view
// put back set its position and call controls.update(), whose lookAt brings its world matrix up to
// the new position with the old turn (neither the frame on screen nor the next one), and a lens or
// size change makes its projection new before anything is drawn with it.
import * as THREE from 'three';

export class DrawnCamera {
  readonly cam = new THREE.PerspectiveCamera();
  drawn = false;
  constructor() { this.cam.matrixAutoUpdate = false; this.cam.matrixWorldAutoUpdate = false; }
  // right after the frame is drawn (the render brought the camera's world matrix up to date)
  keep(c: THREE.PerspectiveCamera) {
    this.cam.matrixWorld.copy(c.matrixWorld); this.cam.matrixWorldInverse.copy(c.matrixWorldInverse);
    this.cam.projectionMatrix.copy(c.projectionMatrix); this.cam.projectionMatrixInverse.copy(c.projectionMatrixInverse);
    this.cam.near = c.near; this.cam.far = c.far;
    this.drawn = true;
  }
  // the camera to pick from (the live one until a first frame is drawn)
  of(c: THREE.PerspectiveCamera): THREE.PerspectiveCamera { return this.drawn ? this.cam : c; }
}
