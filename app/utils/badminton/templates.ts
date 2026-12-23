import type {
  BadmintonSession,
  OrganizerProfile,
  PlayerEntry,
  SessionFinanceSummary,
  TemplateLang,
  TemplatePreferences
} from '~/types/badminton'
import { calculateRequiredCourts } from './courts.ts'
import { formatCents } from './finance.ts'
import { formatIban, formatPaypalPayment } from './payment.ts'

export interface RenderedReservationEmail {
  to: string
  subject: string
  body: string
  mailtoHref: string
}

export const DEFAULT_RESERVATION_TEMPLATES: Record<TemplateLang, { subject: string; body: string }> = {
  de: {
    subject: 'Badminton-Platzreservierung am {{date}} ({{timeRange}})',
    body: [
      'Hallo {{venueGreeting}},',
      '',
      'ich möchte gerne für {{dateWithWeekday}} von {{timeRange}} insgesamt {{courtsLabel}} zum Badminton reservieren.',
      '',
      'Über eine kurze Bestätigung würde ich mich sehr freuen.',
      '',
      'Viele Grüße',
      '{{organizerSignature}}'
    ].join('\n')
  },
  ko: {
    subject: '배드민턴 코트 예약 문의 ({{date}} {{timeRange}})',
    body: [
      '안녕하세요{{venueGreetingKo}},',
      '',
      '{{dateWithWeekday}} {{timeRange}}에 배드민턴 코트 {{courtsLabel}} 예약 가능 여부를 문의드립니다.',
      '',
      '확인 후 회신 부탁드립니다. 감사합니다.',
      '',
      '{{organizerSignature}}'
    ].join('\n')
  }
}

export const DEFAULT_PAYMENT_TEMPLATES: Record<TemplateLang, string> = {
  ko: [
    '🏸 배드민턴 정산 안내 ({{dateWithWeekday}} {{timeRange}})',
    '{{venueLine}}총 금액: {{totalCost}} ({{playerCount}}명 · 1인당 {{perShareCost}})',
    '{{playerListBlock}}',
    '{{paymentBlock}}',
    '송금 완료하시면 알려주세요! 감사합니다 🙌'
  ].join('\n'),
  de: [
    '🏸 Badminton Abrechnung ({{dateWithWeekday}}, {{timeRange}})',
    '{{venueLine}}Gesamtkosten: {{totalCost}} ({{playerCount}} Spieler · {{perShareCost}} pro Person)',
    '{{playerListBlock}}',
    '{{paymentBlock}}',
    'Bitte kurz Bescheid geben, sobald überwiesen wurde. Danke! 🙌'
  ].join('\n')
}

export const DEFAULT_REMINDER_TEMPLATES: Record<TemplateLang, string> = {
  ko: [
    '안녕하세요 {{playerName}}님! {{date}} 배드민턴 참가비 {{playerAmount}} 정산 안내드립니다.',
    '{{paymentBlock}}',
    '확인 부탁드립니다! 감사합니다 🙌'
  ].join('\n'),
  de: [
    'Hallo {{playerName}}, kurze Erinnerung für Badminton am {{date}}: dein Anteil beträgt {{playerAmount}}.',
    '{{paymentBlock}}',
    'Vielen Dank! 🙌'
  ].join('\n')
}

export const RESERVATION_PLACEHOLDERS = [
  '{{date}}',
  '{{dateWithWeekday}}',
  '{{timeRange}}',
  '{{courtsLabel}}',
  '{{venueName}}',
  '{{organizerName}}',
  '{{organizerSignature}}'
] as const

export const PAYMENT_PLACEHOLDERS = [
  '{{date}}',
  '{{dateWithWeekday}}',
  '{{timeRange}}',
  '{{venueLine}}',
  '{{totalCost}}',
  '{{playerCount}}',
  '{{perShareCost}}',
  '{{outstandingCost}}',
  '{{playerListBlock}}',
  '{{paymentBlock}}'
] as const

const WEEKDAYS_DE = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag']
const WEEKDAYS_KO = ['일', '월', '화', '수', '목', '금', '토']

