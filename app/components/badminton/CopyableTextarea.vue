<template>
  <div class="bm-copyable-wrap">
    <textarea
      class="bm-textarea bm-copyable-textarea"
      :class="{ 'bm-mono': mono }"
      readonly
      :rows="rows"
      :value="modelValue"
      :aria-label="ariaLabel"
    />
    <button
      type="button"
      class="bm-textarea-copy-btn"
      :class="{ copied }"
      :aria-label="copied ? `${copyLabel} — copied` : copyLabel"
      :title="copied ? 'Copied!' : copyLabel"
      @click="onCopy"
    >
      <svg
        v-if="copied"
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2.4"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <polyline points="20 6 9 17 4 12" />
      </svg>
      <svg
        v-else
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
        <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
      </svg>
    </button>
  </div>
</template>

<script setup lang="ts">
import { onUnmounted, ref, watch } from 'vue'

const props = withDefaults(
  defineProps<{
    modelValue: string
    rows?: number
    ariaLabel: string
    copyLabel: string
    mono?: boolean
  }>(),
  {
    rows: 6,
    mono: false
  }
)

const emit = defineEmits<{
  copy: []
}>()

const copied = ref(false)
let copiedTimer: ReturnType<typeof setTimeout> | null = null

function clearCopiedState() {
  copied.value = false
  if (copiedTimer) {
    clearTimeout(copiedTimer)
    copiedTimer = null
  }
}

function onCopy() {
  emit('copy')
  copied.value = true
  if (copiedTimer) clearTimeout(copiedTimer)
  copiedTimer = setTimeout(() => {
    copied.value = false
    copiedTimer = null
  }, 1800)
}

watch(() => props.modelValue, () => {
  if (copied.value) clearCopiedState()
})

onUnmounted(() => {
  if (copiedTimer) clearTimeout(copiedTimer)
})
</script>

<style scoped>
.bm-copyable-wrap {
  position: relative;
}

.bm-copyable-textarea {
  display: block;
  width: 100%;
  padding: 0.75rem 3.4rem 0.75rem 0.85rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-color);
  background: var(--bg-secondary);
  color: var(--text-primary);
  font-family: var(--font-body);
  font-size: 0.9rem;
  line-height: 1.55;
  resize: vertical;
}

.bm-copyable-textarea.bm-mono {
  font-family: var(--font-mono);
}

.bm-copyable-textarea:focus {
  outline: none;
  border-color: var(--accent);
}

.bm-textarea-copy-btn {
  position: absolute;
  top: 0.5rem;
  right: 0.9rem;
  width: 32px;
  height: 32px;
  padding: 0;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-color);
  background: var(--bg-card);
  color: var(--text-muted);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  box-shadow: var(--shadow-sm);
  transition:
    color var(--transition-fast),
    border-color var(--transition-fast),
    background var(--transition-fast),
    transform var(--transition-fast);
}

.bm-textarea-copy-btn:hover {
  color: var(--accent);
  border-color: var(--accent);
  background: var(--bg-card-hover);
}

.bm-textarea-copy-btn:active {
  transform: scale(0.95);
}

.bm-textarea-copy-btn:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.bm-textarea-copy-btn.copied {
  color: var(--status-success);
  border-color: var(--status-success-border);
  background: var(--status-success-soft);
}
</style>
