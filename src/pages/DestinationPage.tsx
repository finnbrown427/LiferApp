import { useEffect, useMemo, useState } from 'react'
import Page from '../components/Page'
import { navigate } from '../utils/navigation'
import { useTrips } from '../contexts/TripsContext'
import { loadDestinationHotspots } from '../application/destinationHotspots'
import {
  recentSpeciesAtHotspot,
  type DestinationHotspot,
  type RecentHotspotSpecies,
} from '../data/ebird'
import { useLifeList } from '../contexts/LifeListContext'
import { loadSpeciesImagesByCodes, type SpeciesImage } from '../repositories/speciesImageRepository'
import './DestinationPage.css'

type HotspotSpeciesResult = {
  species: RecentHotspotSpecies[]
  error: string | null
}

function DestinationPage({ tripId, destinationId }: { tripId: string; destinationId: string }) {
  const { findTrip, removeDestination } = useTrips()
  const { lifeList, isLoading: isLoadingLifeList, error: lifeListError } = useLifeList()
  const trip = findTrip(tripId)
  const destination = trip?.destinations.find(
    (item) => String(item.id) === destinationId,
  )
  const [hotspots, setHotspots] = useState<DestinationHotspot[]>([])
  const [isLoadingHotspots, setIsLoadingHotspots] = useState(false)
  const [hotspotError, setHotspotError] = useState('')
  const [speciesByHotspot, setSpeciesByHotspot] = useState<Record<string, HotspotSpeciesResult>>({})
  const [isLoadingSpecies, setIsLoadingSpecies] = useState(false)
  const [imagesBySpecies, setImagesBySpecies] = useState<Record<string, SpeciesImage>>({})
  const [isLoadingImages, setIsLoadingImages] = useState(false)
  const [imageError, setImageError] = useState<string | null>(null)
  const [rankingMode, setRankingMode] = useState<'species' | 'targets'>('species')
  const [expandedHotspots, setExpandedHotspots] = useState<Set<string>>(() => new Set())
  const [removeError, setRemoveError] = useState<string | null>(null)
  const [isRemovingDestination, setIsRemovingDestination] = useState(false)
  const canRankByTargets = Boolean(lifeList) && !isLoadingLifeList && !lifeListError
  const useTargetRanking = rankingMode === 'targets' && canRankByTargets

  useEffect(() => {
    if (!destination) return

    let active = true
    setIsLoadingHotspots(true)
    setHotspotError('')
    setHotspots([])
    setSpeciesByHotspot({})
    setImagesBySpecies({})
    setIsLoadingSpecies(false)
    setImageError(null)

    loadDestinationHotspots(destination.lat, destination.lng)
      .then((results) => {
        if (active) setHotspots(results)
      })
      .catch((error: unknown) => {
        if (active) {
          setHotspotError(error instanceof Error ? error.message : 'Could not load hotspots.')
        }
      })
      .finally(() => {
        if (active) setIsLoadingHotspots(false)
      })

    return () => {
      active = false
    }
  }, [destination])

  useEffect(() => {
    if (hotspots.length === 0) return

    let active = true
    setIsLoadingSpecies(true)
    setSpeciesByHotspot({})

    void (async () => {
      const results: Array<readonly [string, HotspotSpeciesResult]> = []
      const batchSize = 4

      for (let index = 0; index < hotspots.length; index += batchSize) {
        const batch = await Promise.all(
          hotspots.slice(index, index + batchSize).map(async (
            hotspot,
          ): Promise<readonly [string, HotspotSpeciesResult]> => {
            try {
              const species = await recentSpeciesAtHotspot(hotspot.locId)
              return [hotspot.locId, { species, error: null }]
            } catch (error) {
              return [
                hotspot.locId,
                {
                  species: [],
                  error: error instanceof Error ? error.message : 'Could not load recent species.',
                },
              ]
            }
          }),
        )
        results.push(...batch)
      }

      if (active) setSpeciesByHotspot(Object.fromEntries(results))
    })()
      .finally(() => {
        if (active) setIsLoadingSpecies(false)
      })

    return () => {
      active = false
    }
  }, [hotspots])

  const visibleHotspots = useMemo(() => {
    const ranked = useTargetRanking && lifeList
      ? [...hotspots].sort((a, b) => {
          const aResult = speciesByHotspot[a.locId]
          const bResult = speciesByHotspot[b.locId]
          const aTargetCount = aResult && !aResult.error
            ? aResult.species
              .filter((species) => !lifeList.has(species.sciName.toLowerCase())).length
            : -1
          const bTargetCount = bResult && !bResult.error
            ? bResult.species
              .filter((species) => !lifeList.has(species.sciName.toLowerCase())).length
            : -1

          return bTargetCount - aTargetCount || b.totalSpecies - a.totalSpecies
        })
      : hotspots

    return ranked.slice(0, 5)
  }, [hotspots, lifeList, speciesByHotspot, useTargetRanking])

  const visibleTargetSpeciesCodes = useMemo(() => {
    if (!canRankByTargets || !lifeList) return []

    return [...new Set(visibleHotspots.flatMap((hotspot) => (
      speciesByHotspot[hotspot.locId]?.species
        .filter((species) => !lifeList.has(species.sciName.toLowerCase()))
        .map((species) => species.speciesCode) ?? []
    )))]
  }, [canRankByTargets, lifeList, speciesByHotspot, visibleHotspots])

  useEffect(() => {
    if (isLoadingSpecies || visibleTargetSpeciesCodes.length === 0) return

    let active = true
    setIsLoadingImages(true)
    setImageError(null)
    loadSpeciesImagesByCodes(visibleTargetSpeciesCodes)
      .then((images) => {
        if (active) setImagesBySpecies(images)
      })
      .catch((error: unknown) => {
        if (active) {
          setImageError(error instanceof Error ? error.message : 'Could not load species photos.')
        }
      })
      .finally(() => {
        if (active) setIsLoadingImages(false)
      })

    return () => {
      active = false
    }
  }, [
    isLoadingSpecies,
    visibleTargetSpeciesCodes,
  ])

  if (!trip || !destination) {
    return <Page title="Destination not found" backTo={`/trips/${tripId}`} />
  }

  const deleteDestination = async () => {
    if (!window.confirm(`Remove ${destination.name} from this trip?`)) return

    setIsRemovingDestination(true)
    setRemoveError(null)
    try {
      await removeDestination(tripId, destination)
      navigate(`/trips/${tripId}`)
    } catch (error) {
      setRemoveError(
        error instanceof Error ? error.message : 'Could not remove destination.',
      )
    } finally {
      setIsRemovingDestination(false)
    }
  }

  return (
    <Page
      title={destination.name}
      backTo={`/trips/${tripId}`}
    >
      <section className="destination-hotspots" aria-labelledby="hotspots-title">
        <div className="destination-section-heading">
          <div className="section-heading">
            <h2 id="hotspots-title">Top hotspots</h2>
            <label className="hotspot-ranking-control">
              Rank by{' '}
              <select
                value={rankingMode}
                onChange={(event) => {
                  const mode = event.target.value
                  if (mode === 'species' || mode === 'targets') setRankingMode(mode)
                }}
                disabled={!canRankByTargets}
                aria-label="Rank hotspots by"
              >
                <option value="species">Total species</option>
                <option value="targets">Target species</option>
              </select>
            </label>
          </div>

        </div>

        {isLoadingHotspots && <p className="hotspot-status">Loading hotspots...</p>}
        {hotspotError && <p className="hotspot-status hotspot-error">{hotspotError}</p>}
        {!isLoadingLifeList && lifeListError && (
          <p className="hotspot-status hotspot-error" role="alert">
            Could not load your life list: {lifeListError}
          </p>
        )}
        {!isLoadingLifeList && !lifeListError && lifeList === null && (
          <p className="hotspot-status">
            Import a life list to rank hotspots by target species.
          </p>
        )}
        {imageError && visibleTargetSpeciesCodes.length > 0 && (
          <p className="hotspot-status hotspot-error" role="alert">
            Could not load species photos: {imageError}
          </p>
        )}
        {isLoadingImages && visibleTargetSpeciesCodes.length > 0 && (
          <p className="hotspot-status">Loading species photos...</p>
        )}

        {!isLoadingHotspots && !hotspotError && hotspots.length === 0 && (
          <p className="hotspot-status">No recent hotspots found nearby.</p>
        )}

        {visibleHotspots.length > 0 && (
          <ol className="hotspot-list">
            {visibleHotspots.map((hotspot, index) => {
              const result = speciesByHotspot[hotspot.locId]
              const targetSpecies = lifeList
                ? result?.species
                  .filter((species) => !lifeList.has(species.sciName.toLowerCase()))
                  ?? []
                : []
              const isExpanded = expandedHotspots.has(hotspot.locId)
              const displayedSpecies = isExpanded ? targetSpecies : targetSpecies.slice(0, 5)

              return (
                <li key={hotspot.locId} className="hotspot-row">
                  <span className="hotspot-index">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <div className="hotspot-details">
                    <a href={hotspot.url} target="_blank" rel="noreferrer">
                      {hotspot.locName}
                    </a>
                    <p>{hotspot.totalSpecies} species seen all time</p>
                    {result && !result.error && lifeList && (
                      <p>
                        {result.species
                          .filter((species) => !lifeList.has(species.sciName.toLowerCase())).length}
                        {' '}target species reported in the last 30 days
                      </p>
                    )}
                    <section
                      className="hotspot-recent-species"
                      aria-label={`Species ranked by latest individual count at ${hotspot.locName}`}
                    >
                      <div className="hotspot-species-heading">
                        <h3>Recent species not on your life list:</h3>
                        {!isLoadingLifeList && !lifeListError && !isLoadingSpecies
                          && targetSpecies.length > 5 && (
                            <button
                              className="hotspot-species-toggle"
                              type="button"
                              aria-expanded={isExpanded}
                              aria-controls={`target-species-${hotspot.locId}`}
                              aria-label={isExpanded
                                ? `Show fewer target species at ${hotspot.locName}`
                                : `Show all ${targetSpecies.length} target species at ${hotspot.locName}`}
                              onClick={() => {
                                setExpandedHotspots((current) => {
                                  const next = new Set(current)
                                  if (next.has(hotspot.locId)) next.delete(hotspot.locId)
                                  else next.add(hotspot.locId)
                                  return next
                                })
                              }}
                            >
                              {isExpanded ? 'Show fewer' : 'Show all'}
                            </button>
                          )}
                      </div>
                      {(isLoadingSpecies || !result) && (
                        <p className="hotspot-status">Loading recent species...</p>
                      )}
                      {!isLoadingSpecies && result?.error && (
                        <p className="hotspot-status hotspot-error" role="alert">
                          {result.error}
                        </p>
                      )}
                      {isLoadingLifeList && (
                        <p className="hotspot-status">Loading your life list...</p>
                      )}
                      {!isLoadingLifeList && !lifeListError && !isLoadingSpecies
                        && result && !result.error && result.species.length === 0 && (
                          <p className="hotspot-status">
                            No recent species reports here.
                          </p>
                        )}
                      {!isLoadingLifeList && !lifeListError && !isLoadingSpecies
                        && lifeList && result && !result.error && result.species.length > 0
                        && targetSpecies.length === 0 && (
                          <p className="hotspot-status">
                            No target species reported here in the last 30 days.
                          </p>
                        )}
                      {!isLoadingLifeList && !lifeListError && !isLoadingSpecies
                        && displayedSpecies.length > 0 && (
                          <ol
                            id={`target-species-${hotspot.locId}`}
                            className="recent-species-list"
                          >
                            {displayedSpecies.map((species) => (
                              <li key={species.speciesCode} className="recent-species-row">
                                <img
                                  className={`recent-species-image${imagesBySpecies[species.speciesCode] ? '' : ' recent-species-image--placeholder'}`}
                                  src={imagesBySpecies[species.speciesCode]?.imageUrl ?? '/favicon.png'}
                                  alt=""
                                  loading="lazy"
                                />
                                <div className="hotspot-details">
                                  <a
                                    href={`https://ebird.org/species/${species.speciesCode}`}
                                    target="_blank"
                                    rel="noreferrer"
                                  >
                                    {species.comName}
                                  </a>
                                  {/* <span className="species-count-label">
                                    {species.latestCount === undefined
                                      ? 'Count not reported'
                                      : `${species.latestCount} ${species.latestCount === 1 ? 'individual' : 'individuals'}`}
                                  </span> */}
                                </div>
                              </li>
                            ))}
                          </ol>
                        )}
                    </section>
                  </div>
                  <span className="hotspot-arrow" aria-hidden="true">→</span>
                </li>
              )
            })}
          </ol>
        )}
      </section>
      <div className="destination-actions">
        {removeError && <p role="alert">{removeError}</p>}
        <button
          className="delete-destination-button"
          type="button"
          onClick={deleteDestination}
          disabled={isRemovingDestination}
        >
          {isRemovingDestination ? 'Removing...' : 'Remove destination'}
        </button>
      </div>
    </Page>
  )
}

export default DestinationPage