export function formatSessionDate(dateStr: string, lang: TemplateLang): { short: string; withWeekday: string } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim())
  if (!match) {
    const fallback = dateStr.trim() || (lang === 'de' ? '[Datum]' : '[날짜]')
    return { short: fallback, withWeekday: fallback }
  }

  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const utcDate = new Date(Date.UTC(year, month - 1, day))
  const weekdayIdx = utcDate.getUTCDay()

  if (lang === 'de') {
    const dd = String(day).padStart(2, '0')
    const mm = String(month).padStart(2, '0')
    const short = `${dd}.${mm}.${year}`
    return {
      short,
      withWeekday: `${WEEKDAYS_DE[weekdayIdx]}, den ${short}`
    }
  }

  const short = `${year}.${String(month).padStart(2, '0')}.${String(day).padStart(2, '0')}`
  return {
    short,
    withWeekday: `${year}년 ${month}월 ${day}일 (${WEEKDAYS_KO[weekdayIdx]})`
  }
}

export function formatTimeRange(startTime: string, endTime: string, lang: TemplateLang): string {
  const start = startTime.trim()
  const end = endTime.trim()
  if (start && end) {
    return lang === 'de' ? `${start}–${end} Uhr` : `${start}~${end}`
  }
  if (start) {
    return lang === 'de' ? `${start} Uhr` : start
  }
  return lang === 'de' ? '[Uhrzeit]' : '[시간]'
}

