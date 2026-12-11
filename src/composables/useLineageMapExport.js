import { computed, ref } from 'vue'
import { notify } from '@kyvg/vue3-notification'
import { translate } from '../i18n.js'
import { createLineageMapImage } from '../utils/lineageMapExport.js'
import { downloadLineageSnapshot } from '../utils/lineageSnapshot.js'
import { branchFileSlug } from './useLineageStageEditing.js'

// Map export actions: the downloadable lineage snapshot (nodes + links JSON)
// and the PNG render of the canvas. Export filenames compose every terminal
// branch's current stage name.
export function useLineageMapExport({
  allNodes,
  currentNode,
  props,
  graph,
  viewport,
  world,
  mapNodes
}) {
  // Each terminal node is the current stage of a historical branch; exports
  // produce one file per branch, named after that stage's name.main.
  const branchExportTargets = computed(() => {
    const targets = []
    const seen = new Set()
    for (const node of allNodes.value) {
      if (!node.current) continue
      const id = String(node.lineageId)
      if (seen.has(id)) continue
      seen.add(id)
      targets.push(node)
    }
    targets.sort((a, b) =>
      String(a.lineageId) === String(props.currentStageId)
        ? -1
        : String(b.lineageId) === String(props.currentStageId)
          ? 1
          : 0
    )
    if (!targets.length) targets.push(currentNode.value)
    return targets
  })

  // One export per map: the filename composes every branch's current stage
  // name.main, hyphen-separated (main branch first).
  const exportFileSlug = computed(
    () => branchExportTargets.value.map((target) => branchFileSlug(target.nameMain)).join('-') || 'map'
  )

  function downloadMap() {
    const currentId = String(props.currentStageId)
    const stageDraft = props.currentStage || {}
    const nodes = graph.value.nodes.map((node) => ({ ...node }))
    const currentIndex = nodes.findIndex((node) => String(node.lineageId) === currentId)
    const existingCurrent = currentIndex >= 0 ? nodes[currentIndex] : null
    // The current stage's editable data lives in the form draft (props), not in
    // the graph nodes. When the current stage is an occurrence, that data
    // belongs to the occurrence's owner stage — the occurrence node itself only
    // carries its own dates/memberships/constituentOf.
    const ownerId = existingCurrent?.occurrence
      ? String(existingCurrent.occurrenceStageId || currentId)
      : currentId
    const ownerIndex = nodes.findIndex((node) => String(node.lineageId) === ownerId)
    const existingOwner = ownerIndex >= 0 ? nodes[ownerIndex] : null
    const mergedOwner = existingCurrent?.occurrence
      ? {
          // Mirrors buildHistoricalLineagePayload: for an occurrence-current the
          // owner stage keeps its own date range; only identity data overlays.
          ...(existingOwner || {}),
          ...stageDraft,
          lineageId: ownerId,
          id: ownerId,
          from: existingOwner?.from ?? existingOwner?.foundationDate ?? stageDraft.from ?? props.currentDate ?? null,
          to: existingOwner?.to ?? existingOwner?.dissolutionDate ?? stageDraft.to ?? null,
          nameMain: props.currentName || stageDraft.nameMain || existingOwner?.nameMain || '',
          nameTitle: props.currentTitle ?? stageDraft.nameTitle ?? existingOwner?.nameTitle ?? '',
          flagUrl: props.currentImage || stageDraft.flagUrl || existingOwner?.flagUrl || ''
        }
      : {
          ...(existingOwner || {}),
          ...stageDraft,
          lineageId: ownerId,
          id: ownerId,
          current: true,
          nameMain: props.currentName || stageDraft.nameMain || existingOwner?.nameMain || '',
          nameTitle: props.currentTitle ?? stageDraft.nameTitle ?? existingOwner?.nameTitle ?? '',
          from: stageDraft.from ?? props.currentDate ?? existingOwner?.from ?? null,
          // The current entity's dissolution is authoritative — never fall back
          // to a previous stage's end date or the range inverts.
          to: stageDraft.to !== undefined ? stageDraft.to : existingOwner?.to ?? null,
          flagUrl: props.currentImage || stageDraft.flagUrl || existingOwner?.flagUrl || ''
        }
    if (ownerIndex >= 0) nodes[ownerIndex] = mergedOwner
    else nodes.push(mergedOwner)
    if (existingCurrent?.occurrence) {
      nodes[currentIndex] = {
        ...existingCurrent,
        nameMain: props.currentName || existingCurrent.nameMain || '',
        nameTitle: props.currentTitle ?? existingCurrent.nameTitle ?? '',
        flagUrl: props.currentImage || existingCurrent.flagUrl || ''
      }
    }
    const snapshot = {
      version: 1,
      entryType: props.entryType,
      currentStageId: currentId,
      currentStage: {
        ...stageDraft,
        nameMain: props.currentName || stageDraft.nameMain || '',
        nameTitle: props.currentTitle ?? stageDraft.nameTitle ?? '',
        from: stageDraft.from ?? props.currentDate ?? null,
        to: stageDraft.to ?? null,
        flagUrl: props.currentImage || stageDraft.flagUrl || ''
      },
      nodes,
      links: graph.value.links
    }
    downloadLineageSnapshot(snapshot, `lineage-data_${exportFileSlug.value}.txt`)
  }

  const exportingImage = ref(false)
  const canExportCanvas = computed(() => Boolean(world.value) && mapNodes.value.length > 0)

  async function exportCanvasImage() {
    if (!canExportCanvas.value || exportingImage.value) return
    exportingImage.value = true
    try {
      const { saveAs } = await import('file-saver')
      const blob = await createLineageMapImage(viewport.value)
      saveAs(blob, `historical-lineage_${exportFileSlug.value}.png`)
      notify({
        title: translate('entryForm.periods.exportImageSuccess'),
        text: translate('entryForm.periods.exportImageSuccessText'),
        type: 'success'
      })
    } catch (error) {
      console.error('Could not export the historical lineage map:', error)
      notify({
        title: translate('entryForm.periods.exportImageFailed'),
        text: translate('entryForm.periods.exportImageFailedText'),
        type: 'error'
      })
    } finally {
      exportingImage.value = false
    }
  }

  return {
    branchExportTargets,
    canExportCanvas,
    downloadMap,
    exportCanvasImage,
    exportFileSlug,
    exportingImage
  }
}
