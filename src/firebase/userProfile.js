import { doc, runTransaction, Timestamp } from 'firebase/firestore'
import { db } from './firestore.js'

export const defaultUserSettings = {
  darkMode: true,
  language: 'english'
}
export const defaultUserFavorites = {
  micronations: [],
  organizations: []
}

export async function ensureUserDocument(user) {
  if (!user?.uid) throw new Error('A signed-in Firebase user is required.')

  const userRef = doc(db, 'users', user.uid)
  const privateUserRef = doc(db, 'usersPrivate', user.uid)
  await runTransaction(db, async transaction => {
    const [publicSnapshot, privateSnapshot] = await Promise.all([
      transaction.get(userRef),
      transaction.get(privateUserRef)
    ])
    const publicData = publicSnapshot.data() || {}
    const privateData = privateSnapshot.data() || {}
    const legacySettings = publicData.settings || {}
    const legacyFavorites = publicData.favorites || {}
    const settings = {
      ...defaultUserSettings,
      ...legacySettings,
      ...(privateData.settings || {})
    }
    const favorites = {
      ...defaultUserFavorites,
      ...legacyFavorites,
      ...(privateData.favorites || {})
    }
    const normalizedFavorites = {
      micronations: Array.isArray(favorites.micronations) ? favorites.micronations : [],
      organizations: Array.isArray(favorites.organizations) ? favorites.organizations : []
    }
    const email = user.email ?? privateData.email ?? publicData.email ?? ''
    const displayName = user.displayName ?? publicData.displayName ?? ''
    const photoURL = user.photoURL ?? publicData.photoURL ?? ''
    const privateNeedsUpdate = !privateSnapshot.exists()
      || privateData.email !== email
      || JSON.stringify(privateData.settings) !== JSON.stringify(settings)
      || JSON.stringify(privateData.favorites) !== JSON.stringify(normalizedFavorites)
    const publicProfile = { displayName, photoURL, isModerator: publicData.isModerator === true }
    if (publicSnapshot.exists()) {
      if (publicData.createdAt != null) publicProfile.createdAt = publicData.createdAt
    } else {
      const authCreationDate = user.metadata?.creationTime ? new Date(user.metadata.creationTime) : null
      if (!authCreationDate || Number.isNaN(authCreationDate.getTime())) {
        throw new Error('Firebase Auth did not provide a valid account creation time.')
      }
      publicProfile.createdAt = Timestamp.fromDate(authCreationDate)
    }
    const publicNeedsUpdate = !publicSnapshot.exists()
      || publicData.displayName !== displayName
      || publicData.photoURL !== photoURL
      || publicData.isModerator !== publicProfile.isModerator
      || ['email', 'settings', 'favorites'].some(field => Object.hasOwn(publicData, field))

    if (privateNeedsUpdate) {
      transaction.set(privateUserRef, {
        email,
        settings,
        favorites: normalizedFavorites
      })
    }

    if (publicNeedsUpdate) transaction.set(userRef, publicProfile)
  })

  return privateUserRef
}
