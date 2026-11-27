import { GPS_COORDINATE_BOUNDS } from '../constants/geography.js'

export function hasMapCoordinates(latitude, longitude) {
  const { latitude: latitudeBounds, longitude: longitudeBounds } = GPS_COORDINATE_BOUNDS
  return (
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= latitudeBounds.min &&
    latitude <= latitudeBounds.max &&
    longitude >= longitudeBounds.min &&
    longitude <= longitudeBounds.max &&
    (latitude !== 0 || longitude !== 0)
  )
}
