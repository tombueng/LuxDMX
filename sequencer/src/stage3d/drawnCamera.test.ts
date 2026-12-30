// R54-2: a click picks from the camera as the last frame drew it. A view button between two frames
// moves the live camera: OrbitControls.update's lookAt brings its world matrix to the new position
// with the old turn, a ray from it is neither the picture on screen nor the next one.
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { DrawnCamera } from './drawnCamera';

const drawn = () => {
  const c = new THREE.PerspectiveCamera(42, 1.6, 0.25, 400);
  c.position.set(0, 4, 14); c.lookAt(0, 2, 0); c.updateMatrixWorld();   // (as a render leaves it)
  return c;
};
const rayAt = (c: THREE.PerspectiveCamera, x: number, y: number) => { const r = new THREE.Raycaster(); r.setFromCamera(new THREE.Vector2(x, y), c); return r.ray; };
// where a point is on the screen (-1..1), by a camera
const ndcOf = (c: THREE.PerspectiveCamera, p: THREE.Vector3) => p.clone().project(c);

describe('R54-2 the drawn camera', () => {
  it('a view changed after the frame: the live ray misses what is on screen, the drawn one hits it', () => {
    const c = drawn(), d = new DrawnCamera();
    d.keep(c);
    const light = new THREE.Vector3(2, 6, -1), onScreen = ndcOf(c, light);
    // the view button: position, then lookAt (inside controls.update), no frame drawn
    c.position.set(-9, 3, 6); c.lookAt(0, 1, 0);
    const live = rayAt(c, onScreen.x, onScreen.y), mine = rayAt(d.of(c), onScreen.x, onScreen.y);
    expect(live.distanceToPoint(light)).toBeGreaterThan(0.5);
    expect(mine.distanceToPoint(light)).toBeLessThan(1e-3);
  });

  it('a lens changed after the frame (projection made new): picked through the lens on screen', () => {
    const c = drawn(), d = new DrawnCamera();
    d.keep(c);
    const light = new THREE.Vector3(-4, 7, 2), onScreen = ndcOf(c, light);
    c.fov = 20; c.updateProjectionMatrix();
    expect(rayAt(c, onScreen.x, onScreen.y).distanceToPoint(light)).toBeGreaterThan(0.5);
    expect(rayAt(d.of(c), onScreen.x, onScreen.y).distanceToPoint(light)).toBeLessThan(1e-3);
    // (and where a light shows, for the tests' screenOf, by the same camera)
    expect(ndcOf(d.of(c), light).distanceTo(onScreen)).toBeLessThan(1e-6);
  });

  it('nothing drawn yet: the live camera; drawn again: follows it', () => {
    const c = drawn(), d = new DrawnCamera();
    expect(d.of(c)).toBe(c);
    d.keep(c);
    c.position.set(5, 5, 5); c.lookAt(0, 0, 0); c.updateMatrixWorld(); d.keep(c);
    const p = new THREE.Vector3(1, 1, 1), s = ndcOf(c, p);
    expect(rayAt(d.of(c), s.x, s.y).distanceToPoint(p)).toBeLessThan(1e-3);
    expect(d.cam.matrixWorld.equals(c.matrixWorld)).toBe(true);
  });
});
