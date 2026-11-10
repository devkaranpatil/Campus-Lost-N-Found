/**
 * Where each campus place sits, in metres.
 *
 * Traced from Esri World Imagery at zoom 19 (tiles x 369695-369699,
 * y 234783-234787 stitched into one 1280 px image; 1 px = 0.283 m).
 * Numbers below are pixels in that image; they are accurate to about 3 m,
 * and trimmed so no two places overlap.
 *
 * Axes match three.js: x runs east, z runs south, y is up.
 */
const METRES_PER_PX = 0.283;
/** The pixel the model is centred on (the middle of the campus). */
const ORIGIN = { x: 590, y: 560 };

/** Height of one floor in the model, in metres. */
export const LEVEL_HEIGHT = 3.5;

/** One rectangular block. `rotation` is anticlockwise seen from above, in radians. */
export interface Block {
  x: number;
  z: number;
  width: number;
  depth: number;
  rotation: number;
}

export interface PlaceShape {
  /** Matches campus.buildings.code. */
  code: string;
  /** Short name shown on the model. */
  label: string;
  blocks: Block[];
  /** Drawn as a flat slab, not floors (courts, lawn, gate). */
  flat?: boolean;
  /** Colour of a flat place with no reports. */
  base?: string;
}

/** An axis-aligned box from its pixel corners. */
const box = (x1: number, y1: number, x2: number, y2: number): Block => ({
  x: ((x1 + x2) / 2 - ORIGIN.x) * METRES_PER_PX,
  z: ((y1 + y2) / 2 - ORIGIN.y) * METRES_PER_PX,
  width: (x2 - x1) * METRES_PER_PX,
  depth: (y2 - y1) * METRES_PER_PX,
  rotation: 0,
});

/** A box from its pixel centre and size, turned so its east end sits `degrees` towards north. */
const turned = (cx: number, cy: number, width: number, depth: number, degrees: number): Block => ({
  x: (cx - ORIGIN.x) * METRES_PER_PX,
  z: (cy - ORIGIN.y) * METRES_PER_PX,
  width: width * METRES_PER_PX,
  depth: depth * METRES_PER_PX,
  rotation: (degrees * Math.PI) / 180,
});

export const SHAPES: PlaceShape[] = [
  { code: 'GH', label: "Girls' hostel", blocks: [box(462, 335, 582, 390), box(445, 390, 575, 440)] },
  { code: 'CANTEEN', label: 'Canteen', blocks: [box(585, 307, 677, 385)] },
  { code: 'BH', label: "Boys' hostel", blocks: [box(687, 287, 785, 387)] },
  { code: 'BASKETBALL', label: 'Court', blocks: [box(465, 447, 567, 500)], flat: true, base: '#c96a55' },
  { code: 'GROUND', label: 'Ground', blocks: [box(585, 390, 670, 485)], flat: true, base: '#b98f62' },
  { code: 'A3', label: 'A3', blocks: [turned(564, 571, 222, 70, 8)] },
  { code: 'A2', label: 'A2', blocks: [box(435, 624, 525, 695), box(482, 695, 530, 730)] },
  { code: 'FABLAB', label: 'Fab Lab', blocks: [box(382, 697, 475, 738)] },
  { code: 'A1', label: 'A1', blocks: [turned(464, 781, 245, 75, 8)] },
  { code: 'F', label: 'F', blocks: [box(755, 625, 840, 757)] },
  { code: 'EDC', label: 'EDC', blocks: [box(737, 412, 777, 472)] },
  { code: 'LAWN', label: 'Lawn', blocks: [box(540, 630, 670, 715)], flat: true, base: '#7fa66b' },
  { code: 'GATE', label: 'Gate', blocks: [box(783, 792, 807, 804)], flat: true, base: '#8a8f98' },
];

export const shapeFor = (code: string): PlaceShape | undefined => SHAPES.find((shape) => shape.code === code);

/** The four corners of a block as [x, z], going round. */
export const blockCorners = (block: Block): [number, number][] => {
  const cos = Math.cos(block.rotation);
  const sin = Math.sin(block.rotation);
  return ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([signX, signZ]) => {
    const localX = (signX * block.width) / 2;
    const localZ = (signZ * block.depth) / 2;
    // Rotation about the vertical axis, anticlockwise seen from above.
    return [block.x + localX * cos + localZ * sin, block.z - localX * sin + localZ * cos];
  });
};

const span = (corners: [number, number][], axisX: number, axisZ: number): [number, number] => {
  const dots = corners.map(([x, z]) => x * axisX + z * axisZ);
  return [Math.min(...dots), Math.max(...dots)];
};

/** True when two blocks cover some of the same ground (touching edges don't count). */
export const blocksOverlap = (a: Block, b: Block): boolean => {
  const cornersA = blockCorners(a);
  const cornersB = blockCorners(b);
  // Separating-axis test: two rectangles are apart if some edge direction separates them.
  for (const corners of [cornersA, cornersB]) {
    for (let edge = 0; edge < 2; edge += 1) {
      const [x1, z1] = corners[edge];
      const [x2, z2] = corners[edge + 1];
      const length = Math.hypot(x2 - x1, z2 - z1);
      const axisX = -(z2 - z1) / length;
      const axisZ = (x2 - x1) / length;
      const [minA, maxA] = span(cornersA, axisX, axisZ);
      const [minB, maxB] = span(cornersB, axisX, axisZ);
      if (maxA - minB <= 0.05 || maxB - minA <= 0.05) return false;
    }
  }
  return true;
};

/**
 * Height of the middle of a floor slab. `minLevel` is the lowest level being
 * drawn, which sits on the ground; `gap` is the space between floors.
 */
export const levelY = (level: number, minLevel: number, gap: number) =>
  (level - minLevel) * (LEVEL_HEIGHT + gap) + LEVEL_HEIGHT / 2;
