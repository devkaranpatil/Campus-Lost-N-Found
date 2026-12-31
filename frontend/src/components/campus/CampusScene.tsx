import { Edges, Html, OrbitControls } from '@react-three/drei';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { placeForClick } from '../../campus/clicks';
import { LEVEL_HEIGHT, levelY, shapeFor, type PlaceShape } from '../../campus/geometry';
import { NO_REPORTS, floorKey, heatColor, type HeatIndex } from '../../campus/heat';
import { selectedBuildingCode } from '../../campus/selection';
import type { Theme } from '../../context/theme.context';
import type { Building, PlaceSelection } from '../../types/campus';

export interface CampusSceneProps {
  buildings: Building[];
  index: HeatIndex;
  selection: PlaceSelection;
  onSelect: (selection: PlaceSelection) => void;
  theme: Theme;
  /** Floors jump apart instead of sliding. */
  reducedMotion: boolean;
}

/** Space between floors: tight normally, wide for the selected building so each floor can be clicked. */
const CLOSED_GAP = 0.2;
const OPEN_GAP = 3;
const GROUND = { light: '#e9ece4', dark: '#1c2620' } as const;
const LABEL_CLASS =
  'pointer-events-none whitespace-nowrap rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-800 shadow ring-1 ring-slate-200';

type PlaceProps = Omit<CampusSceneProps, 'buildings'> & {
  shape: PlaceShape;
  building: Building;
  /** Where the labels are attached. Must stay the same element, or drei's Html drops labels when it moves them. */
  labelRoot: RefObject<HTMLElement>;
};

/** A pointer that moved this far between press and release was a drag, not a click. */
const wasDrag = (event: ThreeEvent<MouseEvent>) => event.delta > 6;

/** The place a mesh belongs to. The ground has none. */
const placeOf = (object: { userData: Record<string, unknown> }) => (object.userData.place as string | undefined) ?? null;

const hitsOf = (event: ThreeEvent<MouseEvent | PointerEvent>) => event.intersections.map((hit) => ({ place: placeOf(hit.object) }));

/** Whether this click or hover is for `code`: a faded place lets it through to the open building behind it. */
const isFor = (event: ThreeEvent<MouseEvent | PointerEvent>, code: string, openCode: string | null) =>
  placeForClick(hitsOf(event), openCode) === code;

const hoverFor = (code: string, openCode: string | null) => ({
  onPointerOver: (event: ThreeEvent<PointerEvent>) => {
    if (!isFor(event, code, openCode)) return;
    event.stopPropagation();
    document.body.style.cursor = 'pointer';
  },
  onPointerOut: (event: ThreeEvent<PointerEvent>) => {
    // Moving onto another place keeps the pointer; only leaving every place clears it.
    if (placeForClick(hitsOf(event), openCode) === null) document.body.style.cursor = '';
  },
});

/** Outline of the selected place. It leaves the fill, and so the heat colour, alone. */
const OUTLINE = { light: '#1d4ed8', dark: '#7dd3fc' } as const;

/** Only places with reports, or the open one, carry a label; the list beside the model names them all.
 * Labels of busier places sit above quieter ones; each count has its own band so they never tie. */
const labelRange = (count: number): [number, number] => {
  const base = 100 * Math.min(count, 500);
  return [base + 99, base];
};

/** Moves smoothly towards `target`. Frames are only drawn while it is moving. */
const useEased = (target: number, instant: boolean) => {
  const [value, setValue] = useState(target);
  const current = useRef(target);
  useFrame((state, delta) => {
    if (current.current === target) return;
    // After an idle spell the first delta is huge; cap it so the motion still shows.
    const step = Math.min(delta, 1 / 30);
    const next = instant ? target : current.current + (target - current.current) * Math.min(1, step * 9);
    current.current = Math.abs(next - target) < 0.02 ? target : next;
    setValue(current.current);
    state.invalidate();
  });
  return value;
};

