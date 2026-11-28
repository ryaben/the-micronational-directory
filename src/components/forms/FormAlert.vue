<script setup>
defineProps({ variant: { type: String, default: 'warning' }, role: { type: String, default: 'alert' } })
</script>

<template>
  <aside class="form-alert" :class="`form-alert--${variant}`" :role="role">
    <strong v-if="$slots.title" class="form-alert__title"><slot name="title" /></strong>
    <div v-if="$slots.description" class="form-alert__description"><slot name="description" /></div>
    <slot />
  </aside>
</template>

<style scoped>
.form-alert { display: grid; gap: 6px; width: 100%; box-sizing: border-box; padding: 12px 14px; border: 1px solid #f3b2b2; border-left: 4px solid #d94b4b; border-radius: var(--radius-md); color: #8f2929; background: #fff0f0; font-size: 13px; line-height: 1.45; text-align: left; }
.form-alert--warning, .form-alert--danger { border-color: #f3b2b2; border-left-color: #d94b4b; background: #fff0f0; color: #8f2929; }
.form-alert__title { color: inherit; }
.form-alert__description { color: inherit; }
.form-alert :deep(ul) { margin: 0; padding-left: 20px; text-align: left; }
.form-alert :deep(li) { padding: 1px 0; text-align: left; }
</style>
