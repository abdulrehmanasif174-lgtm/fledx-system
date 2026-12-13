export interface LocationData {
  latitude: number;
  longitude: number;
  accuracy?: number;
  address?: string;
  timestamp: string;
  googleMapsUrl: string;
}

export interface LocationResult {
  ok: boolean;
  data?: LocationData;
  error?: string;
}

export async function getCurrentGpsLocation(): Promise<LocationResult> {
  if (typeof window === 'undefined' || !('geolocation' in navigator)) {
    return { ok: false, error: 'Geolocation is not supported by your device or browser.' };
  }

  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const accuracy = Math.round(pos.coords.accuracy || 0);
        const timestamp = new Date().toLocaleString('en-US', {
          timeZone: 'Asia/Dubai',
          dateStyle: 'medium',
          timeStyle: 'medium',
        });
        const googleMapsUrl = `https://www.google.com/maps?q=${lat},${lng}`;

        let address = `Coordinates: ${lat.toFixed(5)}, ${lng.toFixed(5)}`;
        try {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 3500);
          const res = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`,
            {
              headers: { 'User-Agent': 'FLEDX-Fleet-App/2.4' },
              signal: controller.signal,
            }
          );
          clearTimeout(timer);
          if (res.ok) {
            const json = await res.json();
            if (json.display_name) {
              const parts = String(json.display_name).split(', ');
              // Keep top 3-4 components for readable mobile display
              address = parts.slice(0, 4).join(', ');
            }
          }
        } catch {
          // Graceful fallback to formatted coordinates
          address = `Dubai Area (${lat.toFixed(4)}, ${lng.toFixed(4)})`;
        }

        resolve({
          ok: true,
          data: {
            latitude: lat,
            longitude: lng,
            accuracy,
            address,
            timestamp,
            googleMapsUrl,
          },
        });
      },
      (err) => {
        let msg = 'Could not retrieve GPS location.';
        if (err.code === err.PERMISSION_DENIED) {
          msg = 'Location permission was denied. Please allow location access in your device settings.';
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          msg = 'GPS location is currently unavailable. Please check your device location / GPS toggle.';
        } else if (err.code === err.TIMEOUT) {
          msg = 'GPS location request timed out. Please try again in an open area.';
        }
        resolve({ ok: false, error: msg });
      },
      {
        enableHighAccuracy: true,
        timeout: 12000,
        maximumAge: 5000,
      }
    );
  }
);
}
