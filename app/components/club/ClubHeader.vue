<template>
  <header class="club-header">
    <div class="club-container club-header-inner">
      <div class="club-brand">
        <div class="club-logo" aria-hidden="true">
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path d="M12 2L9.5 11.5L12 14L14.5 11.5L12 2Z" />
            <path d="M6.5 4.5L9.5 12" />
            <path d="M17.5 4.5L14.5 12" />
            <path d="M9 14H15L14.3 18.2C14.1 19.8 13.1 21 12 21C10.9 21 9.9 19.8 9.7 18.2L9 14Z" />
          </svg>
        </div>
        <div class="club-brand-text">
          <h1 class="club-brand-title">{{ title }}</h1>
          <p v-if="subtitle" class="club-brand-sub">{{ subtitle }}</p>
        </div>
      </div>

      <div class="club-header-actions">
        <slot name="actions" />

        <span v-if="userLabel" class="club-pill club-pill-accent">
          {{ userLabel }}
        </span>

        <button
          type="button"
          class="club-icon-btn"
          :aria-label="isDark ? 'Switch to light theme' : 'Switch to dark theme'"
          :title="isDark ? 'Light mode' : 'Dark mode'"
          @click="toggleTheme"
        >
          <svg
            v-if="isDark"
            width="17"
            height="17"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="5" />
            <path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42" />
          </svg>
          <svg
            v-else
            width="17"
            height="17"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            aria-hidden="true"
          >
            <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
          </svg>
        </button>

        <button
          v-if="showSignOut"
          type="button"
          class="club-btn club-btn-sm"
          :disabled="signingOut"
          @click="$emit('sign-out')"
        >
          {{ signingOut ? 'Signing out…' : 'Sign out' }}
        </button>
      </div>
    </div>
  </header>
</template>

<script setup lang="ts">
import { onMounted } from 'vue'
import { useTheme } from '~/composables/useTheme'

withDefaults(
  defineProps<{
    title: string
    subtitle?: string
    userLabel?: string
    showSignOut?: boolean
    signingOut?: boolean
  }>(),
  {
    subtitle: '',
    userLabel: '',
    showSignOut: false,
    signingOut: false
  }
)

defineEmits<{
  'sign-out': []
}>()

const { isDark, initTheme, toggleTheme } = useTheme()

onMounted(() => {
  initTheme()
})
</script>

<style scoped>
.club-header {
  position: sticky;
  top: 0;
  z-index: 30;
  background: var(--bg-header);
  border-bottom: 1px solid var(--border-color);
}

.club-header-inner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  min-height: 60px;
  padding-top: 0.55rem;
  padding-bottom: 0.55rem;
  flex-wrap: wrap;
}

.club-brand {
  display: flex;
  align-items: center;
  gap: 0.7rem;
  min-width: 0;
}

.club-logo {
  width: 36px;
  height: 36px;
  border-radius: 10px;
  background: var(--accent-soft);
  border: 1px solid var(--border-accent);
  color: var(--accent);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.club-brand-text {
  min-width: 0;
}

.club-brand-title {
  font-family: var(--font-heading);
  font-size: 1rem;
  font-weight: 700;
  letter-spacing: -0.02em;
  line-height: 1.2;
}

.club-brand-sub {
  font-size: 0.76rem;
  color: var(--text-muted);
  margin-top: 0.1rem;
}

.club-header-actions {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.club-icon-btn {
  width: 34px;
  height: 34px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-color);
  background: var(--bg-card);
  color: var(--text-secondary);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: border-color var(--transition-fast), color var(--transition-fast);
}

.club-icon-btn:hover {
  border-color: var(--accent);
  color: var(--accent);
}
</style>
