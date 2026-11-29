import { useEffect, useMemo, useState } from 'react';
import {
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useApiIsLoaded,
  useMap,
} from '@vis.gl/react-google-maps';
import { FilePlus2, MapPin } from 'lucide-react';
import { ClientRecord, GeoPoint } from '../types/invoice';
import { PlaceAddressAutocomplete, SelectedPlaceResult } from './PlaceAddressAutocomplete';

interface ClientMapPanelProps {
  clients: ClientRecord[];
  selectedClientId?: string | null;
  onAssignClientLocation: (clientId: string, address: string, location: GeoPoint) => void;
  onCreateInvoiceForClient: (client: ClientRecord) => void;
}

function MapBoundsSync({
  points,
  focusedPoint,
}: {
  points: GeoPoint[];
  focusedPoint: GeoPoint | null;
}) {
  const map = useMap();

  useEffect(() => {
    if (!map) return;
    if (focusedPoint) {
      map.panTo(focusedPoint);
      map.setZoom(13);
      return;
    }
    if (points.length === 1) {
      map.panTo(points[0]);
      map.setZoom(12);
    } else if (points.length > 1) {
      const bounds = new google.maps.LatLngBounds();
      for (const p of points) {
        bounds.extend(p);
      }
      map.fitBounds(bounds, 64);
    }
  }, [map, points, focusedPoint]);

  return null;
}

export function ClientMapPanel({
  clients,
  selectedClientId,
  onAssignClientLocation,
  onCreateInvoiceForClient,
}: ClientMapPanelProps) {
  const isApiLoaded = useApiIsLoaded();
  const [activePinId, setActivePinId] = useState<string | null>(selectedClientId ?? null);
  const [targetClientId, setTargetClientId] = useState<string>(clients[0]?.id ?? '');
  const [searchedPreview, setSearchedPreview] = useState<SelectedPlaceResult | null>(null);

  const pinnedClients = useMemo(
    () => clients.filter((c): c is ClientRecord & { location: GeoPoint } => Boolean(c.location)),
    [clients]
  );

  const activeClient = useMemo(
    () => pinnedClients.find((c) => c.id === activePinId) ?? null,
    [pinnedClients, activePinId]
  );

  const focusedPoint = useMemo(() => {
    if (searchedPreview?.location) return searchedPreview.location;
    if (activeClient?.location) return activeClient.location;
    return null;
  }, [searchedPreview, activeClient]);

  const points = useMemo(() => pinnedClients.map((c) => c.location), [pinnedClients]);

  const handlePlacePicked = (place: SelectedPlaceResult) => {
    setSearchedPreview(place);
    if (place.location && targetClientId) {
      onAssignClientLocation(targetClientId, place.formattedAddress, place.location);
      setActivePinId(targetClientId);
    }
  };

  if (!isApiLoaded) {
    return (
      <div className="bg-card border border-line rounded-lg p-6 text-xs text-ink-muted">
        Loading Google Maps Platform...
      </div>
    );
  }

  return (
    <div className="bg-card border border-line rounded-lg overflow-hidden">
      <div className="px-4 sm:px-6 py-4 border-b border-line flex flex-wrap items-center justify-between gap-3 sm:gap-4">
        <div className="min-w-0">
          <h2 className="font-display text-sm font-semibold text-ink">
            Client Locations Map
          </h2>
          <p className="text-xs text-ink-muted mt-0.5">
            Pin client billing addresses via Google Places to visualize territories ({pinnedClients.length}{' '}
            of {clients.length} pinned).
          </p>
        </div>

        {clients.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
            <select
              aria-label="Select client to pin"
              value={targetClientId}
              onChange={(e) => setTargetClientId(e.target.value)}
              className="rounded-md border border-line bg-input px-2.5 py-1.5 text-xs font-medium text-ink-secondary focus:border-blue-600 focus:outline-none w-full sm:w-auto sm:max-w-[180px]"
            >
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  Pin for: {c.name}
                </option>
              ))}
            </select>

            <PlaceAddressAutocomplete
              onPlaceSelect={handlePlacePicked}
              placeholder="Search address to pin client..."
              className="w-full sm:w-72"
            />
          </div>
        )}
      </div>

      {/* Explicit height container required so Google Map never collapses (CF2) */}
      <div className="relative h-[380px] w-full bg-muted-surface">
        <GoogleMap
          mapId="DEMO_MAP_ID"
          defaultCenter={{ lat: 39.8283, lng: -98.5795 }}
          defaultZoom={4}
          gestureHandling="greedy"
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          className="h-full w-full"
        >
          <MapBoundsSync points={points} focusedPoint={focusedPoint} />

          {pinnedClients.map((client) => (
            <AdvancedMarker
              key={client.id}
              position={client.location}
              title={client.name}
              onClick={() => {
                setSearchedPreview(null);
                setActivePinId(client.id);
              }}
            >
              <Pin
                background={activePinId === client.id ? '#1D4ED8' : '#0F172A'}
                borderColor="#FFFFFF"
                glyphColor="#FFFFFF"
              />
            </AdvancedMarker>
          ))}

          {activeClient && (
            <InfoWindow
              position={activeClient.location}
              onCloseClick={() => setActivePinId(null)}
            >
              <div className="p-1 max-w-[230px] text-slate-900">
                <div className="font-display text-xs font-bold">{activeClient.name}</div>
                {activeClient.contactName && (
                  <div className="text-[11px] text-slate-600 mt-0.5">
                    {activeClient.contactName}
                  </div>
                )}
                <div className="text-[11px] text-slate-500 mt-1 whitespace-pre-line">
                  {activeClient.address}
                </div>
                <button
                  type="button"
                  onClick={() => onCreateInvoiceForClient(activeClient)}
                  className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:text-blue-900"
                >
                  <FilePlus2 className="w-3 h-3" />
                  <span>Create Invoice</span>
                </button>
              </div>
            </InfoWindow>
          )}
        </GoogleMap>

        {pinnedClients.length === 0 && (
          <div className="pointer-events-none absolute bottom-4 left-3 right-3 sm:left-4 sm:right-auto bg-card/95 border border-line rounded-md px-3.5 py-2.5 shadow-xs flex items-center gap-2 text-xs text-ink-secondary">
            <MapPin className="w-4 h-4 text-brand-ink shrink-0" />
            <span>
              Choose a client above and search their address to place a verified Google Maps pin.
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
