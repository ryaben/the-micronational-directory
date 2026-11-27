import { ref } from 'vue'
import { doc, getDoc, updateDoc } from 'firebase/firestore'
import { db } from '../firebase/firestore.js'
import { auth } from '../firebase/auth.js'
import { ensureUserDocument } from '../firebase/userProfile.js'

export const theme = ref(localStorage.getItem('tmd-theme') || 'dark')
const savedLanguage = localStorage.getItem('tmd-language')
export const language = ref(savedLanguage === 'spanish' || savedLanguage === 'es' ? 'es' : 'en')

let activeUserId = null
let authLoadVersion = 0
let preferenceVersion = 0
let pendingWrites = Promise.resolve()

function persistSetting(field, value) {
  const user = auth.currentUser
  if (!user?.uid || user.uid !== activeUserId) return

  pendingWrites = pendingWrites
    .then(async () => {
      await ensureUserDocument(user)
      await updateDoc(doc(db, 'usersPrivate', user.uid), `settings.${field}`, value)
    })
    .catch(error => {
      console.warn(`Unable to save the ${field} user setting:`, error)
    })
}

export function setTheme(value) {
  if (value !== 'dark' && value !== 'light') return
  theme.value = value
  preferenceVersion += 1
  persistSetting('darkMode', value === 'dark')
}

export function setLanguage(value) {
  if (value !== 'en' && value !== 'es') return
  language.value = value
  preferenceVersion += 1
  persistSetting('language', value)
}

export async function loadUserSettings(user) {
  activeUserId = user?.uid || null
  const loadVersion = ++authLoadVersion
  if (!user?.uid) return

  const initialPreferenceVersion = preferenceVersion
  try {
    await ensureUserDocument(user)
    const snapshot = await getDoc(doc(db, 'usersPrivate', user.uid))
    if (!snapshot.exists() || loadVersion !== authLoadVersion) return

    const settings = snapshot.data().settings || {}
    if (preferenceVersion !== initialPreferenceVersion) return
    if (typeof settings.darkMode === 'boolean') theme.value = settings.darkMode ? 'dark' : 'light'
    if (typeof settings.language === 'string') {
      language.value = settings.language === 'spanish' || settings.language === 'es' ? 'es' : 'en'
    }
  } catch (error) {
    console.warn('Unable to load user settings from Firestore:', error)
  }
}
