import * as THREE from 'three';
import * as P from './props';
import type { PropCtx, GateRef } from './props';
import type { Box } from './collision';
import { HIDE_SPOTS } from './layout';

export interface PropRefs {
  gate: GateRef;
  cabinetDoor: { mesh: THREE.Mesh; collider: Box };
  ritualTable: THREE.Object3D;
  basin: THREE.Object3D;
  hideTargets: { spotId: string; meshes: THREE.Object3D[] }[];
}

export function placeProps(ctx: PropCtx): PropRefs {
  const { m } = ctx;

  P.lantern(ctx, 3.8, 2.75, -3.8);
  P.lantern(ctx, -3.8, 2.75, 3.8);
  P.paperMoneyScatter(ctx, [
    [-2.2, 1.8], [1.6, -2.4], [3.1, 1.2], [-3.4, -1.6], [0.4, 3.2], [-0.8, -3.5],
    [2.6, 3.6], [-3.8, 2.6], [4.2, -0.8], [-1.4, 0.6], [2.2, -3.8], [-4.2, -3.1],
    [0.9, 1.4], [-2.6, -0.4],
  ]);
  P.decoBox(ctx, m.paperWhite, 0.28, 0.16, 0.22, -1.8, 0.08, 2.2, 0.4);
  P.decoBox(ctx, m.paperWhite, 0.28, 0.16, 0.22, 2.4, 0.08, -1.4, -0.7);
  P.decoBox(ctx, m.paperWhite, 0.28, 0.16, 0.22, 0.6, 0.08, 3.4, 1.1);

  const ritualTable = P.offeringTable(ctx, 0, -16.9, 4.2, 1.3);
  P.candle(ctx, -1.3, 0.93, -16.9);
  P.candle(ctx, 1.3, 0.93, -16.9);
  P.plaque(ctx, m.xi, 0.9, 0.9, 0, 2.35, -17.83, false);
  P.curtain(ctx, -5.2, 1.95, -11.5, 2.6, 2.4);
  P.curtain(ctx, 5.2, 1.95, -11.5, 2.6, 2.4);

  P.tabletShelf(ctx, -17.6, 0, true);
  P.offeringTable(ctx, -16.4, 0, 0.8, 1.8);
  const basin = P.fireBasin(ctx, -13, 0);
  P.paperFigure(ctx, -9.5, -3.8, 0.4);
  P.paperFigure(ctx, -9.8, 3.6, -0.7);

  const bedSpot = HIDE_SPOTS.find((s) => s.id === 'bed_a')!;
  const bedMesh = P.bed(ctx, bedSpot.x, bedSpot.z);
  const wardASpot = HIDE_SPOTS.find((s) => s.id === 'ward_a')!;
  const wardAMesh = P.wardrobe(ctx, wardASpot.x, wardASpot.z);
  P.offeringTable(ctx, 14.8, -1.5, 0.7, 0.7);
  P.candle(ctx, 14.8, 0.93, -1.5);

  P.offeringTable(ctx, 12, 6, 1.6, 1.0);
  P.solidBox(ctx, m.woodDark, 0.5, 0.5, 0.5, 10.6, 0.25, 6);
  P.decoBox(ctx, m.woodDark, 0.5, 0.7, 0.1, 10.35, 0.85, 6);
  P.solidBox(ctx, m.woodDark, 0.5, 0.5, 0.5, 13.4, 0.25, 6);
  P.decoBox(ctx, m.woodDark, 0.5, 0.7, 0.1, 13.65, 0.85, 6);
  P.crate(ctx, 14.8, 8.6, 0.9);
  P.crate(ctx, 14.9, 3.4, 0.7);
  const wardBSpot = HIDE_SPOTS.find((s) => s.id === 'ward_b')!;
  const wardBMesh = P.wardrobe(ctx, wardBSpot.x, wardBSpot.z);

  P.plaque(ctx, m.genealogy, 2.2, 1.4, 4.5, 2.0, 8.17, false);
  const cabX = 7.55;
  const cabZ = 14;
  P.solidBox(ctx, m.gateWood, 0.08, 1.2, 0.8, cabX + 0.26, 0.6, cabZ);
  P.solidBox(ctx, m.gateWood, 0.6, 1.2, 0.08, cabX, 0.6, cabZ - 0.36);
  P.solidBox(ctx, m.gateWood, 0.6, 1.2, 0.08, cabX, 0.6, cabZ + 0.36);
  P.solidBox(ctx, m.gateWood, 0.6, 0.08, 0.8, cabX, 1.16, cabZ);
  P.solidBox(ctx, m.gateWood, 0.6, 0.08, 0.8, cabX, 0.04, cabZ);
  const doorMesh = P.solidBox(ctx, m.woodDark, 0.05, 1.0, 0.62, cabX - 0.28, 0.6, cabZ);
  const doorCollider = ctx.boxes[ctx.boxes.length - 1];
  P.offeringTable(ctx, 0, 15.2, 2.2, 1.0);
  P.candle(ctx, -0.7, 0.93, 15.2);
  P.candle(ctx, 0.7, 0.93, 15.2);
  P.tabletShelf(ctx, -7.6, 14.5, true);

  P.solidBox(ctx, m.woodDark, 0.4, 2.0, 3.0, -17.6, 1.0, 11);
  P.decoBox(ctx, m.paperWhite, 0.3, 0.4, 0.24, -17.55, 2.2, 10.3, 0.2);
  P.decoBox(ctx, m.paperWhite, 0.3, 0.4, 0.24, -17.55, 2.2, 11.7, -0.3);
  P.paperFigure(ctx, -16.6, 9.3, 0.5);
  P.paperFigure(ctx, -16.7, 12.9, -0.8);
  P.offeringTable(ctx, -12, 13.5, 2.4, 1.0);
  P.crate(ctx, -14, 8.4, 0.8);
  P.crate(ctx, -10, 8.5, 1.0);
  P.crate(ctx, -9.5, 13.8, 0.9);

  const screenFrames = P.screen(ctx, -12.46, -9.2);

  P.latticePanel(ctx, -1.06, 1.1, 6.6, Math.PI / 2 + 0.12);
  P.latticePanel(ctx, 6.5, 1.1, -1.02, 0.1);

  const gate = P.mainGate(ctx, 0, 22);
  return {
    gate,
    cabinetDoor: { mesh: doorMesh, collider: doorCollider },
    ritualTable,
    basin,
    hideTargets: [
      { spotId: 'bed_a', meshes: [bedMesh] },
      { spotId: 'ward_a', meshes: [wardAMesh] },
      { spotId: 'ward_b', meshes: [wardBMesh] },
      { spotId: 'screen', meshes: screenFrames },
    ],
  };
}