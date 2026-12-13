import React, { useEffect, useId, useState } from 'react';
import { MapPin } from 'lucide-react';

export default function LocationAutocomplete({ value, onValueChange, placeholder, children }) {
  const [search, setSearch] = useState({ query: '', suggestions: [], error: '' });
  const [isOpen, setIsOpen] = useState(false);
  const [activeSuggestion, setActiveSuggestion] = useState(-1);
  const listboxId = `${useId()}-location-suggestions`;
  const query = value.trim();
  const suggestions = search.query === query ? search.suggestions : [];

  useEffect(() => {
    if (!isOpen || query.length < 3) {
      return;
    }

    const controller = new AbortController();
    const timeoutId = window.setTimeout(async () => {
      try {
        const response = await fetch(
          `https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&limit=10`,
          { signal: controller.signal }
        );
        if (!response.ok) {
          throw new Error(`Permintaan saran lokasi gagal (${response.status})`);
        }

        const data = await response.json();
        const results = (Array.isArray(data.features) ? data.features : [])
          .map(({ properties = {} }) => {
            const parts = [
              properties.name,
              properties.housenumber,
              properties.street,
              properties.district,
              properties.city,
              properties.county,
              properties.state,
              properties.country
            ].filter(Boolean);
            const label = [...new Set(parts)].join(', ');
            return label
              ? { label, isIndonesia: properties.countrycode === 'ID' }
              : null;
          })
          .filter(Boolean)
          .sort((left, right) => Number(right.isIndonesia) - Number(left.isIndonesia))
          .filter((suggestion, index, results) =>
            results.findIndex(({ label }) => label === suggestion.label) === index
          )
          .slice(0, 5)
          .map(({ label }) => ({ label }));

        setSearch({ query, suggestions: results, error: '' });
        setActiveSuggestion(-1);
      } catch (error) {
        if (error.name !== 'AbortError') {
          setSearch({
            query,
            suggestions: [],
            error: 'Saran lokasi tidak tersedia. Kamu tetap bisa memasukkan lokasi manual.'
          });
        }
      }
    }, 350);

    return () => {
      window.clearTimeout(timeoutId);
      controller.abort();
    };
  }, [isOpen, query]);

  const selectSuggestion = (suggestion) => {
    onValueChange(suggestion.label);
    setIsOpen(false);
  };

  return (
    <div className="relative flex gap-2">
      <input
        type="text"
        value={value}
        onChange={(event) => {
          onValueChange(event.target.value);
          setSearch({ query: '', suggestions: [], error: '' });
          setActiveSuggestion(-1);
          setIsOpen(true);
        }}
        onFocus={() => setIsOpen(true)}
        onBlur={() => setIsOpen(false)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' && suggestions.length) {
            event.preventDefault();
            setActiveSuggestion((current) => (current + 1) % suggestions.length);
          } else if (event.key === 'ArrowUp' && suggestions.length) {
            event.preventDefault();
            setActiveSuggestion((current) =>
              current <= 0 ? suggestions.length - 1 : current - 1
            );
          } else if (
            event.key === 'Enter' &&
            activeSuggestion >= 0 &&
            suggestions[activeSuggestion]
          ) {
            event.preventDefault();
            selectSuggestion(suggestions[activeSuggestion]);
          } else if (event.key === 'Escape') {
            setIsOpen(false);
          }
        }}
        placeholder={placeholder}
        autoComplete="off"
        spellCheck={false}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={isOpen && query.length >= 3}
        aria-controls={listboxId}
        aria-activedescendant={
          activeSuggestion >= 0 ? `${listboxId}-${activeSuggestion}` : undefined
        }
        className="min-w-0 flex-1 px-4 py-2.5 rounded-xl bg-white border border-[rgba(23,23,23,0.1)] text-sm focus:border-[#E66F52] focus:outline-none"
      />
      {isOpen && query.length >= 3 && (
        <div
          id={listboxId}
          role="listbox"
          className="absolute left-0 right-14 top-full z-10 mt-1 overflow-hidden rounded-xl border border-[rgba(23,23,23,0.1)] bg-white shadow-lg"
        >
          {search.query !== query ? (
            <div className="px-4 py-3 text-xs text-[#5F5A57]">Mencari lokasi...</div>
          ) : search.error ? (
            <div className="px-4 py-3 text-xs text-[#5F5A57]">{search.error}</div>
          ) : suggestions.length ? (
            suggestions.map((suggestion, index) => (
              <button
                key={`${suggestion.label}-${index}`}
                id={`${listboxId}-${index}`}
                type="button"
                role="option"
                aria-selected={activeSuggestion === index}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => selectSuggestion(suggestion)}
                className={`block w-full px-4 py-2.5 text-left text-xs text-[#171717] hover:bg-[#FBEFE9] ${
                  activeSuggestion === index ? 'bg-[#FBEFE9]' : ''
                }`}
              >
                <span className="flex items-start gap-2">
                  <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#E66F52]" />
                  <span>{suggestion.label}</span>
                </span>
              </button>
            ))
          ) : (
            <div className="px-4 py-3 text-xs text-[#5F5A57]">
              Tidak ada saran. Kamu tetap bisa memasukkan lokasi manual.
            </div>
          )}
        </div>
      )}
      {children}
    </div>
  );
}
