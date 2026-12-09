export function publishedFieldChanged(submittedEntry, publishedEntry, field) {
  if (!publishedEntry) return false
  const read = (entry) => {
    if (field === 'name.alt') return entry.name?.alt || []
    if (field.startsWith('name.'))
      return field
        .split('.')
        .slice(1)
        .reduce((value, key) => value?.[key], entry)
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
  // Compare the raw issue payload when available. convertIssueToEntry adds
  // fallbacks (including the issue creation date) that are not submitted edits.
  const submitted = submittedEntry || {}
  return normalize(read(submitted)) !== normalize(read(publishedEntry))
}
