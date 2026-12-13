<script setup>
import { onAuthStateChanged, reload } from 'firebase/auth'
import { onMounted, watch } from 'vue'
import SiteFooter from './components/navigation/SiteFooter.vue'
import SiteHeader from './components/navigation/SiteHeader.vue'
import Navbar from './components/navigation/Navbar.vue'
import AssistantChat from './components/navigation/AssistantChat.vue'
import store from './store'
import { auth } from './firebase/auth.js'
import { db } from './firebase/firestore.js'
import { doc, getDocFromServer } from 'firebase/firestore'
import { initializeAnalytics } from './firebase/analytics.js'
import { language, loadUserSettings, setLanguage, setTheme, theme } from './composables/userSettings.js'

const applyTheme = (value) => (document.documentElement.dataset.theme = value)
watch(theme, (value) => {
  localStorage.setItem('tmd-theme', value)
  applyTheme(value)
})
watch(language, (value) => {
  localStorage.setItem('tmd-language', value)
  document.documentElement.lang = value
})
onMounted(() => {
  applyTheme(theme.value)
  document.documentElement.lang = language.value
  initializeAnalytics().catch((error) => console.warn('Firebase Analytics could not initialize:', error))
})
</script>

<template>
  <SiteHeader :theme="theme" class="site-header--mobile-nav" />
  <Navbar :buttons="navbarButtons" :theme="theme" :mobile-directory="true" />

  <main class="directory-mobile-main">
    <router-view v-slot="{ Component }">
      <Transition name="fade" mode="out-in">
        <KeepAlive
          :include="[
            'Home',
            'Directory',
            'Organizations',
            'GlobalMap',
            'NewEntry',
            'Stats',
            'StatsNetwork'
          ]"
        >
          <component
            :is="Component"
            :theme="theme"
            @update:theme="setTheme"
          />
        </KeepAlive>
      </Transition>
    </router-view>
  </main>

  <SiteFooter
    :theme="theme"
    :language="language"
    @update:theme="setTheme"
    @update:language="setLanguage"
  />
  <AssistantChat />
  <notifications position="top right" width="350px" speed="700" :pause-on-hover="true" />
</template>

<script>
export default {
  data() {
    return {
      user: {},
      authEventVersion: 0,
      navigationButtons: [
        { text: 'nav.home', icon: 'home.png', route: 'Home' },
        {
          text: 'nav.directory',
          icon: 'directory.png',
          route: 'Directory',
          subButtons: [
            { text: 'nav.micronations', route: 'Directory' },
            { text: 'nav.organizations', route: 'Organizations' },
            { text: 'nav.map', route: 'GlobalMap' },
            { text: 'nav.newEntry', route: 'NewEntry' },
            { text: 'nav.moderation', route: 'ModerationPanel', requiresModerator: true }
          ]
        },
        {
          text: 'nav.stats',
          icon: 'stats.png',
          route: 'Stats',
          subButtons: [
            { text: 'nav.community', route: 'Stats' },
            { text: 'nav.timeline', route: 'StatsTimeline' },
            { text: 'nav.diplomaticNetwork', route: 'StatsNetwork' }
          ]
        },
        { text: 'nav.account', icon: 'profile.png', route: 'Account' },
        {
          text: 'nav.info',
          icon: 'about.png',
          route: 'About',
          subButtons: [
            { text: 'nav.about', route: 'About' },
            { text: 'nav.flagRevival', route: 'FlagRevival' },
            { text: 'nav.donate', route: 'Donate' },
            { text: 'nav.terms', route: 'TermsOfContests' }
          ]
        }
      ]
    }
  },
  computed: {
    navbarButtons() {
      return this.navigationButtons.map((button) => ({
        ...button,
        text: this.$t(button.text),
        subButtons: (button.subButtons || [])
          .filter((subButton) => !subButton.requiresModerator || this.userIsModerator)
          .map((subButton) => ({ ...subButton, text: this.$t(subButton.text) }))
      }))
    },
    userIsModerator() {
      return store.getters.user?.isModerator === true
    }
  },
  methods: {
    authListener() {
      onAuthStateChanged(auth, async (user) => {
        const eventVersion = ++this.authEventVersion
        store.commit('SET_AUTH_READY', false)
        if (user) {
          try {
            await reload(user)
            await user.getIdToken(true)
          } catch (error) {
            console.warn('Unable to refresh Firebase profile before syncing it to Firestore:', error)
          }
        }
        this.user = user || { emailVerified: false }
        await loadUserSettings(user)
        if (user) {
          let isModerator = false
          for (let attempt = 0; attempt < 3; attempt += 1) {
            try {
              const profile = await getDocFromServer(doc(db, 'users', user.uid))
              isModerator = profile.data()?.isModerator === true
              break
            } catch (error) {
              if (attempt === 2) {
                console.warn('Unable to load the signed-in user profile from Firebase:', error)
              } else {
                await new Promise((resolve) => setTimeout(resolve, 250 * (attempt + 1)))
              }
            }
          }
          this.user = { ...user, isModerator }
        }
        if (eventVersion !== this.authEventVersion) return
        store.commit('SET_USER', this.user)
        store.commit('SET_AUTH_READY', true)
      })
    }
  },
  async mounted() {
    try {
      await auth.authStateReady()
    } catch (error) {
      console.warn('Unable to wait for Firebase auth initialization:', error)
    }
    this.authListener()
    await store.dispatch('getMicronations')
    await store.dispatch('getOrganizations')
  }
}
</script>

<style>
@media (max-width: 760px) {
  #app:has(.directory-mobile-nav) { padding-top: 68px; }
  main.directory-mobile-main,
  footer.site-footer { margin-left: 0; }
}

nav {
  display: flex;
  justify-content: space-between;
  width: auto;
}

#openSourceCode {
  padding: 1px 9px;
  font-size: 15px;
  width: 177px;
  height: 27px;
}
</style>