/** A building: one slab per floor, coloured by its building total, or per floor when selected. */
const BuildingBlocks = ({ shape, building, index, selection, onSelect, theme, reducedMotion, labelRoot }: PlaceProps) => {
  const openCode = selectedBuildingCode(selection);
  const selected = openCode === building.code;
  const faded = openCode !== null && !selected;
  const hover = hoverFor(building.code, openCode);
  const gap = useEased(selected ? OPEN_GAP : CLOSED_GAP, reducedMotion);
  const totals = index.buildings.get(building.code) ?? NO_REPORTS;
  // The basement is below ground, so it only shows once the building is opened up.
  const floors = building.floors.filter((floor) => selected || floor.level >= 0);
  const minLevel = Math.min(...floors.map((floor) => floor.level));
  const top = levelY(Math.max(...floors.map((floor) => floor.level)), minLevel, gap) + LEVEL_HEIGHT / 2;
  const anchor = shape.blocks[0];
  const selectedLevel = selected && (selection.kind === 'floor' || selection.kind === 'area') ? selection.floorLevel : undefined;

  return (
    <group>
      {floors.map((floor) => {
        const floorTotals = index.floors.get(floorKey(building.code, floor.level)) ?? NO_REPORTS;
        const colour = selected
          ? heatColor(floorTotals.total, index.maxFloor, theme)
          : heatColor(totals.total, index.maxBuilding, theme);
        const y = levelY(floor.level, minLevel, gap);
        const active = selectedLevel === floor.level;
        const pick = (event: ThreeEvent<MouseEvent>) => {
          if (!isFor(event, building.code, openCode)) return;
          event.stopPropagation();
          if (wasDrag(event)) return;
          onSelect(
            selected
              ? { kind: 'floor', buildingCode: building.code, floorLevel: floor.level }
              : { kind: 'building', buildingCode: building.code }
          );
        };
        return (
          <group key={floor.level}>
            {shape.blocks.map((block, blockIndex) => (
              <mesh key={blockIndex} position={[block.x, y, block.z]} rotation={[0, block.rotation, 0]} userData={{ place: building.code }} onClick={pick} {...hover}>
                <boxGeometry args={[block.width, LEVEL_HEIGHT - 0.3, block.depth]} />
                <meshStandardMaterial color={colour} transparent opacity={faded ? 0.25 : 1} roughness={0.85} />
                {active && <Edges color={OUTLINE[theme]} lineWidth={3} />}
              </mesh>
            ))}
            {selected && (
              <Html portal={labelRoot} pointerEvents="none" position={[anchor.x + anchor.width / 2 + 4, y, anchor.z]} zIndexRange={labelRange(floorTotals.total)}>
                <span className={LABEL_CLASS}>{floor.label} · {floorTotals.total}</span>
              </Html>
            )}
          </group>
        );
      })}
      {!faded && (selected || totals.total > 0) && (
        <Html portal={labelRoot} pointerEvents="none" position={[anchor.x, top + 4, anchor.z]} center zIndexRange={labelRange(totals.total)}>
          <span className={LABEL_CLASS}>{shape.label} · {totals.total}</span>
        </Html>
      )}
    </group>
  );
};

/** An outdoor place: a low slab in its own colour, or its heat colour once it has reports. */
const FlatPlace = ({ shape, building, index, selection, onSelect, theme, labelRoot }: PlaceProps) => {
  const openCode = selectedBuildingCode(selection);
  const selected = openCode === building.code;
  const faded = openCode !== null && !selected;
  const totals = index.buildings.get(building.code) ?? NO_REPORTS;
  const colour = totals.total > 0 ? heatColor(totals.total, index.maxBuilding, theme) : shape.base ?? heatColor(0, 0, theme);
  const anchor = shape.blocks[0];
  const hover = hoverFor(building.code, openCode);
  const pick = (event: ThreeEvent<MouseEvent>) => {
    if (!isFor(event, building.code, openCode)) return;
    event.stopPropagation();
    if (wasDrag(event)) return;
    onSelect(selected ? { kind: 'campus' } : { kind: 'building', buildingCode: building.code });
  };

  return (
    <group>
      {shape.blocks.map((block, blockIndex) => (
        <mesh key={blockIndex} position={[block.x, 0.25, block.z]} rotation={[0, block.rotation, 0]} userData={{ place: building.code }} onClick={pick} {...hover}>
          <boxGeometry args={[block.width, 0.5, block.depth]} />
          <meshStandardMaterial color={colour} transparent opacity={faded ? 0.3 : 1} roughness={0.9} />
          {selected && <Edges color={OUTLINE[theme]} lineWidth={3} />}
        </mesh>
      ))}
      {!faded && (selected || totals.total > 0) && (
        <Html portal={labelRoot} pointerEvents="none" position={[anchor.x, 3, anchor.z]} center zIndexRange={labelRange(totals.total)}>
          <span className={LABEL_CLASS}>{shape.label} · {totals.total}</span>
        </Html>
      )}
    </group>
  );
};

