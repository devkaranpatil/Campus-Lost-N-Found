import type { CampusLocation } from '../types/item';

/**
 * WHERE THINGS ARE ON THE MAP - edit this file to match your campus.
 *
 * The centre is an ESTIMATE for PICT, Dhankawadi, Pune (OpenStreetMap has no
 * PICT campus outline to read it from), and each location is spread around it
 * by guesswork. To fix: open https://www.openstreetmap.org, right-click a
 * building > "Show address", and copy its latitude/longitude here.
 */
export const CAMPUS_CENTER: [number, number] = [18.4577, 73.8508];
export const CAMPUS_ZOOM = 17;
export const POSITIONS_ARE_ESTIMATES = true;

const offset = (dLat: number, dLng: number): [number, number] => [
  CAMPUS_CENTER[0] + dLat,
  CAMPUS_CENTER[1] + dLng,
];

/** 'Other' has no fixed place, so it is not drawn. */
export const LOCATION_COORDS: Partial<Record<CampusLocation, [number, number]>> = {
  'Main Building': offset(0, 0),
  Library: offset(0.0005, 0.0001),
  Canteen: offset(-0.0004, 0.0004),
  'Canteen Area': offset(-0.0005, 0.0006),
  Labs: offset(0.0002, -0.0005),
  'Computer Lab': offset(0.0004, -0.0004),
  Auditorium: offset(-0.0002, -0.0006),
  Parking: offset(-0.0007, -0.0002),
  'Parking Lot': offset(-0.0008, 0.0001),
  'Sports Ground': offset(0.0008, 0.0006),
  'Sports Field': offset(0.0009, 0.0009),
  Hostel: offset(-0.0003, 0.001),
};