function interpolateTemplate(template: string, vars: Record<string, string>): string {
  const replaced = template.replace(/\{\{(\w+)\}\}/g, (_match, key: string) => {
    return key in vars ? vars[key]! : `{{${key}}}`
  })
  // Collapse 3+ consecutive newlines down to 2 and trim trailing whitespace per line
  return replaced
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export function buildPaymentBlock(
  organizer: OrganizerProfile,
  lang: TemplateLang,
  amountCents: number | undefined,
  includePaypalAmountLink: boolean
): string {
  const lines: string[] = []
  const currency = organizer.defaultCurrency || 'EUR'

  const paypal = formatPaypalPayment(organizer.paypalHandle, amountCents, currency)
  if (paypal.kind === 'link') {
    const target = includePaypalAmountLink && paypal.linkWithAmount
      ? paypal.linkWithAmount
      : paypal.display
    lines.push(`PayPal: ${target}`)
  } else if (paypal.kind === 'email') {
    lines.push(`PayPal: ${paypal.display}`)
  }

  const iban = formatIban(organizer.iban)
  if (iban) {
    const holder = organizer.bankAccountHolder.trim() || organizer.name.trim()
    const bankParts: string[] = []
    if (holder) {
      bankParts.push(lang === 'de' ? `Kontoinhaber: ${holder}` : `예금주: ${holder}`)
    }
    bankParts.push(`IBAN: ${iban}`)
    if (organizer.bic.trim()) {
      bankParts.push(`BIC: ${organizer.bic.trim().toUpperCase()}`)
    }
    if (organizer.bankName.trim()) {
      bankParts.push(lang === 'de' ? `Bank: ${organizer.bankName.trim()}` : `은행: ${organizer.bankName.trim()}`)
    }
    lines.push(lang === 'de' ? 'Überweisung:' : '계좌이체:')
    for (const part of bankParts) {
      lines.push(`- ${part}`)
    }
  }

  if (lines.length === 0) {
    return lang === 'de'
      ? '[Zahlungsdaten im Tab "Organizer" hinterlegen]'
      : '[Organizer 탭에서 PayPal 또는 계좌 정보를 입력해주세요]'
  }

  return lines.join('\n')
}

export function buildMailtoHref(to: string, subject: string, body: string): string {
  const recipient = encodeURIComponent(to.trim()).replace(/%40/g, '@')
  const params = [
    `subject=${encodeURIComponent(subject)}`,
    `body=${encodeURIComponent(body)}`
  ].join('&')
  return `mailto:${recipient}?${params}`
}

export function renderReservationEmail(
  session: BadmintonSession,
  organizer: OrganizerProfile,
  templates: TemplatePreferences,
  lang: TemplateLang = templates.reservationLang
): RenderedReservationEmail {
  const activeTpl = templates.customReservationTemplates[lang] ?? DEFAULT_RESERVATION_TEMPLATES[lang]
  const venueName = session.venueName.trim() || organizer.defaultVenueName.trim()
  const venueEmail = session.venueEmail.trim() || organizer.defaultVenueEmail.trim()
  const { short, withWeekday } = formatSessionDate(session.date, lang)
  const timeRange = formatTimeRange(session.startTime, session.endTime, lang)
  const courts = calculateRequiredCourts(
    session.players.length,
    session.extraCourtForRemainder
  ).courtCount
  const courtsLabel = lang === 'de'
    ? (courts === 1 ? '1 Platz' : `${courts} Plätze`)
    : `${courts}면`

  const signatureLines: string[] = []
  const orgName = organizer.name.trim() || (lang === 'de' ? '[Dein Name]' : '[이름]')
  signatureLines.push(orgName)
  if (organizer.phone.trim()) signatureLines.push(organizer.phone.trim())
  if (organizer.email.trim()) signatureLines.push(organizer.email.trim())

  const vars: Record<string, string> = {
    date: short,
    dateWithWeekday: withWeekday,
    timeRange,
    courtsLabel,
    courtCount: String(courts),
    venueName: venueName || (lang === 'de' ? 'Badminton-Team' : ''),
    venueGreeting: venueName ? `${venueName}-Team` : 'liebes Team',
    venueGreetingKo: venueName ? `, ${venueName} 담당자님` : '',
    organizerName: orgName,
    organizerSignature: signatureLines.join('\n')
  }

  const subject = interpolateTemplate(activeTpl.subject, vars)
  const body = interpolateTemplate(activeTpl.body, vars)

  return {
    to: venueEmail,
    subject,
    body,
    mailtoHref: buildMailtoHref(venueEmail, subject, body)
  }
}

export function renderPaymentMessage(
  session: BadmintonSession,
  finances: SessionFinanceSummary,
  organizer: OrganizerProfile,
  templates: TemplatePreferences,
  lang: TemplateLang = templates.paymentLang
): string {
  const activeTpl = templates.customPaymentTemplates[lang] ?? DEFAULT_PAYMENT_TEMPLATES[lang]
  const currency = organizer.defaultCurrency || 'EUR'
  const venueName = session.venueName.trim() || organizer.defaultVenueName.trim()
  const { short, withWeekday } = formatSessionDate(session.date, lang)
  const timeRange = formatTimeRange(session.startTime, session.endTime, lang)

  const venueLine = venueName
    ? (lang === 'de' ? `Ort: ${venueName}\n` : `장소: ${venueName}\n`)
    : ''

  let playerListBlock = ''
  if (templates.includeStatusInPaymentMessage && session.players.length > 0) {
    const header = lang === 'de' ? 'Teilnehmer:' : '참가자 현황:'
    const rows = session.players.map((player) => {
      const icon = player.paid ? '✅' : '⏳'
      const amount = formatCents(finances.playerAmounts[player.id] ?? 0, currency, lang)
      const shareTag = player.shares !== 1 ? ` (×${player.shares})` : ''
      return `${icon} ${player.name}${shareTag}: ${amount}`
    })
    playerListBlock = `\n${header}\n${rows.join('\n')}\n`
  }

  const paymentBlock = buildPaymentBlock(
    organizer,
    lang,
    finances.costPerShareCents > 0 ? finances.costPerShareCents : undefined,
    templates.includePaypalAmountLink
  )

  const vars: Record<string, string> = {
    date: short,
    dateWithWeekday: withWeekday,
    timeRange,
    venueName,
    venueLine,
    totalCost: formatCents(finances.totalCostCents, currency, lang),
    playerCount: String(finances.playerCount),
    perShareCost: formatCents(finances.costPerShareCents, currency, lang),
    outstandingCost: formatCents(finances.outstandingCents, currency, lang),
    playerListBlock,
    paymentBlock: `\n${paymentBlock}\n`
  }

  return interpolateTemplate(activeTpl, vars)
}

export function renderIndividualReminder(
  session: BadmintonSession,
  player: PlayerEntry,
  amountCents: number,
  organizer: OrganizerProfile,
  templates: TemplatePreferences,
  lang: TemplateLang = templates.paymentLang
): string {
  const activeTpl = templates.customReminderTemplates[lang] ?? DEFAULT_REMINDER_TEMPLATES[lang]
  const currency = organizer.defaultCurrency || 'EUR'
  const { short, withWeekday } = formatSessionDate(session.date, lang)
  const timeRange = formatTimeRange(session.startTime, session.endTime, lang)
  const paymentBlock = buildPaymentBlock(
    organizer,
    lang,
    amountCents > 0 ? amountCents : undefined,
    templates.includePaypalAmountLink
  )

  const vars: Record<string, string> = {
    playerName: player.name,
    playerAmount: formatCents(amountCents, currency, lang),
    date: short,
    dateWithWeekday: withWeekday,
    timeRange,
    paymentBlock: `\n${paymentBlock}\n`
  }

  return interpolateTemplate(activeTpl, vars)
}
