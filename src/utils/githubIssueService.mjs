import { currentStageRecord, dedupeHistoricalProjectPrimaryLineage, projectCurrentStage, removeProjectedStageFields } from './entryCurrentStage.js'

const ID_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'

function createId() {
  let id = ''
  const values = new Uint8Array(32)
  while (id.length < 20) {
    crypto.getRandomValues(values)
    for (const value of values) {
      if (value < 248) id += ID_ALPHABET[value % 62]
      if (id.length === 20) break
    }
  }
  return id
}

function authorId(author) {
  if (typeof author === 'string') return author
  return author?.uid || author?.id || ''
}

function formatEntryForJSON(entryData, entryType, options = {}) {
  if (entryData.limited === true || options.limited === true) {
    const isMicronation = entryType === 'micronation'
    const imageField = isMicronation ? 'flag' : 'logo'
    const imageFile = isMicronation ? entryData.flagFile : entryData.logoFile
    const submittedName = typeof entryData.name === 'string' ? { main: entryData.name } : entryData.name || {}
    const formatted = {
      id: entryData.id || entryData.directoryId || createId(),
      name: {
        main: submittedName.main || 'Unnamed',
        ...(isMicronation && submittedName.title ? { title: submittedName.title } : {})
      },
      limited: true,
      texts: (Array.isArray(entryData.texts) ? entryData.texts : [])
        .filter((item) => item && typeof item.content === 'string' && typeof item.source === 'string')
        .map(({ content, source }) => ({ content, source })),
      author: authorId(entryData.author),
      uncertain: [],
      creationDate: { _seconds: Math.floor(Date.now() / 1000) }
    }

    formatted[imageField] = imageFile?.name
      ? `/images/${isMicronation ? 'flags' : 'logos'}/${imageFile.name}`
      : entryData[imageField] || ''
    return formatted
  }

  const historicalProject = entryData.historicalProject
  const currentView = projectCurrentStage(entryData)
  const formatted = {
    ...removeProjectedStageFields(entryData),
    id: entryData.id || entryData.directoryId || createId(),
    author: authorId(entryData.author)
  }
  for (const field of ['periods', 'flagFile', 'flagEnhancedFile', 'logoFile', 'logoEnhancedFile', 'aiReview']) delete formatted[field]
  if (Array.isArray(entryData.editHistory)) {
    formatted.editHistory = entryData.editHistory.map((edit) => ({ ...edit, author: authorId(edit.author) }))
  }
  const currentStage = currentStageRecord(formatted)
  if (currentStage?.period) {
    const imageField = entryType === 'micronation' ? 'flag' : 'logo'
    const imageFile = entryType === 'micronation' ? entryData.flagFile : entryData.logoFile
    if (imageFile?.name) currentStage.period[imageField] = `/images/${entryType === 'micronation' ? 'flags' : 'logos'}/${imageFile.name}`
    else if (currentView[imageField]) currentStage.period[imageField] = currentView[imageField]
    const enhancedField = entryType === 'micronation' ? 'flagEnhanced' : 'logoEnhanced'
    const enhancedFile = entryType === 'micronation' ? entryData.flagEnhancedFile : entryData.logoEnhancedFile
    if (enhancedFile?.name) currentStage.period[enhancedField] = `/images/${entryType === 'micronation' ? 'flags' : 'logos'}/${enhancedFile.name}`
    else if (currentView[enhancedField]) currentStage.period[enhancedField] = currentView[enhancedField]
  }

  if (historicalProject?.version === 1 && Array.isArray(historicalProject.entries)) {
    formatted.historicalProject = dedupeHistoricalProjectPrimaryLineage({
      version: 1,
      primaryEntryId: historicalProject.primaryEntryId || formatted.id,
      entries: historicalProject.entries.map((projectEntry) =>
        formatEntryForJSON(projectEntry, entryType, {})
      )
    })
  }

  formatted.creationDate = { _seconds: Math.floor(Date.now() / 1000) }
  return formatted
}

