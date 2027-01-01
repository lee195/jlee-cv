<template>
  <div class="club-stack">
    <!-- Add Member Form -->
    <section class="club-card club-stack">
      <div>
        <h2 class="club-card-title">Add Participant to Allowlist</h2>
        <p class="club-card-subtitle">
          Only active emails listed here can sign in with Google at <code>/club</code>.
          Deactivating a member revokes their session immediately.
        </p>
      </div>

      <form class="club-member-form" @submit.prevent="submitCreate">
        <label class="club-field" style="flex: 1.3; min-width: 200px">
          <span class="club-label">Google Email</span>
          <input
            v-model="newEmail"
            class="club-input"
            type="email"
            placeholder="friend@gmail.com"
            required
            maxlength="254"
          />
        </label>

        <label class="club-field" style="flex: 1; min-width: 150px">
          <span class="club-label">Display Nickname</span>
          <input
            v-model="newDisplayName"
            class="club-input"
            type="text"
            placeholder="Alex"
            required
            maxlength="80"
          />
        </label>

        <button
          type="submit"
          class="club-btn club-btn-primary club-btn-sm"
          :disabled="busy"
          style="align-self: flex-end; height: 40px"
        >
          {{ busy ? 'Adding…' : '+ Add Member' }}
        </button>
      </form>
    </section>

    <!-- Member List -->
    <section class="club-card club-stack">
      <div class="club-row-between">
        <div>
          <h2 class="club-card-title">Club Allowlist ({{ activeCount }} active / {{ members.length }} total)</h2>
        </div>
        <input
          v-model="search"
          class="club-input"
          type="search"
          placeholder="Filter by name or email…"
          style="max-width: 240px"
          aria-label="Filter allowlist members"
        />
      </div>

      <div v-if="filteredMembers.length === 0" class="club-muted">
        {{ members.length === 0 ? 'No members added yet.' : 'No members match that filter.' }}
      </div>

      <div v-else class="club-stack" style="gap: 0.5rem">
        <div v-for="m in filteredMembers" :key="m.id" class="club-member-row">
          <template v-if="editingId === m.id">
            <div class="club-row" style="flex: 1">
              <input v-model="editDisplayName" class="club-input" type="text" placeholder="Display name" style="max-width: 180px" />
              <input v-model="editEmail" class="club-input" type="email" placeholder="Email" style="max-width: 240px" />
            </div>
            <div class="club-row">
              <button type="button" class="club-btn club-btn-accent club-btn-sm" :disabled="busy" @click="saveEdit(m.id)">
                Save
              </button>
              <button type="button" class="club-btn club-btn-sm" @click="editingId = null">
                Cancel
              </button>
            </div>
          </template>

          <template v-else>
            <div class="club-member-meta">
              <div class="club-row" style="gap: 0.4rem">
                <strong>{{ m.displayName }}</strong>
                <span class="club-pill" :class="m.active ? 'club-pill-success' : 'club-pill-danger'">
                  {{ m.active ? 'Active' : 'Revoked' }}
                </span>
                <span class="club-pill" :class="m.hasSignedIn ? 'club-pill-accent' : ''">
                  {{ m.hasSignedIn ? 'Signed in' : 'Invited' }}
                </span>
              </div>
              <span class="club-muted club-mono">{{ m.email }}</span>
            </div>

            <div class="club-row">
              <button type="button" class="club-btn club-btn-sm" :disabled="busy" @click="startEdit(m)">
                Edit
              </button>
              <button
                type="button"
                class="club-btn club-btn-sm"
                :disabled="busy"
                @click="$emit('patch-member', m.id, { active: !m.active })"
              >
                {{ m.active ? 'Revoke' : 'Reactivate' }}
              </button>
              <button
                type="button"
                class="club-btn club-btn-danger club-btn-sm"
                :disabled="busy"
                @click="confirmDelete(m)"
              >
                Delete
              </button>
            </div>
          </template>
        </div>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import type { ClubMemberDto } from '../../../shared/types/club'

const props = defineProps<{
  members: ClubMemberDto[]
  busy: boolean
}>()

const emit = defineEmits<{
  'create-member': [payload: { email: string; displayName: string }]
  'patch-member': [id: string, patch: { email?: string; displayName?: string; active?: boolean }]
  'delete-member': [id: string]
}>()

const newEmail = ref('')
const newDisplayName = ref('')
const search = ref('')
const editingId = ref<string | null>(null)
const editDisplayName = ref('')
const editEmail = ref('')

const activeCount = computed(() => props.members.filter((m) => m.active).length)

const filteredMembers = computed(() => {
  const q = search.value.trim().toLowerCase()
  if (!q) return props.members
  return props.members.filter(
    (m) => m.displayName.toLowerCase().includes(q) || m.email.toLowerCase().includes(q)
  )
})

function submitCreate() {
  const email = newEmail.value.trim()
  const displayName = newDisplayName.value.trim()
  if (!email || !displayName) return
  emit('create-member', { email, displayName })
  newEmail.value = ''
  newDisplayName.value = ''
}

function startEdit(member: ClubMemberDto) {
  editingId.value = member.id
  editDisplayName.value = member.displayName
  editEmail.value = member.email
}

function saveEdit(id: string) {
  const displayName = editDisplayName.value.trim()
  const email = editEmail.value.trim()
  if (!displayName || !email) return
  emit('patch-member', id, { displayName, email })
  editingId.value = null
}

function confirmDelete(member: ClubMemberDto) {
  if (
    typeof window !== 'undefined' &&
    !window.confirm(`Remove ${member.displayName} (${member.email}) from the allowlist?`)
  ) {
    return
  }
  emit('delete-member', member.id)
}
</script>

<style scoped>
.club-member-form {
  display: flex;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.club-member-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.65rem 0.8rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-color);
  background: var(--bg-secondary);
  flex-wrap: wrap;
}

.club-member-meta {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
}
</style>
