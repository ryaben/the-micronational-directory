import { projectCurrentStage } from './entryCurrentStage.js'

export function publishedFieldChanged(submittedEntry, publishedEntry, field) {
  if (!publishedEntry) return false
  const read = (entry) => {
    if (field === 'name.alt') return entry.name?.alt || []
    if (field.startsWith('name.'))
      return field
        .split('.')
        .slice(1)
        .reduce((value, key) => value?.[key], entry.name)
    return entry[field]
  }
  const normalize = (value) => {
    if (Array.isArray(value)) return JSON.stringify(value.map(normalize))
    if (value && typeof value === 'object') {
      if ('_seconds' in value || 'seconds' in value)
        return String(value._seconds ?? value.seconds)
      return JSON.stringify(
        Object.fromEntries(
          Object.keys(value)
            .sort()
            .map((key) => [key, normalize(value[key])])
        )
      )
    }
    return String(value ?? '').trim()
  }
  // Issue payloads store editable fields inside the current historical stage
  // snapshot; project it so raw submissions and published entries share one
  // shape. convertIssueToEntry adds fallbacks (including the issue creation
  // date) that are not submitted edits.
  const submitted = projectCurrentStage(submittedEntry || {})
  const published = projectCurrentStage(publishedEntry)
  return normalize(read(submitted)) !== normalize(read(published))
}
