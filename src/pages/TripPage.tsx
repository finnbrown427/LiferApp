import { useEffect, useState, type FormEvent } from 'react'
import Link from '../components/Link'
import Page from '../components/Page'
import { useDestinationSearch } from '../application/destinationSearch'
import { navigate } from '../utils/navigation'
import type { Destination } from '../data/destination'
import { searchSpecies, type Taxon } from '../data/ebird'
import { destinationId } from '../data/trips'
import {
  loadSpeciesImagesByCodes,
  type SpeciesImage,
} from '../repositories/speciesImageRepository'
import { useTrips } from '../contexts/TripsContext'
import './TripPage.css'

type SpeciesOptionImages = {
  speciesCodes: string[]
  images: Record<string, SpeciesImage>
  error: string | null
}

function TripPage({ tripId }: { tripId: string }) {
  const { findTrip, addDestination } = useTrips()
  const trip = findTrip(tripId)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [destinationName, setDestinationName] = useState('')
  const [selectedDestination, setSelectedDestination] = useState<Destination | null>(null)
  const [destinationError, setDestinationError] = useState<string | null>(null)
  const [isAddingDestination, setIsAddingDestination] = useState(false)
  const searchResults = useDestinationSearch(destinationName)
  const [speciesQuery, setSpeciesQuery] = useState('')
  const [speciesOptions, setSpeciesOptions] = useState<Taxon[]>([])
  const [selectedSpecies, setSelectedSpecies] = useState<Taxon | null>(null)
  const [speciesSearchError, setSpeciesSearchError] = useState<string | null>(null)
  const [isLoadingSpeciesOptions, setIsLoadingSpeciesOptions] = useState(false)
  const [speciesOptionImages, setSpeciesOptionImages] = useState<SpeciesOptionImages | null>(null)

  const optionImagesMatch = speciesOptionImages?.speciesCodes.length === speciesOptions.length
    && speciesOptions.every(
      (species, index) => speciesOptionImages.speciesCodes[index] === species.speciesCode,
    )
  const speciesImages = optionImagesMatch ? speciesOptionImages.images : {}
  const speciesImageError = optionImagesMatch ? speciesOptionImages.error : null

  useEffect(() => {
    const query = speciesQuery.trim()
    if (query.length < 2 || selectedSpecies) return

    let active = true
    const timeout = window.setTimeout(() => {
      setIsLoadingSpeciesOptions(true)
      searchSpecies(query)
        .then((species) => {
          if (active) setSpeciesOptions(species)
        })
        .catch((error: unknown) => {
          if (active) {
            setSpeciesSearchError(
              error instanceof Error ? error.message : 'Could not search species.',
            )
          }
        })
        .finally(() => {
          if (active) setIsLoadingSpeciesOptions(false)
        })
    }, 250)

    return () => {
      active = false
      window.clearTimeout(timeout)
    }
  }, [speciesQuery, selectedSpecies])

  useEffect(() => {
    if (speciesOptions.length === 0) return

    let active = true
    const speciesCodes = speciesOptions.map((species) => species.speciesCode)
    loadSpeciesImagesByCodes(speciesCodes)
      .then((images) => {
        if (active) setSpeciesOptionImages({ speciesCodes, images, error: null })
      })
      .catch((error: unknown) => {
        if (active) {
          setSpeciesOptionImages({
            speciesCodes,
            images: {},
            error: error instanceof Error ? error.message : 'Could not load species photos.',
          })
        }
      })

    return () => {
      active = false
    }
  }, [speciesOptions])

  useEffect(() => {
    if (!isModalOpen) return

    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsModalOpen(false)
    }

    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [isModalOpen])

  if (!trip) {
    return <Page title="Trip not found" backTo="/" />
  }

  const closeModal = () => {
    setIsModalOpen(false)
    setDestinationName('')
    setSelectedDestination(null)
    setDestinationError(null)
  }
  

  const addDestinationHandler = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    if (!selectedDestination) return

    setIsAddingDestination(true)
    setDestinationError(null)
    try {
      await addDestination(tripId, selectedDestination)
      closeModal()
    } catch (error) {
      setDestinationError(
        error instanceof Error ? error.message : 'Could not add destination.',
      )
    } finally {
      setIsAddingDestination(false)
    }
  }

  const searchSpeciesHandler = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!selectedSpecies) return

    navigate(`/trips/${tripId}/species-search/${selectedSpecies.speciesCode}`)
  }

  return (
    <Page title={trip.name} backTo="/">
      <section className="species-search-panel" aria-labelledby="species-search-title">
        <div>
          <h2 id="species-search-title">Find a species</h2>
          <p>See where to find a specific species</p>
        </div>
        <form className="species-search-form" onSubmit={searchSpeciesHandler}>
          <label htmlFor="species-search-input">Species name</label>
          <div className="species-search-controls">
            <input
              id="species-search-input"
              type="search"
              value={speciesQuery}
              onChange={(event) => {
                const query = event.target.value
                setSpeciesQuery(query)
                setSelectedSpecies(null)
                setSpeciesOptions([])
                setIsLoadingSpeciesOptions(false)
                setSpeciesSearchError(null)
                setSpeciesOptionImages(null)
              }}
              placeholder="e.g. Green Heron"
              autoComplete="off"
            />
            <button
              className="primary-button"
              type="submit"
              disabled={!selectedSpecies || trip.destinations.length === 0}
            >
              Search destinations
            </button>
          </div>

          {isLoadingSpeciesOptions && <p className="species-search-message" role="status">Searching species...</p>}
          {speciesSearchError && <p className="species-search-error" role="alert">{speciesSearchError}</p>}
          {speciesOptions.length > 0 && (
            <div className="species-search-options" aria-label="Species suggestions">
              {speciesOptions.map((species) => (
                <button
                  key={species.speciesCode}
                  type="button"
                  className="species-search-option"
                  onClick={() => {
                    setSelectedSpecies(species)
                    setSpeciesQuery(species.comName)
                    setSpeciesOptions([])
                    setIsLoadingSpeciesOptions(false)
                  }}
                >
                  <img
                    className={speciesImages[species.speciesCode]
                      ? 'species-search-option-image'
                      : 'species-search-option-image species-search-option-image--placeholder'}
                    src={speciesImages[species.speciesCode]?.imageUrl ?? '/favicon.png'}
                    alt=""
                    loading="lazy"
                  />
                  <span className="species-search-option-copy">
                    <span>{species.comName}</span>
                    <i>{species.sciName}</i>
                    {(speciesImages[species.speciesCode]?.attribution
                      || speciesImages[species.speciesCode]?.licenseCode) && (
                      <small>
                        Photo: {[
                          speciesImages[species.speciesCode].attribution,
                          speciesImages[species.speciesCode].licenseCode,
                        ].filter(Boolean).join(' · ')}
                      </small>
                    )}
                  </span>
                </button>
              ))}
            </div>
          )}
          {speciesImageError && (
            <p className="species-search-error" role="status">
              Could not load suggestion photos: {speciesImageError}
            </p>
          )}
          {!isLoadingSpeciesOptions && !speciesSearchError && speciesQuery.trim().length >= 2
            && !selectedSpecies && speciesOptions.length === 0 && (
              <p className="species-search-message">No matching species found.</p>
            )}
          {trip.destinations.length === 0 && (
            <p className="species-search-message">Add a destination before searching for hotspots.</p>
          )}
        </form>
      </section>

      <section className="destination-section" aria-label="Destinations">
        <div className="destination-section-heading">
          <div className="section-heading">
            <h2>Destinations</h2>
            <span>{trip.destinations.length}</span>
          </div>
          <button
            className="primary-button"
            type="button"
            onClick={() => setIsModalOpen(true)}
          >
            + Add destination
          </button>
        </div>

        <div className="destination-list">
          {trip.destinations.map((destination, index) => (
            <Link
              key={destination.id}
              to={`/trips/${trip.id}/destinations/${destinationId(destination)}`}
              className="destination-row"
            >
              <span className="destination-index">{String(index + 1).padStart(2, '0')}</span>
              <span className="destination-name">{destination.name}</span>
              <span className="destination-arrow" aria-hidden="true">→</span>
            </Link>
          ))}
        </div>
      </section>

      {isModalOpen && (
        <div className="modal-backdrop" onMouseDown={closeModal}>
          <section
            className="destination-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="add-destination-title"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div className="modal-heading">
              <div>
                <p className="modal-eyebrow">New destination</p>
                <h2 id="add-destination-title">Add a destination</h2>
              </div>
              <button
                className="modal-close"
                type="button"
                aria-label="Close"
                onClick={closeModal}
              >
                ×
              </button>
            </div>

            <form className="destination-form" onSubmit={addDestinationHandler}>
              <label htmlFor="destination-name">
                Destination name
                <input
                  id="destination-name"
                  name="destinationName"
                  value={destinationName}
                  onChange={(event) => {
                    setDestinationName(event.target.value)
                    setSelectedDestination(null)
                  }}
                  placeholder="e.g. Rome"
                  required
                  autoFocus
                />
              </label>

              <div className="destination-search-results">
                {searchResults.map((destination) => (
                  <button
                    key={destination.id}
                    type="button"
                    className={
                      selectedDestination?.id === destination.id
                        ? 'destination-search-result destination-search-result-selected'
                        : 'destination-search-result'
                    }
                    onClick={() => {
                      setSelectedDestination(destination)
                      setDestinationName(destination.name)
                    }}
                  >
                    <span className="destination-search-result-name">{destination.name}</span>
                    {destination.country && (
                      <span className="destination-search-result-country">{destination.country}</span>
                    )}
                  </button>
                ))}
              </div>

              {destinationError && <p role="alert">{destinationError}</p>}

              <div className="form-actions">
                <button
                  className="secondary-button"
                  type="button"
                  onClick={closeModal}
                  disabled={isAddingDestination}
                >
                  Cancel
                </button>
                <button
                  className="primary-button"
                  type="submit"
                  disabled={!selectedDestination || isAddingDestination}
                >
                  {isAddingDestination ? 'Adding...' : 'Add destination'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </Page>
  )
}

export default TripPage
