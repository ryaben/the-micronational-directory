<script setup>
import UserAvatarIcon from '../icons/UserAvatarIcon.vue';

defineProps({
    contributor: { type: Object, required: true },
    rank: { type: Number, required: true },
    currentUser: { type: Boolean, default: false }
});
</script>

<template>
    <router-link :to="{ name: 'UserProfile', params: { id: contributor.id } }" class="contributor-entry interactive-card interactive-card--subtle"
        :class="{ 'current-user': currentUser }">
        <span class="contributor-rank" :aria-label="$t('ranking.rank', { rank })">{{ rank }}</span>
        <span class="contributor-avatar" aria-hidden="true">
            <UserAvatarIcon />
            <img v-if="contributor.photoURL" :src="contributor.photoURL" alt="" @error="$event.target.remove()" />
        </span>
        <span class="contributor-name">{{ contributor.name }}<span v-if="currentUser">&nbsp;{{ $t('ranking.you') }}</span></span>
        <span class="contributor-contributions">{{ contributor.contributions }}</span>
    </router-link>
</template>

<style scoped>
.contributor-entry {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 52px;
    padding: 8px 12px;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    background: var(--color-surface);
    color: var(--color-text);
    text-decoration: none;
}

.contributor-entry.current-user {
    border-color: var(--color-accent);
    background: color-mix(in srgb, var(--color-accent) 12%, var(--color-surface));
    color: var(--color-heading);
}

.contributor-rank {
    display: grid;
    flex: 0 0 30px;
    width: 30px;
    height: 30px;
    place-items: center;
    border-radius: var(--radius-full);
    background: var(--color-background-mute);
    color: var(--color-muted);
    font-size: 13px;
    font-weight: 750;
}

.contributor-avatar {
    position: relative;
    display: grid;
    flex: 0 0 32px;
    width: 32px;
    height: 32px;
    place-items: center;
    overflow: hidden;
    border-radius: var(--radius-full);
    background: var(--color-background-mute);
    color: var(--color-muted);
}

.contributor-avatar img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    border-radius: inherit;
    object-fit: cover;
}

.contributor-avatar > svg { position: absolute; width: 68%; height: 68%; }

.contributor-name {
    flex: 1;
    min-width: 0;
    margin: 0;
    color: inherit;
    font-size: 15px;
    font-weight: 650;
    overflow-wrap: anywhere;
}

.contributor-contributions {
    flex: 0 0 auto;
    min-width: 38px;
    margin: 0;
    padding: 4px 10px;
    border-radius: var(--radius-full);
    background: var(--color-background-mute);
    color: var(--color-heading);
    font-size: 15px;
    font-weight: 750;
    text-align: center;
}

@media (max-width: 500px) {
    .contributor-entry { gap: 8px; min-height: 48px; padding: 7px 9px; }
    .contributor-rank { flex-basis: 27px; width: 27px; height: 27px; }
    .contributor-avatar { flex-basis: 29px; width: 29px; height: 29px; }
    .contributor-name { font-size: 14px; }
    .contributor-contributions { min-width: 34px; padding: 4px 8px; font-size: 14px; }
}
</style>
