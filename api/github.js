const { verifyFirebaseUser } = require('./_firebase-auth.js')
const { fetchExternalImage, sanitizeImageName } = require('./_external-images.cjs')

const REPOSITORY = 'ryaben/the-micronational-directory'
const JSON_FILES = new Set(['public/micronations.json', 'public/organizations.json'])
// GitHub rejects issue bodies over 65536 characters; keep a small margin.
const MAX_ISSUE_BODY_LENGTH = 65000

function reply(res, status, payload) {
  return res.status(status).json(payload)
}

async function github(path, method = 'GET', body) {
  const response = await fetch(`https://api.github.com/repos/${REPOSITORY}/${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${process.env.GITHUB_WORKFLOW_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(body ? { 'Content-Type': 'application/json' } : {})
    },
    ...(body ? { body: JSON.stringify(body) } : {})
  })
  const text = await response.text()
  let result = {}
  try { result = text ? JSON.parse(text) : {} } catch { result = { message: text || response.statusText } }
  if (!response.ok) return { status: response.status, data: result }
  return { status: response.status, data: result }
}

function validIssueNumber(value) {
  const number = Number(value)
  if (!Number.isSafeInteger(number) || number < 1) throw new Error('Invalid issue number.')
  return number
}

function validFilePath(value) {
  if (JSON_FILES.has(value)) return value
  // Existing submissions can use the entry name as the uploaded image name,
  // which may contain spaces. Keep the allowlist limited to one safe filename.
  // Submitted media names may include ordinary punctuation (for example,
  // ampersands in micronation names). Keep the path to one filename and
  // explicitly exclude separators so it cannot escape the allowed folders.
  if (/^public\/images\/(?:flags|logos)\/[\p{L}\p{N}._'&(), -]+\.(?:png|jpe?g|webp|gif|avif|svg)$/iu.test(String(value))) return value
  throw new Error('This repository file path is not allowed.')
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return reply(res, 405, { error: 'Method not allowed.' })
  }
  try {
    if (!process.env.GITHUB_WORKFLOW_TOKEN) return reply(res, 503, { error: 'Configure the server-only GITHUB_WORKFLOW_TOKEN.' })
    const user = await verifyFirebaseUser(req)
    if (!user) return reply(res, 401, { error: 'A verified Firebase session is required.' })
    const input = req.body || {}
    const { action } = input
    const needsModerator = !['createIssue', 'fetchIssues', 'updateOwnIssue'].includes(action)
    if (needsModerator && !user.isModerator) return reply(res, 403, { error: 'Moderator access required.' })

    if (action === 'createIssue') {
      const { entryData, entryType, options = {} } = input
      if (!entryData || !['micronation', 'organization'].includes(entryType)) throw new Error('Invalid submission data.')
      if (!user.isModerator && entryType === 'micronation') {
        delete entryData.flagEnhanced
        delete entryData.flagEnhancedFile
      }
      const { createGitHubIssueWithCredentials } = await import('../src/utils/githubIssueService.mjs')
      const issue = await createGitHubIssueWithCredentials(entryData, entryType, options, {
        token: process.env.GITHUB_WORKFLOW_TOKEN,
        repoOwner: 'ryaben',
        repoName: 'the-micronational-directory'
      })
      return reply(res, 200, issue)
    }

    let result
    switch (action) {
      case 'fetchIssues': {
        const issues = []
        for (let page = 1; page <= 10; page += 1) {
          const response = await github(`issues?state=open&per_page=100&page=${page}`)
          if (response.status >= 400) return reply(res, response.status, response.data)
          if (!Array.isArray(response.data)) break
          issues.push(...response.data.filter(issue => !issue.pull_request))
          if (response.data.length < 100) break
        }
        const labels = Array.isArray(input.labels) ? input.labels : input.labels ? [input.labels] : []
        return reply(res, 200, labels.length ? issues.filter(issue => issue.labels?.some(label => labels.includes(label.name))) : issues)
      }
      case 'addIssueLabel': {
        const label = String(input.label || '')
        if (!['approved', 'rejected'].includes(label)) throw new Error('Invalid moderation label.')
        result = await github(`issues/${validIssueNumber(input.issueNumber)}/labels`, 'POST', { labels: [label] })
        break
      }
      case 'closeIssue':
        result = await github(`issues/${validIssueNumber(input.issueNumber)}`, 'PATCH', { state: 'closed' })
        break
      case 'addIssueComment':
        if (typeof input.comment !== 'string' || input.comment.length > 10000) throw new Error('Invalid issue comment.')
        result = await github(`issues/${validIssueNumber(input.issueNumber)}/comments`, 'POST', { body: input.comment })
        break
      case 'sendModerationEmail': {
        const idToken = (req.headers.authorization || '').match(/^Bearer\s+(.+)$/i)?.[1]
        const { sendModerationEmail } = require('./_moderation-email.js')
        const emailResult = await sendModerationEmail({
          issueNumber: validIssueNumber(input.issueNumber),
          emailType: input.emailType,
          idToken,
          user,
          github
        })
        return reply(res, 200, emailResult)
      }
      case 'updateIssue':
        if (typeof input.title !== 'string' || typeof input.body !== 'string' || input.body.length > MAX_ISSUE_BODY_LENGTH) {
          throw new Error(`Invalid issue update (body length: ${typeof input.body === 'string' ? input.body.length : 'n/a'}).`)
        }
        result = await github(`issues/${validIssueNumber(input.issueNumber)}`, 'PATCH', { title: input.title, body: input.body })
        break
      case 'updateOwnIssue': {
        if (typeof input.title !== 'string' || typeof input.body !== 'string' || input.body.length > MAX_ISSUE_BODY_LENGTH) {
          throw new Error(`Invalid issue update (body length: ${typeof input.body === 'string' ? input.body.length : 'n/a'}).`)
        }
        const issueNumber = validIssueNumber(input.issueNumber)
        const current = await github(`issues/${issueNumber}`)
        if (current.status >= 400) return reply(res, current.status, current.data)
        const labels = (current.data.labels || []).map(label => label.name.toLowerCase())
        let submittedEntry
        let proposedEntry
        try {
          const json = current.data.body?.match(/```json\s*\r?\n([\s\S]*?)\r?\n```/i)?.[1]
          submittedEntry = json ? JSON.parse(json) : null
        } catch { submittedEntry = null }
        try {
          const json = input.body.match(/```json\s*\r?\n([\s\S]*?)\r?\n```/i)?.[1]
          proposedEntry = json ? JSON.parse(json) : null
        } catch { proposedEntry = null }
        const isOwnSubmission = author => typeof author === 'string'
          ? author === user.uid || author.trim().toLowerCase() === user.email
          : String(author?.uid || '').length > 0
            ? author.uid === user.uid
            : String(author?.email || '').toLowerCase() === user.email
        if (current.data.state !== 'open' || labels.some(label => ['approved', 'rejected'].includes(label)) ||
            !labels.some(label => ['new-entry', 'edit-entry', 'review-required'].includes(label)) ||
            !isOwnSubmission(submittedEntry?.author) || !isOwnSubmission(proposedEntry?.author)) {
          return reply(res, 403, { error: 'Only the author can edit their own open pending submission.' })
        }
        result = await github(`issues/${issueNumber}`, 'PATCH', { title: input.title, body: input.body })
        break
      }
      case 'getRepoFile':
        result = await github(`contents/${validFilePath(input.path)}`)
        break
      case 'getRepoBlob':
        if (!/^[a-f0-9]{40}$/i.test(String(input.sha))) throw new Error('Invalid repository blob SHA.')
        result = await github(`git/blobs/${input.sha}`)
        break
      case 'updateRepoFile': {
        const path = validFilePath(input.path)
        if (typeof input.content !== 'string' || input.content.length > 8_000_000 || !/^[a-f0-9]{40}$/i.test(String(input.sha))) throw new Error('Invalid repository file update.')
        result = await github(`contents/${path}`, 'PUT', {
          message: String(input.commitMessage || '').slice(0, 200),
          content: Buffer.from(input.content, 'utf8').toString('base64'),
          sha: input.sha
        })
        break
      }
      case 'createRepoFile': {
        const path = validFilePath(input.path)
        if (!/^public\/images\/(?:flags|logos)\//.test(path) || typeof input.content !== 'string' || input.content.length > 200_000) throw new Error('Invalid media file creation request.')
        result = await github(`contents/${path}`, 'PUT', {
          message: String(input.commitMessage || '').slice(0, 200),
          content: input.content
        })
        break
      }
      case 'importExternalImage': {
        const assetType = input.entryType === 'organization' ? 'logos' : input.entryType === 'micronation' ? 'flags' : ''
        if (!assetType) throw new Error('Invalid entry type for image import.')
        const { buffer, extension } = await fetchExternalImage(input.url)
        const namePart = sanitizeImageName(input.name)
        const uniquePart = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
        const path = `public/images/${assetType}/${namePart}-${uniquePart}.${extension}`
        result = await github(`contents/${path}`, 'PUT', {
          message: `Import ${assetType === 'flags' ? 'micronation flag' : 'organization logo'}: ${namePart}`.slice(0, 200),
          content: buffer.toString('base64')
        })
        if (result.status >= 400) return reply(res, result.status, result.data)
        return reply(res, 200, { path })
      }
      default:
        return reply(res, 400, { error: 'Unknown GitHub operation.' })
    }
    return reply(res, result.status >= 400 ? result.status : 200, result.data)
  } catch (error) {
    return reply(res, error.statusCode || 400, { error: error.message || 'GitHub operation failed.' })
  }
}

module.exports.config = { maxDuration: 60 }
