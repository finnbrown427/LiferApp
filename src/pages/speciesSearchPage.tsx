import { useEffect, useState } from 'react'
import Page from '../components/Page'
import { useTrips } from '../contexts/TripsContext'
import { getTaxonBySpeciesCode, type Taxon } from '../data/ebird'
import { buildSpeciesSearchSuggestions, type DestinationSpeciesSearchResult } from '../data/trips'
import { loadSpeciesImagesByCodes, type SpeciesImage } from '../repositories/speciesImageRepository'
import './speciesSearchPage.css'

const MAX_HOTSPOTS_PER_DESTINATION = 5

type SearchPageState = {
  speciesCode: string
} & (
  | {
      status: 'success'
      taxon: Taxon
      results: DestinationSpeciesSearchResult[]
    }
  | {
      status: 'error'
      error: string
    }
)

type SpeciesImageState = {
  speciesCode: string
  image: SpeciesImage | null
  error: string | null
}

function formatLastSeen(value: string): string {
  const date = new Date(value.replace(' ', 'T'))
  if (Number.isNaN(date.getTime())) return value

  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
}

function SpeciesSearchPage({
  tripId,
  speciesCode,
}: {
  tripId: string
  speciesCode: string
}) {
  const { findTrip, isLoading: isLoadingTrips } = useTrips()
  const trip = findTrip(tripId)
  const [searchState, setSearchState] = useState<SearchPageState | null>(null)
  const [speciesImageState, setSpeciesImageState] = useState<SpeciesImageState | null>(null)
  const [searchRadiusKm, setSearchRadiusKm] = useState(25)

  useEffect(() => {
    if (!trip) return

    let active = true

    Promise.all([
      getTaxonBySpeciesCode(speciesCode),
      buildSpeciesSearchSuggestions(speciesCode, trip),
    ])
      .then(([taxon, results]) => {
        if (!active) return
        if (!taxon) {
          setSearchState({
            speciesCode,
            status: 'error',
            error: 'That species could not be found.',
          })
          return
        }
        setSearchState({ speciesCode, status: 'success', taxon, results })
      })
      .catch((cause: unknown) => {
        if (active) {
          setSearchState({
            speciesCode,
            status: 'error',
            error: cause instanceof Error
              ? cause.message
              : 'Could not search for this species.',
          })
        }
      })

    return () => {
      active = false
    }
  }, [speciesCode, trip])

  useEffect(() => {
    let active = true
    loadSpeciesImagesByCodes([speciesCode])
      .then((images) => {
        if (active) {
          setSpeciesImageState({
            speciesCode,
            image: images[speciesCode] ?? null,
            error: null,
          })
        }
      })
      .catch((cause: unknown) => {
        if (active) {
          setSpeciesImageState({
            speciesCode,
            image: null,
            error: cause instanceof Error ? cause.message : 'Could not load the species photo.',
          })
        }
      })

    return () => {
      active = false
    }
  }, [speciesCode])

  if (isLoadingTrips) {
    return <Page title="Loading trip..." backTo="/" />
  }

  if (!trip) {
    return <Page title="Trip not found" backTo="/" />
  }

  const currentSearch = searchState?.speciesCode === speciesCode ? searchState : null
  const currentImageState = speciesImageState?.speciesCode === speciesCode
    ? speciesImageState
    : null
  const title = currentSearch?.status === 'success'
    ? `Hotspots for ${currentSearch.taxon.comName}`
    : 'Species search results'
  const resultsWithinRadius = currentSearch?.status === 'success'
    ? currentSearch.results.map((result) => (
      result.status === 'success'
        ? {
            ...result,
            hotspots: result.hotspots
              .filter((hotspot) => hotspot.distanceKm <= searchRadiusKm)
              .slice(0, MAX_HOTSPOTS_PER_DESTINATION),
          }
        : result
    )).sort((a, b) => {
      const aHasReports = a.status === 'success' && a.hotspots.length > 0
      const bHasReports = b.status === 'success' && b.hotspots.length > 0
      return Number(bHasReports) - Number(aHasReports)
    })
    : []

  return (
    <Page
      title={title}
      backTo={`/trips/${tripId}`}
      titleContent={currentSearch?.status === 'success' ? (
        <header className="species-search-header">
          <div className="species-search-heading">
            <h1>
              <span>Hotspots for</span>
              <span>{currentSearch.taxon.comName}</span>
            </h1>
            <div className="species-radius-control">
              <div className="species-radius-label">
                <label htmlFor="species-search-radius">Search radius</label>
                <output htmlFor="species-search-radius">{searchRadiusKm} km</output>
              </div>
              <input
                id="species-search-radius"
                type="range"
                min={5}
                max={50}
                step={5}
                value={searchRadiusKm}
                onChange={(event) => setSearchRadiusKm(Number(event.target.value))}
              />
              <div className="species-radius-range" aria-hidden="true">
                <span>5 km</span>
                <span>50 km</span>
              </div>
            </div>
            <p>
              Recent reports of <i>{currentSearch.taxon.comName}</i> along your trip.
            </p>
          </div>
          <figure className="species-hero">
            <img
              className={currentImageState?.image
                ? 'species-hero-image'
                : 'species-hero-image species-hero-image--placeholder'}
              src={currentImageState?.image?.imageUrl ?? '/favicon.png'}
              alt={currentImageState?.image ? currentSearch.taxon.comName : ''}
            />
          </figure>
        </header>
      ) : undefined}
    >
      {currentSearch?.status === 'error' && (
        <p className="species-results-error" role="alert">{currentSearch.error}</p>
      )}
      {!currentSearch && (
        <p className="species-results-status" role="status">Searching destinations...</p>
      )}
      {currentSearch?.status === 'success' && (
        <>
          {currentImageState?.error && (
            <p className="species-results-status" role="status">
              Could not load the species photo: {currentImageState.error}
            </p>
          )}

          {resultsWithinRadius.length === 0 && (
            <p className="species-results-status">
              This trip has no destinations to search yet.
            </p>
          )}

          <div className="species-destination-results">
            {resultsWithinRadius.map((result, index) => (
              <section className="species-destination-result" key={result.destinationId}>
                <header className="species-destination-heading">
                  <span className="species-destination-index">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <h2>{result.destinationName}</h2>
                  {result.status === 'success' && (
                    <span className="species-destination-count">
                      {result.hotspots.length} {result.hotspots.length === 1 ? 'hotspot' : 'hotspots'}
                    </span>
                  )}
                </header>

                {result.status === 'error' && (
                  <p className="species-results-error" role="alert">
                    Could not search this destination: {result.error}
                  </p>
                )}

                {result.status === 'success' && result.hotspots.length === 0 && (
                  <p className="species-results-status">
                    No recent hotspot reports within {searchRadiusKm} km.
                  </p>
                )}

                {result.status === 'success' && result.hotspots.length > 0 && (
                  <ol className="species-hotspot-list">
                    {result.hotspots.map((hotspot, hotspotIndex) => (
                      <li key={hotspot.locId} className="species-hotspot-row">
                        <div>
                          <a href={hotspot.url} target="_blank" rel="noreferrer">
                            {hotspot.locName}
                          </a>
                          <p>
                            Last seen {formatLastSeen(hotspot.lastSeen)}
                          </p>
                        </div>
                        <span aria-label={`Rank ${hotspotIndex + 1} by recency`}>
                          {String(hotspotIndex + 1).padStart(2, '0')}
                        </span>
                      </li>
                    ))}
                  </ol>
                )}
              </section>
            ))}
          </div>
        </>
      )}
    </Page>
  )
}

export default SpeciesSearchPage