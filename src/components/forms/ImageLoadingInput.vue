<script setup>
import { computed } from 'vue'
import LoadingSpinner from '../icons/LoadingSpinner.vue'
import CancelIcon from '../icons/CancelIcon.vue'

const props = defineProps({
  modelValue: { type: String, default: '' },
  loading: { type: Boolean, default: false },
  id: { type: String, default: '' },
  name: { type: String, default: '' },
  type: { type: String, default: 'text' },
  inputmode: { type: String, default: '' },
  placeholder: { type: String, default: '' },
  required: { type: Boolean, default: false },
  disabled: { type: Boolean, default: false },
  autocomplete: { type: String, default: '' },
  inputClass: { type: String, default: '' },
  wrapperClass: { type: String, default: '' },
  clearLabel: { type: String, required: true },
  loadingLabel: { type: String, default: 'Loading image' }
})

const emit = defineEmits(['update:modelValue', 'input', 'clear'])
const hasValue = computed(() => Boolean(props.modelValue))

function onInput(event) {
  emit('update:modelValue', event.target.value)
  emit('input', event.target.value)
}

function clearValue() {
  emit('update:modelValue', '')
  emit('input', '')
  emit('clear')
}
</script>

<template>
  <div class="image-loading-input" :class="wrapperClass">
    <input
      :id="id || undefined"
      :name="name || undefined"
      :type="type"
      :inputmode="inputmode || undefined"
      :value="modelValue"
      :placeholder="placeholder || undefined"
      :required="required"
      :disabled="disabled"
      :autocomplete="autocomplete || undefined"
      :class="inputClass"
      @input="onInput"
    />
    <span v-if="loading" class="image-loading-input__action" aria-hidden="false">
      <LoadingSpinner :label="loadingLabel" :size="18" />
    </span>
    <button
      v-else-if="hasValue"
      class="image-loading-input__action image-loading-input__clear"
      type="button"
      :aria-label="clearLabel"
      :title="clearLabel"
      @click="clearValue"
    >
      <CancelIcon />
    </button>
  </div>
</template>

<style scoped>
.image-loading-input {
  position: relative;
  width: 100%;
  min-width: 0;
}

.image-loading-input > input {
  box-sizing: border-box;
  width: 100%;
  margin: 0 !important;
  padding-right: 48px !important;
}

.image-loading-input__action {
  position: absolute;
  top: 50%;
  right: 6px;
  display: grid;
  width: 30px;
  height: 30px;
  padding: 0;
  line-height: 0;
  place-items: center;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--color-muted);
  transform: translateY(-50%);
}

.image-loading-input__clear {
  border: 1px solid var(--color-border);
  background: var(--color-surface);
  color: var(--color-heading);
  cursor: pointer;
}

.image-loading-input__clear:hover {
  border-color: var(--color-accent);
  color: var(--color-accent);
}

.image-loading-input__clear:focus-visible {
  outline: 2px solid var(--color-accent);
  outline-offset: 2px;
}

.image-loading-input__clear svg {
  width: 16px;
  height: 16px;
}
</style>
