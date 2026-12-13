<script setup>
import { ref } from 'vue'
import MicronationEntryForm from '../components/forms/MicronationEntryForm.vue'
import OrganizationEntryForm from '../components/forms/OrganizationEntryForm.vue'
import { useDirectoryData } from '../composables/useDirectoryData.js'
import { ENTRY_TYPES } from '../constants/entries.js'
import EntryFormModeSwitch from '../components/forms/EntryFormModeSwitch.vue'
import HelpTooltip from '../components/shared/HelpTooltip.vue'
import AppModal from '../components/shared/AppModal.vue'
import FileIcon from '../components/icons/FileIcon.vue'
import EntryGuidelines from '../components/forms/EntryGuidelines.vue'
import { buildTooltipTexts } from '../utils/entryTooltips.js'
import '@vuepic/vue-datepicker/dist/main.css'

const props = defineProps({ theme: { type: String, default: 'dark' } })
const { micronationsDirectory, organizationsDirectory, visibleOrganizations, user } = useDirectoryData()
const modeTooltipVisible = ref(false)
const guidelinesModalVisible = ref(false)
const modeTooltipPosition = ref({ x: 0, y: 0 })
const modeTooltipText = buildTooltipTexts()[16]

function showModeTooltip(event) {
  modeTooltipPosition.value = {
    x: Math.max(12, Math.min(event.clientX + 12, window.innerWidth - 360)),
    y: Math.max(12, Math.min(event.clientY + 12, window.innerHeight * 0.3))
  }
  modeTooltipVisible.value = true
}
</script>

<template>
  <section class="site-section">
    <div class="dropdown-info-box color-transition new-entry-guidelines">
        <div class="guidelines-heading">
          <span class="guidelines-icon" aria-hidden="true">⚠️</span>
          <h3>{{ $t('newEntry.title') }}</h3>
        </div>
        <EntryGuidelines />

        <label class="guidelines-acceptance">
          <input v-model="guidelinesAccepted" type="checkbox" />
          <span>{{ $t('newEntry.acceptGuidelines') }}</span>
        </label>

        <div class="entry-creation-controls">
          <template v-if="user.emailVerified">
            <div class="entry-mode-switch-row entry-mode-switch-row--external">
              <EntryFormModeSwitch :model-value="entryMode" @update:model-value="entryMode = $event" />
              <button
                type="button"
                class="entry-mode-info"
                :aria-label="$t('newEntry.formModeHelpTitle')"
                :title="$t('newEntry.formModeHelpTitle')"
                @click="showModeTooltip"
              ><img src="/images/info.png" :alt="$t('entryForm.info')" /></button>
            </div>
            <div class="entry-actions">
              <button class="login-button short color-transition" :class="{ active: newMicronationView }" :disabled="!guidelinesAccepted" @click="setEntryView(ENTRY_TYPES.MICRONATION)">{{ $t('newEntry.addMicronation') }}</button>
              <button class="login-button short color-transition" :class="{ active: newOrganizationView }" :disabled="!guidelinesAccepted" @click="setEntryView(ENTRY_TYPES.ORGANIZATION)">{{ $t('newEntry.addOrganization') }}</button>
              <button class="login-button short color-transition entry-snapshot-load" :disabled="!guidelinesAccepted" @click="$refs.snapshotInput.click()"><FileIcon aria-hidden="true" />{{ $t('newEntry.loadSnapshot') }}</button>
              <input ref="snapshotInput" type="file" accept=".txt,text/plain" hidden @change="loadLineageSnapshot" />
            </div>
          </template>
          <div v-else class="entry-actions">
            <p class="entry-availability-note" v-html="$t('newEntry.verifiedOnly')"></p>
          </div>
        </div>
        <Transition name="fade">
          <HelpTooltip
            v-if="modeTooltipVisible"
            :position="modeTooltipPosition"
            :help-text="modeTooltipText"
            :title="$t('entryForm.tooltipTitles.mode')"
            @closed-tooltip="modeTooltipVisible = false"
          />
        </Transition>
      </div>

    <AppModal
      :open="formStarted"
      size="wide"
      :near-fullscreen="true"
      :scroll-content="true"
      :flush-content="true"
      :title="entryFormModalTitle"
      @close="resetEntryForm"
    >
      <component
        :is="currentFormComponent"
        :key="`${newMicronationView ? ENTRY_TYPES.MICRONATION : ENTRY_TYPES.ORGANIZATION}-${componentKey}`"
        in-modal
        :directory-data="newMicronationView ? micronationsDirectory : organizationsDirectory"
        :micronations-directory="micronationsDirectory"
        :limited="entryMode"
        :external-mode-switch="true"
        :organizations-directory="organizationsDirectory"
        :visible-organizations="visibleOrganizations"
        :theme="props.theme"
        :form-placeholders="formPlaceholder"
        :initial-lineage="pendingLineageSnapshot"
        @open-guidelines="guidelinesModalVisible = true"
        @update:limited="entryMode = $event"
        @submission-success="handleSubmissionSuccess"
      />
    </AppModal>
    <AppModal :open="guidelinesModalVisible" :title="$t('newEntry.title')" @close="guidelinesModalVisible = false">
      <EntryGuidelines />
    </AppModal>
  </section>
