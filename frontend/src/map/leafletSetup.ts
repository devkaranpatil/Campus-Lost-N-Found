import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

// leaflet.heat is an old-style plugin that extends a global `L`; expose
// Leaflet before it loads (import this module first).
(window as unknown as { L: typeof L }).L = L;

export default L;
