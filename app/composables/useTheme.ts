import { computed } from 'vue'

export type ThemeMode = 'light' | 'dark'

const STORAGE_KEY = 'cv-theme'
const THEME_COLORS: Record<ThemeMode, string> = {
  light: '#FAFAFA',
  dark: '#0C0C0E'
}

let initialized = false

function readStoredTheme(): ThemeMode | null {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    return saved === 'light' || saved === 'dark' ? saved : null
  } catch {
    return null
  }
}

function writeStoredTheme(mode: ThemeMode) {
  try {
    localStorage.setItem(STORAGE_KEY, mode)
  } catch {
    // Ignore storage errors (private browsing, quota, etc.)
  }
}

function getSystemTheme(): ThemeMode {
  if (typeof window === 'undefined' || !window.matchMedia) return 'light'
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

function applyThemeToDom(mode: ThemeMode) {
  if (typeof document === 'undefined') return
  document.documentElement.setAttribute('data-theme', mode)

  const color = THEME_COLORS[mode]
  const metas = document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')
  if (metas.length > 0) {
    metas.forEach((meta) => {
      meta.setAttribute('content', color)
    })
  }
}

export function useTheme() {
  const theme = useState<ThemeMode>('cv-theme', () => 'light')
  const isDark = computed(() => theme.value === 'dark')

  function setTheme(mode: ThemeMode, persist = true) {
    theme.value = mode
    applyThemeToDom(mode)
    if (persist) {
      writeStoredTheme(mode)
    }
  }

  function initTheme() {
    if (typeof window === 'undefined') return

    const saved = readStoredTheme()
    const resolved = saved ?? getSystemTheme()
    theme.value = resolved
    applyThemeToDom(resolved)

    if (initialized) return
    initialized = true

    if (window.matchMedia) {
      const mq = window.matchMedia('(prefers-color-scheme: dark)')
      const onChange = (event: MediaQueryListEvent) => {
        if (readStoredTheme() !== null) return
        const next: ThemeMode = event.matches ? 'dark' : 'light'
        theme.value = next
        applyThemeToDom(next)
      }
      if (typeof mq.addEventListener === 'function') {
        mq.addEventListener('change', onChange)
      }
    }
  }

  function toggleTheme() {
    setTheme(theme.value === 'dark' ? 'light' : 'dark', true)
  }

  return {
    theme,
    isDark,
    initTheme,
    setTheme,
    toggleTheme
  }
}
