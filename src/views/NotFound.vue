<template>
  <section class="site-section not-found-page" aria-labelledby="not-found-title">
    <div class="not-found-content">
      <p class="not-found-code" aria-hidden="true">404</p>
      <h1 id="not-found-title">{{ $t('notFound.title') }}</h1>
      <p>{{ $t('notFound.message') }}</p>
      <router-link class="home-action secondary" :to="{ name: 'Home' }">
        {{ $t('notFound.home') }}
      </router-link>
    </div>
  </section>
</template>

<style scoped>
.not-found-page {
  display: grid;
  min-height: min(60vh, 560px);
  place-items: center;
  text-align: center;
}

.not-found-content {
  max-width: 520px;
  padding: 36px 20px;
}

.not-found-code {
  margin: 0;
  color: var(--color-accent);
  font-size: clamp(76px, 16vw, 140px);
  font-weight: 800;
  letter-spacing: -0.08em;
  line-height: 1;
}

.not-found-content h1 {
  margin-top: 18px;
}

.not-found-content > p:not(.not-found-code) {
  margin: 12px 0 24px;
}

</style>
