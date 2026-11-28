import * as THREE from 'three';

export const disposeThreeObject = (obj: THREE.Object3D | undefined) => {
  if (!obj) return;
  obj.traverse((child) => {
    if (child instanceof THREE.Sprite && (child.name === 'label' || child.name === 'hint')) {
      child.material.map?.dispose();
      child.material.dispose();
    }
  });
};
