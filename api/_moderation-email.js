const { createInterface } = require('node:readline')
const { connect } = require('node:tls')
const { randomBytes } = require('node:crypto')

const PROJECT_ID = 'the-micronational-directory'
const EMAIL_PATTERN = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[character]))
}

function firestoreString(document, path) {
  let fields = document?.fields
  for (const part of path) {
    const field = fields?.[part]
    if (!field) return ''
    if (part === path[path.length - 1]) return field.stringValue || ''
    fields = field.mapValue?.fields
  }
  return ''
}

async function readFirestoreDocument(collection, uid, idToken) {
  const url = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/${collection}/${encodeURIComponent(uid)}`
  const response = await fetch(url, { headers: { Authorization: `Bearer ${idToken}` } })
  if (response.status === 404) return null
  if (!response.ok) {
    const error = new Error(`Firestore denied the ${collection} profile lookup (HTTP ${response.status}).`)
    error.statusCode = response.status === 401 || response.status === 403 ? 403 : 502
    throw error
  }
  return response.json()
}

function emailCopy(locale, type, title, authorName, comments) {
  const spanish = locale === 'es'
  const isManual = type === 'manual'
  const isApproved = type === 'approved'
  const copy = spanish
    ? {
        subject: isManual ? 'Comentarios sobre tu contribución' : `Actualización de moderación: entrada ${isApproved ? 'aprobada' : 'rechazada'}`,
        hello: 'Hola',
        intro: isManual
          ? `Revisamos tu entrada <strong>${escapeHtml(title)}</strong> y queremos compartirte los comentarios del equipo de moderación.`
          : `Revisamos tu entrada <strong>${escapeHtml(title)}</strong> y decidimos ${isApproved ? 'aprobarla' : 'rechazarla'}.`,
        comments: 'El equipo de moderación también agregó estos comentarios:',
        noComments: 'No se agregaron comentarios adicionales.',
        footer: 'Si tienes alguna consulta, puedes responder a este correo o revisar los requisitos para agregar una entrada.',
        signoff: 'Saludos,<br><strong>El equipo de The Micronational Directory</strong>'
      }
    : {
        subject: isManual ? 'Comments on your submission' : `Moderation update: submission ${isApproved ? 'approved' : 'rejected'}`,
        hello: 'Hello',
        intro: isManual
          ? `We reviewed your entry <strong>${escapeHtml(title)}</strong> and would like to share the moderation team’s comments.`
          : `We reviewed your entry <strong>${escapeHtml(title)}</strong> and decided to ${isApproved ? 'approve' : 'reject'} it.`,
        comments: 'The moderation team also added these comments:',
        noComments: 'No additional comments were added.',
        footer: 'If you have any questions, reply to this email or review the entry requirements.',
        signoff: 'Best regards,<br><strong>The Micronational Directory team</strong>'
      }

  const commentsHtml = comments.length
    ? `<p>${copy.comments}</p>${comments.map((comment) => `<blockquote style="margin:14px 0;padding:14px 18px;border-left:4px solid #2868c7;background:#ffffff;color:#273449;font-style:italic;line-height:1.6;white-space:pre-wrap;">${escapeHtml(comment)}</blockquote>`).join('')}`
    : `<p style="color:#566174;">${copy.noComments}</p>`
  const greeting = authorName ? `${copy.hello} ${escapeHtml(authorName)},` : `${copy.hello},`
  const logoUrl = 'https://the-micronational-directory.vercel.app/images/brand/plain-logo1.png'
  const html = `<!doctype html>
<html lang="${locale}">
  <head>
    <meta charset="utf-8" />
    <meta name="color-scheme" content="light only" />
    <meta name="supported-color-schemes" content="light" />
    <style>
      :root { color-scheme: light only; supported-color-schemes: light; }
      .brand-header, .brand-header td { background-color: #000000 !important; color: #ffffff !important; }
      @media (prefers-color-scheme: dark) {
        .brand-header, .brand-header td { background-color: #000000 !important; color: #ffffff !important; }
      }
    </style>
  </head>
  <body style="margin:0;padding:28px 12px;background:#f1f4f9;color:#202a3a;font-family:Arial,Helvetica,sans-serif;">
    <main style="max-width:620px;margin:0 auto;border:1px solid #d7deea;border-radius:12px;overflow:hidden;background:#ffffff;">
      <table class="brand-header" role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" bgcolor="#000000" style="width:100%;background-color:#000000 !important;color:#ffffff !important;">
        <tr>
          <td align="left" bgcolor="#000000" style="padding:16px 24px;background-color:#000000 !important;color:#ffffff !important;">
            <table role="presentation" border="0" cellspacing="0" cellpadding="0">
              <tr>
                <td valign="middle" style="padding-right:16px;">
                  <a href="https://micronationaldirectory.com.ar" style="display:block;text-decoration:none;">
                    <img src="${logoUrl}" width="58" height="58" alt="TMD" style="display:block;width:58px;height:58px;border:0;" />
                  </a>
                </td>
                <td valign="middle" style="color:#ffffff;font-family:Arial,Helvetica,sans-serif;font-size:22px;font-weight:bold;">
                  <a href="https://micronationaldirectory.com.ar" style="color:#ffffff !important;text-decoration:none;">The Micronational Directory</a>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
      <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" style="width:100%;">
        <tr><td height="20" style="height:20px;line-height:20px;font-size:1px;">&nbsp;</td></tr>
      </table>
      <section style="padding:0 30px 28px;">
        <p style="margin-top:0;">${greeting}</p>
        <p>${copy.intro}</p>
        ${commentsHtml}
        <p style="margin-top:28px;">${copy.footer}</p>
        <p style="margin:28px 0 0;">${copy.signoff}</p>
      </section>
    </main>
  </body>
</html>`
  return { subject: copy.subject, html }
}

async function sendSmtpEmail({ recipient, subject, html }) {
  const sender = String(process.env.ZOHO_EMAIL || '').trim()
  const password = process.env.ZOHO_APP_PASSWORD
  if (!sender || !password) {
    const error = new Error('Configure ZOHO_EMAIL and ZOHO_APP_PASSWORD in the server environment.')
    error.statusCode = 503
    throw error
  }
  if (!EMAIL_PATTERN.test(sender)) throw new Error('ZOHO_EMAIL is not a valid email address.')

  const socket = connect({ host: 'smtp.zoho.com', port: 465, servername: 'smtp.zoho.com' })
  socket.setTimeout(20000, () => socket.destroy(new Error('SMTP connection timed out.')))
  await new Promise((resolve, reject) => {
    socket.once('secureConnect', resolve)
    socket.once('error', reject)
  })
  const lineReader = createInterface({ input: socket })
  const responseIterator = lineReader[Symbol.asyncIterator]()

  const readResponse = async () => {
    const lines = []
    while (true) {
      const { value, done } = await responseIterator.next()
      if (done) throw new Error('SMTP connection closed unexpectedly.')
      lines.push(value)
      if (/^\d{3} /.test(value)) break
    }
    const code = Number(lines[lines.length - 1].slice(0, 3))
    return { code, message: lines.join('\n') }
  }
  const expect = async (allowedCodes) => {
    const response = await readResponse()
    if (!allowedCodes.includes(response.code)) {
      throw new Error(`SMTP rejected the email (response ${response.code}).`)
    }
    return response
  }
  const command = async (value, allowedCodes) => {
    socket.write(`${value}\r\n`)
    return expect(allowedCodes)
  }

  try {
    await expect([220])
    await command('EHLO micronationaldirectory.com.ar', [250])
    await command('AUTH LOGIN', [334])
    await command(Buffer.from(sender).toString('base64'), [334])
    await command(Buffer.from(password).toString('base64'), [235])
    await command(`MAIL FROM:<${sender}>`, [250])
    await command(`RCPT TO:<${recipient}>`, [250, 251])
    await command('DATA', [354])

    const encodedSubject = `=?UTF-8?B?${Buffer.from(subject, 'utf8').toString('base64')}?=`
    const htmlBase64 = Buffer.from(html, 'utf8').toString('base64').match(/.{1,76}/g).join('\r\n')
    const message = [
      `From: The Micronational Directory <${sender}>`,
      `To: ${recipient}`,
      `Subject: ${encodedSubject}`,
      'MIME-Version: 1.0',
      'Content-Type: text/html; charset=UTF-8',
      'Content-Transfer-Encoding: base64',
      `Message-ID: <${randomBytes(16).toString('hex')}@micronationaldirectory.com.ar>`,
      '',
      htmlBase64,
      '.'
    ].join('\r\n')
    socket.write(`${message}\r\n`)
    await expect([250])
    await command('QUIT', [221])
  } finally {
    lineReader.close()
    socket.end()
  }
}

async function sendModerationEmail({ issueNumber, emailType, idToken, user, github }) {
  if (!user?.isModerator) {
    const error = new Error('Moderator access required.')
    error.statusCode = 403
    throw error
  }
  if (!['approved', 'rejected', 'manual'].includes(emailType)) throw new Error('Invalid moderation email type.')
  if (!Number.isSafeInteger(issueNumber) || issueNumber < 1) throw new Error('Invalid issue number.')

  const issueResponse = await github(`issues/${issueNumber}`)
  if (issueResponse.status >= 400) {
    const error = new Error('Could not load the GitHub issue for the email.')
    error.statusCode = issueResponse.status
    throw error
  }
  const issue = issueResponse.data
  const labels = (issue.labels || []).map((label) => String(label.name || '').toLowerCase())
  if (emailType === 'approved' && !labels.includes('approved')) throw new Error('The issue is not marked approved.')
  if (emailType === 'rejected' && !labels.includes('rejected')) throw new Error('The issue is not marked rejected.')
  if (emailType === 'manual' && (issue.state !== 'open' || labels.some((label) => ['approved', 'rejected'].includes(label)) ||
      !labels.some((label) => ['new-entry', 'edit-entry', 'review-required'].includes(label)))) {
    throw new Error('Manual comments can only be emailed for an open pending entry.')
  }

  const entryMatch = issue.body?.match(/```json\s*\r?\n([\s\S]*?)\r?\n```/i)
  if (!entryMatch) throw new Error('No entry JSON found in the GitHub issue.')
  const entry = JSON.parse(entryMatch[1])
  const author = entry.author && typeof entry.author === 'object' ? entry.author : {}
  const authorUid = typeof entry.author === 'string' ? entry.author : author.uid || author.id || ''
  let recipient = String(author.email || '').trim()
  let authorName = String(author.displayName || author.name || '').trim()
  let authorLanguage = String(author.language || '').toLowerCase()

  if (authorUid) {
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(authorUid)) throw new Error('The issue contains an invalid Firebase author ID.')
    const publicUser = await readFirestoreDocument('users', authorUid, idToken)
    if (emailType !== 'manual' && publicUser?.fields?.isModerator?.booleanValue === true) {
      return { sent: false, skipped: 'moderator-author' }
    }
    const privateUser = await readFirestoreDocument('usersPrivate', authorUid, idToken)
    authorName = firestoreString(publicUser, ['displayName']) || authorName
    recipient = firestoreString(privateUser, ['email']) || recipient
    authorLanguage = firestoreString(privateUser, ['settings', 'language']).toLowerCase() || authorLanguage
  }
  if (!EMAIL_PATTERN.test(recipient)) {
    const error = new Error('No valid email address is available for this author.')
    error.statusCode = 422
    throw error
  }

  const comments = []
  for (let page = 1; ; page += 1) {
    const response = await github(`issues/${issueNumber}/comments?per_page=100&page=${page}`)
    if (response.status >= 400) throw new Error('Could not load GitHub issue comments.')
    const batch = Array.isArray(response.data) ? response.data : []
    comments.push(...batch)
    if (batch.length < 100) break
  }

  const localeMarkerPattern = /<!--\s*TMD_EMAIL_LOCALE:(es|en)\s*-->/i
  const markerLanguage = [...comments].reverse()
    .map((comment) => comment.body?.match(localeMarkerPattern)?.[1]?.toLowerCase())
    .find(Boolean)
  const seen = new Set()
  const emailComments = comments.map((comment) => String(comment.body || '')
    .replace(/<!--\s*TMD_EMAIL_LOCALE:(?:es|en)\s*-->/ig, '').trim())
    .filter(Boolean)
    .filter((body) => {
      const key = body.replace(/\s+/g, ' ').toLowerCase()
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })

  const locale = ['es', 'spanish'].includes(authorLanguage)
    ? 'es'
    : ['en', 'english'].includes(authorLanguage)
      ? 'en'
      : markerLanguage || 'en'
  const title = String(entry.name?.main || issue.title || (locale === 'es' ? 'tu contribución' : 'your submission'))
  const { subject, html } = emailCopy(locale, emailType, title, authorName, emailComments)
  await sendSmtpEmail({ recipient, subject, html })
  return { sent: true }
}

module.exports = { sendModerationEmail }
