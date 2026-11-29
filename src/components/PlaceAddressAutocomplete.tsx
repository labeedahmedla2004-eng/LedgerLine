import { useCallback, useEffect, useRef, useState } from 'react';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import { MapPin, Search } from 'lucide-react';
import { GeoPoint } from '../types/invoice';

export interface SelectedPlaceResult {
  displayName: string;
  formattedAddress: string;
  location?: GeoPoint;
}

interface PlaceAddressAutocompleteProps {
  onPlaceSelect: (place: SelectedPlaceResult) => void;
  placeholder?: string;
  className?: string;
}

export function PlaceAddressAutocomplete({
  onPlaceSelect,
  placeholder = 'Lookup street address with Google Places...',
  className = '',
}: PlaceAddressAutocompleteProps) {
  const placesLib = useMapsLibrary('places');
  const [inputValue, setInputValue] = useState('');
  const [suggestions, setSuggestions] = useState<google.maps.places.AutocompleteSuggestion[]>(
    []
  );
  const [isLoading, setIsLoading] = useState(false);
  const [isOpen, setIsOpen] = useState(false);

  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  useEffect(() => {
    if (!placesLib) return;

    const trimmed = inputValue.trim();
    if (!trimmed) {
      setSuggestions([]);
      setIsOpen(false);
      return;
    }

    const { AutocompleteSessionToken, AutocompleteSuggestion } = placesLib;
    if (!sessionTokenRef.current) {
      sessionTokenRef.current = new AutocompleteSessionToken();
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      setIsLoading(true);
      AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: trimmed,
        sessionToken: sessionTokenRef.current ?? undefined,
      })
        .then((res) => {
          if (cancelled) return;
          setSuggestions(res.suggestions ?? []);
          setIsOpen((res.suggestions?.length ?? 0) > 0);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          const msg = String(err);
          if (
            msg.includes('OVER_QUERY_LIMIT') ||
            msg.includes('RESOURCE_EXHAUSTED') ||
            msg.includes('QuotaExceeded')
          ) {
            window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          }
          setSuggestions([]);
        })
        .finally(() => {
          if (!cancelled) setIsLoading(false);
        });
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [placesLib, inputValue]);

  const handleSelectSuggestion = useCallback(
    async (suggestion: google.maps.places.AutocompleteSuggestion) => {
      if (!placesLib || !suggestion.placePrediction) return;

      try {
        const place = suggestion.placePrediction.toPlace();
        await place.fetchFields({
          fields: ['displayName', 'formattedAddress', 'location'],
        });

        const loc = place.location
          ? { lat: place.location.lat(), lng: place.location.lng() }
          : undefined;

        onPlaceSelect({
          displayName: place.displayName ?? '',
          formattedAddress: place.formattedAddress ?? suggestion.placePrediction.text.text,
          location: loc,
        });

        setInputValue('');
        setSuggestions([]);
        setIsOpen(false);
        sessionTokenRef.current = null;
      } catch (err: unknown) {
        const msg = String(err);
        if (msg.includes('OVER_QUERY_LIMIT') || msg.includes('RESOURCE_EXHAUSTED')) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
      }
    },
    [placesLib, onPlaceSelect]
  );

  if (!placesLib) {
    return null;
  }

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <div className="relative">
        <Search
          className="w-3.5 h-3.5 text-ink-faint absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
          aria-hidden="true"
        />
        <input
          type="text"
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          onFocus={() => {
            if (suggestions.length > 0) setIsOpen(true);
          }}
          placeholder={placeholder}
          aria-label={placeholder}
          className="w-full rounded-md border border-line bg-subtle pl-8 pr-3 py-1.5 text-xs text-ink placeholder:text-ink-faint focus:border-blue-600 focus:bg-input focus:outline-none focus:ring-2 focus:ring-blue-600/15 transition-colors"
        />
        {isLoading && (
          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-ink-faint">
            Searching...
          </span>
        )}
      </div>

      {isOpen && suggestions.length > 0 && (
        <ul className="absolute z-30 mt-1 w-full bg-card border border-line rounded-md shadow-md divide-y divide-line-subtle max-h-56 overflow-y-auto">
          {suggestions.map((suggestion, index) => {
            const label = suggestion.placePrediction?.text.text;
            if (!label) return null;
            return (
              <li key={`${label}-${index}`}>
                <button
                  type="button"
                  onClick={() => void handleSelectSuggestion(suggestion)}
                  className="w-full px-3 py-2 text-left text-xs text-ink-secondary hover:bg-brand-soft hover:text-ink flex items-start gap-2 transition-colors"
                >
                  <MapPin className="w-3.5 h-3.5 text-brand-ink shrink-0 mt-0.5" />
                  <span className="leading-snug">{label}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