</template>

<script>
import { ENTRY_TYPES as ENTRY_TYPE_VALUES } from '../constants/entries.js'
import { parseLineageSnapshot } from '../utils/lineageSnapshot.js'
import { notify } from '@kyvg/vue3-notification'

export default {
  components: {
    MicronationEntryForm,
    OrganizationEntryForm,
  },
  data: () => {
    return {
      newMicronationView: false,
      newOrganizationView: false,
      guidelinesAccepted: false,
      entryMode: false,
      componentKey: 0,
      pendingLineageSnapshot: null,
      formPlaceholder: {
        newEntryFlag: '',
        newEntryEnhancedFlag: '',
        newEntryName: '',
        newEntryNameAlt: '',
        newEntryAltNames: [],
        newEntryTitle: '',
        newEntryTitleAlt: '',
        newEntryTypePhysical: false,
        newEntryTypeDigital: true,
        newEntryTypeFictional: false,
        newEntryMotto: '',
        newEntryCapital: '',
        newEntryCurrency: '',
        newEntryLanguages: [],
        newEntryMemberships: [],
        newEntryMembers: [],
        newEntryEmails: [],
        newEntryWebsites: []
      }
    }
  },
  methods: {
    async loadLineageSnapshot(event) {
      const input = event.target
      const file = input.files?.[0]
      input.value = ''
      if (!file) return
      try {
        const snapshot = parseLineageSnapshot(await file.text())
        this.pendingLineageSnapshot = snapshot
        this.setEntryView(
          snapshot.entryType === ENTRY_TYPE_VALUES.ORGANIZATION
            ? ENTRY_TYPE_VALUES.ORGANIZATION
            : ENTRY_TYPE_VALUES.MICRONATION
        )
        notify({
          title: this.$t('newEntry.snapshotLoaded'),
          text: this.$t('newEntry.snapshotLoadedText'),
          type: 'success'
        })
      } catch {
        this.pendingLineageSnapshot = null
        notify({ title: this.$t('newEntry.snapshotInvalid'), type: 'error' })
      }
    },
    handleSubmissionSuccess() {
      this.pendingLineageSnapshot = null
      this.resetEntryForm()
    },
    setEntryView(entryType) {
      if (!this.guidelinesAccepted) return
      this.newMicronationView = entryType === ENTRY_TYPE_VALUES.MICRONATION
      this.newOrganizationView = entryType === ENTRY_TYPE_VALUES.ORGANIZATION
    },
    resetEntryForm() {
      this.formPlaceholder = {
        newEntryFlag: '',
        newEntryEnhancedFlag: '',
        newEntryName: '',
        newEntryNameAlt: '',
        newEntryAltNames: [],
        newEntryTitle: '',
        newEntryTitleAlt: '',
        newEntryTypePhysical: false,
        newEntryTypeDigital: true,
        newEntryTypeFictional: false,
        newEntryMotto: '',
        newEntryCapital: '',
        newEntryCurrency: '',
        newEntryLanguages: [],
        newEntryMemberships: [],
        newEntryMembers: [],
        newEntryEmails: [],
        newEntryWebsites: []
      }
      this.newMicronationView = false
      this.newOrganizationView = false
      this.entryMode = false
      this.componentKey += 1
    }
  },
  computed: {
    formStarted() {
      return this.newMicronationView || this.newOrganizationView
    },
    currentFormComponent() {
      return this.newMicronationView ? MicronationEntryForm : OrganizationEntryForm
    },
    entryFormModalTitle() {
      const mode = this.entryMode ? 'limited' : 'normal'
      const kind = this.newMicronationView ? 'Micronation' : 'Organization'
      return this.$t(`newEntry.titles.${mode}${kind}`)
    }
  }
}
</script>

