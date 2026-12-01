import type { Destination } from "./destination"
import { hotspotsForSpecies, type RankedHotspot } from "./ebird"

export type Trip = {
  id: string
  userId: string
  name: string
  destinations: Destination[]
}

export type DestinationSpeciesSearchResult =
  | {
      destinationId: string
      destinationName: string
      status: 'success'
      hotspots: RankedHotspot[] // [] means no recent matches
    }
  | {
      destinationId: string
      destinationName: string
      status: 'error'
      error: string
    }

export function destinationId(destination: Destination) {
  return String(destination.id)
}

export async function buildSpeciesSearchSuggestions(
  speciesCode: string,
  trip: Trip,
): Promise<DestinationSpeciesSearchResult[]> {
  const results: DestinationSpeciesSearchResult[] = []

  for (const destination of trip.destinations) {
    try {
      const hotspots = await hotspotsForSpecies(destination.lat, destination.lng, speciesCode)
      results.push({
        destinationId: destinationId(destination),
        destinationName: destination.name,
        status: 'success',
        hotspots,
      })
    } catch (error) {
      results.push({
        destinationId: destinationId(destination),
        destinationName: destination.name,
        status: 'error',
        error: error instanceof Error ? error.message : 'Could not load hotspots'
      })
    }
  }
  return results
}