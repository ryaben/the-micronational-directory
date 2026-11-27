import { computed } from 'vue'
import store from '../store'

export function useDirectoryData() {
  const micronationsDirectory = computed(() => store.getters.micronations)
  const organizationsDirectory = computed(() => store.getters.organizations)
  const user = computed(() => store.getters.user)

  return {
    micronationsDirectory,
    directoryCountsLoaded: computed(() => store.getters.micronationsLoaded && store.getters.organizationsLoaded),
    visibleMicronations: computed(() => micronationsDirectory.value.filter(
      (entry) => entry.searchDisplay && entry.filterDisplay
    )),
    supranationalMicronations: computed(() => micronationsDirectory.value.filter((entry) => entry.supranational)),
    micronationsApprovedDirectory: micronationsDirectory,
    physicalMicronationsDirectory: computed(() => store.getters.physicalMicronations),
    organizationsDirectory,
    visibleOrganizations: computed(() => organizationsDirectory.value.filter(
      (entry) => entry.searchDisplay && entry.filterDisplay
    )),
    organizationsModerationDirectory: computed(() => []),
    organizationsApprovedDirectory: organizationsDirectory,
    userIsModerator: computed(() => user.value?.isModerator === true),
    user
  }
}
