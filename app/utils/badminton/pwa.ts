export type PwaInstallPlatform =
  | 'ios-safari'
  | 'ios-other'
  | 'android-chrome'
  | 'android-firefox'
  | 'android-other'
  | 'in-app-ios'
  | 'in-app-android'
  | 'desktop'

export type PwaInstallAction = 'native' | 'guide' | 'hidden'

const KNOWN_IN_APP_RE =
  /(KAKAOTALK|Instagram|FBAN|FBAV|FB_IAB|Line\/|NAVER\(|MicroMessenger|WhatsApp|Snapchat|BytedanceWebview|TikTok|Musical_ly|Twitter|LinkedInApp)/i

const IOS_NON_SAFARI_RE = /(CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo|Brave)/i

export function detectPwaPlatform(userAgent: string, maxTouchPoints = 0): PwaInstallPlatform {
  const ua = userAgent || ''
  const isIos = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && maxTouchPoints > 1)
  const isAndroid = /Android/i.test(ua)

  const hasKnownInAppToken = KNOWN_IN_APP_RE.test(ua)
  const isAndroidWebView = isAndroid && /;\s*wv\)/i.test(ua)
  const isIosWebView =
    isIos && /AppleWebKit/i.test(ua) && !/Safari/i.test(ua) && !IOS_NON_SAFARI_RE.test(ua)

  if (isIos && (hasKnownInAppToken || isIosWebView)) {
    return 'in-app-ios'
  }

  if (isAndroid && (hasKnownInAppToken || isAndroidWebView)) {
    return 'in-app-android'
  }

  if (isIos) {
    if (IOS_NON_SAFARI_RE.test(ua)) {
      return 'ios-other'
    }
    if (/Safari/i.test(ua)) {
      return 'ios-safari'
    }
    return 'ios-other'
  }

  if (isAndroid) {
    if (/(Firefox|Waterfox|Fennec)/i.test(ua)) {
      return 'android-firefox'
    }
    if (/(Chrome|EdgA|SamsungBrowser|OPR|Brave)/i.test(ua)) {
      return 'android-chrome'
    }
    return 'android-other'
  }

  return 'desktop'
}

export function isMobilePwaPlatform(platform: PwaInstallPlatform): boolean {
  return platform !== 'desktop'
}

export function isInAppPwaPlatform(platform: PwaInstallPlatform): boolean {
  return platform === 'in-app-ios' || platform === 'in-app-android'
}

export function resolveInstallAction(options: {
  isStandalone: boolean
  hasNativePrompt: boolean
  platform: PwaInstallPlatform
}): PwaInstallAction {
  if (options.isStandalone) {
    return 'hidden'
  }
  if (options.hasNativePrompt) {
    return 'native'
  }
  if (isMobilePwaPlatform(options.platform)) {
    return 'guide'
  }
  return 'hidden'
}
