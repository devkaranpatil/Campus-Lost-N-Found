import { describe, expect, it } from 'vitest';
import { LEVEL_HEIGHT, SHAPES, blockCorners, blocksOverlap, levelY, shapeFor } from './geometry';

const DRAWN = ['A1', 'A2', 'A3', 'F', 'CANTEEN', 'GH', 'BH', 'FABLAB', 'EDC', 'BASKETBALL', 'GROUND', 'LAWN', 'GATE'];

describe('campus geometry', () => {
  it('has a shape for every place on the model and none for "not sure"', () => {
    expect(SHAPES.map((shape) => shape.code).sort()).toEqual([...DRAWN].sort());
    expect(shapeFor('OTHER')).toBeUndefined();
    expect(shapeFor('A1')!.label).toBe('A1');
  });

  it('keeps every block a sensible size and on the campus', () => {
    for (const shape of SHAPES) {
      for (const block of shape.blocks) {
        expect(block.width).toBeGreaterThan(2);
        expect(block.depth).toBeGreaterThan(2);
        expect(Math.abs(block.x)).toBeLessThan(90);
        expect(Math.abs(block.z)).toBeLessThan(90);
      }
    }
  });

  it('has no two places overlapping', () => {
    const clashes: string[] = [];
    SHAPES.forEach((a, i) =>
      SHAPES.slice(i + 1).forEach((b) => {
        if (a.blocks.some((blockA) => b.blocks.some((blockB) => blocksOverlap(blockA, blockB)))) clashes.push(`${a.code}/${b.code}`);
      })
    );
    expect(clashes).toEqual([]);
  });

  it('detects an overlap when there is one', () => {
    const base = { x: 0, z: 0, width: 10, depth: 10, rotation: 0 };
    expect(blocksOverlap(base, { ...base, x: 5 })).toBe(true);
    expect(blocksOverlap(base, { ...base, x: 10 })).toBe(false);
    expect(blocksOverlap(base, { ...base, x: 11, rotation: Math.PI / 4 })).toBe(true);
    expect(blocksOverlap(base, { ...base, x: 13, rotation: Math.PI / 4 })).toBe(false);
  });

  it('turns A1 and A3 so their east ends sit further north', () => {
    for (const code of ['A1', 'A3']) {
      const corners = blockCorners(shapeFor(code)!.blocks[0]);
      const east = corners.filter(([x]) => x > shapeFor(code)!.blocks[0].x);
      const west = corners.filter(([x]) => x < shapeFor(code)!.blocks[0].x);
      const meanZ = (points: [number, number][]) => points.reduce((sum, [, z]) => sum + z, 0) / points.length;
      expect(meanZ(east)).toBeLessThan(meanZ(west));
    }
  });

  it('stacks levels from the lowest one shown', () => {
    expect(levelY(0, 0, 0)).toBe(LEVEL_HEIGHT / 2);
    expect(levelY(1, 0, 0.5)).toBe(LEVEL_HEIGHT + 0.5 + LEVEL_HEIGHT / 2);
    expect(levelY(-1, -1, 3)).toBe(LEVEL_HEIGHT / 2);
    expect(levelY(0, -1, 3)).toBe(LEVEL_HEIGHT + 3 + LEVEL_HEIGHT / 2);
  });
});
