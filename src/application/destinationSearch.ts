import { useEffect, useState } from 'react'
import type { Destination } from '../data/destination'

type GeocodingResult = {
  id: number
  name: string
  country?: string
  latitude: number
  longitude: number
}

type GeocodingResponse = {
  results?: GeocodingResult[]
}

export function useDestinationSearch(query: string): Destination[] {
  const [results, setResults] = useState<Destination[]>([])

  useEffect(() => {
    if (query.trim().length < 2) {
      setResults([])
      return
    }

    const controller = new AbortController()
    const timeout = setTimeout(async () => {
      try {
        const response = await fetch(
          `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=5`,
          { signal: controller.signal },
        )
        const data = await response.json() as GeocodingResponse
        setResults((data.results ?? [])
          .filter((result) => Number.isFinite(result.latitude) && Number.isFinite(result.longitude))
          .map((result) => ({
            id: result.id,
            name: result.name,
            country: result.country,
            lat: result.latitude,
            lng: result.longitude,
          })))
      } catch (error: unknown) {
        if (!(error instanceof Error) || error.name !== 'AbortError') {
          setResults([])
        }
      }
    }, 300)

    return () => {
      clearTimeout(timeout)
      controller.abort()
    }
  }, [query])

  return results
}
