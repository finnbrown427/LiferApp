import {
  hotspotsNearDestination,
  type DestinationHotspot,
} from '../data/ebird'
import { haversineDistanceKm } from '../utils/geography'

const MIN_DISTANCE = 10
export const DESTINATION_HOTSPOT_CANDIDATE_LIMIT = 20

export { haversineDistanceKm as hotspotDistanceHelper }

// gets list of nearby hotspots from ebird data layer
// then does/will do filtering/sorting operations on it before providing hotspots to the destination page
export async function loadDestinationHotspots(
  lat: number,
  lng: number,
): Promise<DestinationHotspot[]> {
  const hotspots = await hotspotsNearDestination(lat, lng)

  const distanceFilteredHotspots: DestinationHotspot[] = []

  // Distance filtering: filters out a hotspot if there is a better one within MIN_DISTANCE
  for (let i = 0; i < hotspots.length; i++) {
    let tooCloseFlag = false
    for (let j = 0; j < distanceFilteredHotspots.length; j++) {
      const distance = haversineDistanceKm(distanceFilteredHotspots[j], hotspots[i])
      if (distance < MIN_DISTANCE) {
        tooCloseFlag = true
      }
    }
    if (!tooCloseFlag) {
      distanceFilteredHotspots.push(hotspots[i])
    }
  }

  return distanceFilteredHotspots.slice(0, DESTINATION_HOTSPOT_CANDIDATE_LIMIT)
}
