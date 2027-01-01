import { computed, effectScope, onMounted, ref, watch } from 'vue'
import type { TemplateLang, TemplatePreferences } from '~/types/badminton'
import {
  clearClubLocalProfile,
  createDefaultClubLocalProfile,
  exportClubLocalProfileJson,
  loadClubLocalProfile,
  parseImportedClubLocalProfileJson,
  saveClubLocalProfile,
  type ClubLocalContactProfile,
  type ClubLocalProfileState
} from '~/utils/club/localProfile'

const profileState = ref<ClubLocalProfileState>(createDefaultClubLocalProfile())
const isHydrated = ref(false)
const storageError = ref<string | null>(null)
let watcherRegistered = false

function getBrowserStorage(): Storage | null {
  if (typeof window === 'undefined') return null
  try {
    return window.localStorage
  } catch {
    return null
  }
}

export function useClubLocalProfile() {
  if (typeof window !== 'undefined' && !watcherRegistered) {
    watcherRegistered = true
    const scope = effectScope(true)
    scope.run(() => {
      watch(
        profileState,
        (next) => {
          if (!isHydrated.value) return
          const res = saveClubLocalProfile(getBrowserStorage(), next)
          storageError.value = res.ok ? null : res.error
        },
        { deep: true }
      )
    })
  }

  onMounted(() => {
    if (isHydrated.value) return
    profileState.value = loadClubLocalProfile(getBrowserStorage())
    isHydrated.value = true
  })

  const contact = computed(() => profileState.value.contact)
  const templates = computed(() => profileState.value.templates)
  const hasPaymentDetails = computed(
    () =>
      Boolean(profileState.value.contact.paypalHandle.trim()) ||
      Boolean(profileState.value.contact.iban.trim())
  )

  function updateContact(patch: Partial<ClubLocalContactProfile>) {
    Object.assign(profileState.value.contact, patch)
  }

  function updateTemplates(patch: Partial<TemplatePreferences>) {
    Object.assign(profileState.value.templates, patch)
  }

  function setCustomReservationTemplate(lang: TemplateLang, subject: string, body: string) {
    profileState.value.templates.customReservationTemplates[lang] = { subject, body }
  }

  function resetReservationTemplate(lang: TemplateLang) {
    delete profileState.value.templates.customReservationTemplates[lang]
  }

  function setCustomPaymentTemplate(lang: TemplateLang, body: string) {
    profileState.value.templates.customPaymentTemplates[lang] = body
  }

  function resetPaymentTemplate(lang: TemplateLang) {
    delete profileState.value.templates.customPaymentTemplates[lang]
  }

  function setCustomReminderTemplate(lang: TemplateLang, body: string) {
    profileState.value.templates.customReminderTemplates[lang] = body
  }

  function resetReminderTemplate(lang: TemplateLang) {
    delete profileState.value.templates.customReminderTemplates[lang]
  }

  function exportBackupJson(): string {
    return exportClubLocalProfileJson(profileState.value)
  }

  function importBackupJson(raw: string): { ok: true } | { ok: false; error: string } {
    const parsed = parseImportedClubLocalProfileJson(raw)
    if (!parsed.ok) return parsed
    profileState.value = parsed.state
    return { ok: true }
  }

  function wipeLocalProfile() {
    clearClubLocalProfile(getBrowserStorage())
    profileState.value = createDefaultClubLocalProfile()
  }

  return {
    profileState,
    contact,
    templates,
    hasPaymentDetails,
    storageError,
    updateContact,
    updateTemplates,
    setCustomReservationTemplate,
    resetReservationTemplate,
    setCustomPaymentTemplate,
    resetPaymentTemplate,
    setCustomReminderTemplate,
    resetReminderTemplate,
    exportBackupJson,
    importBackupJson,
    wipeLocalProfile
  }
}