/** Where the camera starts on a wide window. */
const HOME: [number, number, number] = [110, 165, 225];

/** Backs the camera off on narrow windows so the whole campus fits across, and makes that the view Reset returns to. */
const FitView = () => {
  const camera = useThree((state) => state.camera);
  const width = useThree((state) => state.size.width);
  const height = useThree((state) => state.size.height);
  const invalidate = useThree((state) => state.invalidate);
  const controls = useThree((state) => state.controls) as { update?: () => void; saveState?: () => void } | null;
  const applied = useRef<number | null>(null);
  useEffect(() => {
    if (!controls || !width || !height) return;
    const back = Math.min(1.5, Math.max(1, 0.95 / (width / height)));
    // A resize that does not change the fit must not undo the user's rotation or zoom.
    if (applied.current === back) return;
    applied.current = back;
    camera.position.set(HOME[0] * back, HOME[1] * back, HOME[2] * back);
    controls.update?.();
    controls.saveState?.();
    invalidate();
  }, [camera, controls, width, height, invalidate]);
  return null;
};

/** Puts the camera back where it started whenever `signal` changes. */
const ResetView = ({ signal }: { signal: number }) => {
  const controls = useThree((state) => state.controls) as { reset?: () => void } | null;
  const invalidate = useThree((state) => state.invalidate);
  useEffect(() => {
    if (signal === 0) return;
    controls?.reset?.();
    invalidate();
  }, [signal, controls, invalidate]);
  return null;
};

/** The 3D campus. Drag to rotate, scroll or pinch to zoom, click a building, then a floor. */
const CampusScene = ({ buildings, index, selection, onSelect, theme, reducedMotion }: CampusSceneProps) => {
  const [resetSignal, setResetSignal] = useState(0);
  const labelRoot = useRef<HTMLDivElement>(null) as RefObject<HTMLDivElement>;

  // Never leave the pointer cursor behind when the scene goes away mid-hover.
  useEffect(
    () => () => {
      document.body.style.cursor = '';
    },
    []
  );

  return (
    <div className="campus-scene relative isolate overflow-hidden rounded-lg border border-slate-200 bg-white" style={{ height: 'min(62vh, 520px)' }}>
      <div
        ref={labelRoot}
        role="img"
        aria-label="3D model of the PICT campus, coloured by number of reports. The list of places next to it gives the same information."
        className="h-full w-full"
      >
        <Canvas frameloop="demand" dpr={[1, 2]} camera={{ position: HOME, fov: 38, near: 1, far: 1500 }}>
          <ambientLight intensity={1.5} />
          <directionalLight position={[80, 140, 60]} intensity={2} />
          <mesh
            rotation={[-Math.PI / 2, 0, 0]}
            position={[0, -0.05, 0]}
            onClick={(event) => {
              if (!wasDrag(event)) onSelect({ kind: 'campus' });
            }}
          >
            <planeGeometry args={[230, 230]} />
            <meshStandardMaterial color={GROUND[theme]} roughness={1} />
          </mesh>
          {buildings.map((building) => {
            // A place the database knows but the model has no shape for is list-only.
            const shape = shapeFor(building.code);
            if (!shape) return null;
            const Place = shape.flat || building.floors.length === 0 ? FlatPlace : BuildingBlocks;
            return (
              <Place
                key={building.code}
                shape={shape}
                building={building}
                index={index}
                selection={selection}
                onSelect={onSelect}
                theme={theme}
                reducedMotion={reducedMotion}
                labelRoot={labelRoot}
              />
            );
          })}
          <OrbitControls makeDefault enablePan={false} minDistance={60} maxDistance={520} minPolarAngle={0.2} maxPolarAngle={1.45} target={[0, 5, 0]} />
          <FitView />
          <ResetView signal={resetSignal} />
        </Canvas>
      </div>
      <button
        type="button"
        onClick={() => setResetSignal((count) => count + 1)}
        className="absolute right-3 top-3 rounded-full bg-white px-3 py-1 text-xs font-medium text-slate-700 shadow ring-1 ring-slate-200 hover:bg-slate-50"
      >
        Reset view
      </button>
      <p className="pointer-events-none absolute bottom-2 left-3 text-[11px] text-slate-500">
        Drag to rotate · scroll or pinch to zoom · click a building, then a floor
      </p>
    </div>
  );
};

export default CampusScene;