function sourceResearchSection(sourceResearch) {
  if (!sourceResearch) return ''
  const evidence = Array.isArray(sourceResearch.evidence) ? sourceResearch.evidence : []
  const lines = evidence.map((item) => {
    let source = ''
    try {
      const url = new URL(item.sourceUrl)
      if (['http:', 'https:'].includes(url.protocol)) source = ` ([source](<${url.toString()}>))`
    } catch { /* invalid source URL */ }
    const excerpt = String(item.excerpt || '').replace(/@/g, '@\u200b').replace(/[`*_{}[\]()#+\-.!|>\\]/g, '\\$&').replace(/[\r\n]+/g, ' ').slice(0, 320)
    const field = String(item.field || 'field').replace(/[\r\n]/g, ' ').slice(0, 100)
    return `- **${field} — ${item.status === 'supported' ? 'supported' : 'uncertain'}:** ${excerpt}${source}`
  }).join('\n') || '- No field-level citations were returned; review every proposed value manually.'
  const sourceName = String(sourceResearch.sourceName || 'local source index').replace(/@/g, '@\u200b').replace(/[\r\n]/g, ' ').slice(0, 200)
  return `\n### Source Research (AI-generated; review required)\nResearch source: **${sourceName}**. This draft is unapproved. Verify each value, citation, duplicate, activity, and eligibility before moderation.\n\n### Field Evidence\n${lines}\n\nThe source research process did not approve this entry or edit public JSON files.\n`
}

export async function createGitHubIssueWithCredentials(entryData, entryType, options = {}, credentials = {}) {
  const { token, repoOwner, repoName } = credentials
  if (!token || !repoOwner || !repoName) throw new Error('GitHub credentials not configured')
  const fileData = entryData.flagFile || entryData.logoFile
  const folder = entryType === 'micronation' ? 'flags' : 'logos'
  const formattedData = formatEntryForJSON(entryData, entryType, options)
  if (options.editTargetId && entryData.creationDate) formattedData.creationDate = entryData.creationDate
  const mainName = projectCurrentStage(entryData).name?.main || entryData.name?.main || entryData.name || 'Unnamed'
  const isEdit = !!options.editTargetId
  const title = `${isEdit ? 'Edit' : 'New'} ${entryType} submission: ${mainName}`
  if (isEdit) {
    formattedData.editTargetId = options.editTargetId
    const editedAt = new Date()
    const editHistory = Array.isArray(formattedData.editHistory) ? [...formattedData.editHistory] : []
    editHistory.push({
      author: authorId(entryData.author),
      date: { _seconds: Math.floor(editedAt.getTime() / 1000) }
    })
    formattedData.editHistory = editHistory
  }

  let base64Content = ''
  if (fileData?.data) {
    base64Content = fileData.data.includes(',') ? fileData.data.split(',')[1] : fileData.data
    if (base64Content.length > 50000) throw new Error('The attached image is too large. Please upload a smaller image (maximum ~35 KB).')
  }

  const submissionSummary = formattedData.limited
    ? 'This limited submission contains supported information with its source URLs.'
    : formattedData.historicalProject?.entries?.length > 1
      ? `This historical project contains ${formattedData.historicalProject.entries.length} related entries. They must be reviewed and published together.`
    : `${isEdit ? `A proposed edit for directory entry ${options.editTargetId} is pending approval.` : `A new ${entryType} submission is pending approval.`} Fields listed in the "uncertain" array have uncertain values or lack precise confirmation.`
  let bodySuffix = ''
  if (fileData && base64Content) {
    bodySuffix += `\n### Media File Metadata\n- **File Name:** \`${fileData.name}\`\n- **Target Path:** \`public/images/${folder}/${fileData.name}\`\n\n### Media File Base64\n\`\`\`base64\n${base64Content}\n\`\`\`\n`
  }
  const enhancedFile = entryData.flagEnhancedFile
  if (enhancedFile?.data) {
    const enhancedBase64 = enhancedFile.data.includes(',') ? enhancedFile.data.split(',')[1] : enhancedFile.data
    if (enhancedBase64.length > 50000) throw new Error('The enhanced flag image is too large. Please upload a smaller image (maximum ~35 KB).')
    bodySuffix += `\n### Enhanced Media File Metadata\n- **File Name:** \`${enhancedFile.name}\`\n- **Target Path:** \`public/images/flags/${enhancedFile.name}\`\n\n### Enhanced Media File Base64\n\`\`\`base64\n${enhancedBase64}\n\`\`\`\n`
  }
  if (entryData.aiReview) {
    bodySuffix += `\n### AI preliminary review (not a final moderation decision)\n- **Triage:** ${entryData.aiReview.verdict || 'needs_review'}\n- **Summary:** ${entryData.aiReview.summary || 'No summary provided.'}\n\n${(entryData.aiReview.checks || []).map((check) => `- **${check.status || 'uncertain'} — ${check.criterion || 'Criterion'}:** ${check.reason || ''}`).join('\n')}\n\n<!-- AI_REVIEW_JSON\n${JSON.stringify(entryData.aiReview)}\n-->\n`
  }
  bodySuffix += sourceResearchSection(options.sourceResearch)
  bodySuffix += `\n---\n### ⚙️ Approval Instructions\nAdd the label **\`approved\`** or close this issue with the **\`approved\`** label applied to automatically commit the image and update the JSON file.\n`

  // GitHub rejects issue bodies over 65536 characters. Pretty-printing keeps
  // the JSON reviewable, but large historical projects can exceed the limit —
  // fall back to compact JSON when the pretty body is too long.
  const bodyHeader = `## ${isEdit ? 'Edit' : 'New'} ${entryType.charAt(0).toUpperCase() + entryType.slice(1)} Submission\n\n${submissionSummary}\n\n### Entry Data\n\n`
  const escapeJson = (value) => value.replace(/`/g, '\\u0060')
  const wrapJson = (serialized) => `\`\`\`json\n${serialized}\n\`\`\`\n`
  let body = bodyHeader + wrapJson(escapeJson(JSON.stringify(formattedData, null, 2))) + bodySuffix
  if (body.length > 64000) {
    body = bodyHeader + wrapJson(escapeJson(JSON.stringify(formattedData))) + bodySuffix
  }

  let response
  try {
    response = await fetch(`https://api.github.com/repos/${repoOwner}/${repoName}/issues`, {
      method: 'POST',
      headers: {
        Authorization: `token ${token}`,
        Accept: 'application/vnd.github.v3+json',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        title,
        body,
        labels: [entryType, isEdit ? 'edit-entry' : 'new-entry', 'review-required']
      })
    })
  } catch (error) {
    throw new Error(`GitHub issue creation request failed: ${error.cause?.code || error.message}`)
  }
  const result = await response.json()
  if (!response.ok) throw new Error(`GitHub API error: ${result.message || response.statusText}`)
  return result
}
