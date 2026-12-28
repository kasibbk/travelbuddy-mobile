import type { RideCardData } from "./app-data";
import type { LoadedRideRoute } from "../services/location/ride-route";

// Sample data for the developer Screen gallery. Ride ids start with "demo-" so screens can tell
// them apart from real rides and skip the network (e.g. the route map).
export const isDemoId = (id: string | null | undefined) => !!id && id.startsWith("demo-");

const inDays = (days: number, hour = 6) => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  date.setHours(hour, 0, 0, 0);
  return date.toISOString();
};

const base: RideCardData = {
  id: "demo-coorg", creatorId: "demo-host", title: "Bengaluru to Coorg", route: "Hebbal, Bengaluru → Madikeri, Coorg",
  date: "Sat 28 Nov", time: "6:00 am", distanceMeters: 243000, estimatedDurationMinutes: 310,
  startCoords: { lat: 13.0358, lng: 77.597 }, destinationCoords: { lat: 12.4244, lng: 75.7382 },
  distance: "243 km", duration: "5 h 10 m", capacity: 8, allowedVehicleTypes: ["two_wheeler", "four_wheeler"], host: "Sriram", description: "Breakfast stop at Kamat, Channapatna.",
  bannerImagePath: null, startsAt: inDays(2), status: "open",
};

export function demoRide(overrides: Partial<RideCardData> = {}): RideCardData {
  return { ...base, ...overrides };
}

// A rough Bengaluru → Mysuru → Coorg path; enough to draw a line and fit the camera.
const COORG_POINTS = [
  [13.0358, 77.597], [12.9716, 77.5946], [12.9081, 77.4863], [12.7959, 77.4047], [12.6517, 77.2069],
  [12.5223, 76.8977], [12.4244, 76.6801], [12.3375, 76.4526], [12.3417, 76.1594], [12.3887, 75.9733], [12.4244, 75.7382],
].map(([lat, lng]) => ({ lat, lng }));

export function demoRoute(id: string): LoadedRideRoute {
  return {
    ride: demoRide({ id }),
    start: COORG_POINTS[0],
    destination: COORG_POINTS[COORG_POINTS.length - 1],
    distanceKilometers: 243,
    estimatedDurationMinutes: 310,
    points: COORG_POINTS,
    directions: [],
  };
}

export const demoBanner = (seed: string) => `https://picsum.photos/seed/${seed}/900/450`;