<style scoped>
.entry-creation-controls {
  display: grid;
  gap: 12px;
  box-sizing: border-box;
  width: min(100%, 620px);
  max-width: 620px;
  margin-top: 24px;
}
.entry-actions {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
  align-items: stretch;
  width: 100%;
}

.entry-availability-note {
  grid-column: 1 / -1;
  align-items: center;
  margin: 2px 0 0;
  padding: 8px 12px;
  border: 1px solid rgba(65, 105, 225, 0.2);
  border-radius: 8px;
  background: rgba(65, 105, 225, 0.07);
  color: #46536b;
  font-size: 0.92rem;
  line-height: 1.45;
}

.entry-availability-note a {
  margin: 0 0.25em;
}

.dropdown-info-box {
  border-top: none;
  border-top-right-radius: 0px;
  border-top-left-radius: 0px;
}

.new-entry-guidelines {
  padding: 8px 16px 16px;
}

.guidelines-heading {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-bottom: 20px;
}

.guidelines-icon {
  display: grid;
  flex: 0 0 48px;
  width: 48px;
  height: 48px;
  place-items: center;
  border: 1px solid color-mix(in srgb, var(--color-accent) 28%, transparent);
  border-radius: 15px;
  background: color-mix(in srgb, var(--color-accent) 12%, var(--color-surface));
  font-size: 23px;
}

.guidelines-eyebrow {
  margin: 0 0 4px;
  color: var(--color-accent);
  font-size: 0.76rem;
  font-weight: 750;
  letter-spacing: 0.1em;
  text-transform: uppercase;
}

.guidelines-heading h3 {
  margin: 0;
  font-size: clamp(21px, 2.4vw, 28px);
  letter-spacing: -0.025em;
}

@media (max-width: 600px) {
  .new-entry-guidelines { padding: 8px 16px 16px; }

  .entry-actions {
    grid-template-columns: minmax(0, 1fr);
  }

  .guidelines-heading { align-items: flex-start; gap: 12px; }

  .guidelines-icon { flex-basis: 40px; width: 40px; height: 40px; border-radius: 12px; font-size: 19px; }
}

.entry-mode-switch-row--external {
  display: flex;
  align-items: center;
  width: 100%;
  gap: 10px;
  justify-content: flex-start;
}
.entry-mode-info {
  display: grid;
  width: 18px;
  height: 18px;
  flex: 0 0 18px;
  place-items: center;
  padding: 0;
  border: 0;
  border-radius: 0;
  color: var(--color-muted);
  background: transparent;
  font: inherit;
  cursor: help;
}
.entry-mode-switch-row--external :deep(.entry-mode-switch) { flex: 1; width: 100%; max-width: none; margin: 0; }


.entry-mode-info img { display: block; width: 18px; height: 18px; }
.guidelines-acceptance {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 20px;
  font-weight: 650;
  cursor: pointer;
}
.guidelines-acceptance input { width: 18px; height: 18px; margin: 0; accent-color: var(--color-accent); }
.entry-actions button { min-width: 0; min-height: 48px; width: 100%; }
.entry-actions button:disabled { cursor: not-allowed; opacity: .5; }
.entry-snapshot-load {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  background: transparent;
  border-radius: var(--radius-md);
  color: var(--color-text);
  font-weight: 700;
  transition:
    transform var(--transition-base) ease,
    background var(--transition-base) ease;
}
.entry-snapshot-load svg { width: 18px; height: 18px; flex: none; }
.entry-snapshot-load:hover:not(:disabled) {
  transform: translateY(-2px);
  background: var(--navbar-tab-background-color-hover);
  color: var(--color-text);
}
.login-button.short {
  padding: 10px 20px;
}

@media (prefers-reduced-motion: reduce) {
  .entry-form-enter-active,
  .entry-form-leave-active {
    transition-duration: 0.01ms;
  }
}
</style>
