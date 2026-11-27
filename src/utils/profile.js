import { PROFILE_RANKS } from '../constants/profile.js'

export function getProfileRank(creationCount) {
  return (
    PROFILE_RANKS.find((rank) => creationCount <= rank.maxCreations) ||
    PROFILE_RANKS[PROFILE_RANKS.length - 1]
  )
}
