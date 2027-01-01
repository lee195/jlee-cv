import { eq } from 'drizzle-orm'
import { createError, defineEventHandler, readBody, setResponseStatus } from 'nuxt/server'
import type { ClubSessionOrganiserDto } from '../../../../../shared/types/club'
import { requireClubDb } from '../../../../db'
import { clubSessions, clubSignups, type ClubSignupRow } from '../../../../db/schema'
import { requireOrganizer } from '../../../../utils/club/auth'
import { ensureClubSettings, loadSessionSignups } from '../../../../utils/club/dbHelpers'
import { projectSessionForOrganizer } from '../../../../utils/club/projection'
import { validateSessionCreateBody } from '../../../../utils/club/validation'

function getTodayIsoDate(): string {
  return new Date().toISOString().slice(0, 10)
}

function shiftIsoDate(isoDate: string, offsetDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number)
  const dt = new Date(Date.UTC(y!, m! - 1, d! + offsetDays))
  return dt.toISOString().slice(0, 10)
}

export default defineEventHandler(async (event): Promise<ClubSessionOrganiserDto> => {
  await requireOrganizer(event)

  const body = await readBody(event)
  const validated = validateSessionCreateBody(body)
  if (!validated.ok) {
    throw createError({ statusCode: 400, statusMessage: validated.error })
  }

  const input = validated.data
  const db = requireClubDb()

  const result = await db.transaction(async (tx) => {
    const settings = await ensureClubSettings(tx)

    let sourceSession: typeof clubSessions.$inferSelect | null = null
    let sourceSignups: ClubSignupRow[] = []

    if (input.duplicateFromSessionId) {
      const [found] = await tx
        .select()
        .from(clubSessions)
        .where(eq(clubSessions.id, input.duplicateFromSessionId))
        .limit(1)

      if (!found) {
        throw createError({ statusCode: 404, statusMessage: 'Source session to duplicate not found' })
      }
      sourceSession = found

      if (input.copyConfirmedPlayers) {
        sourceSignups = (await loadSessionSignups(tx, found.id)).filter(
          (s) => s.state === 'confirmed'
        )
      }
    }

    const baseDate = sourceSession ? sourceSession.date : getTodayIsoDate()
    const computedDate =
      input.date ??
      (input.dateOffsetDays !== undefined
        ? shiftIsoDate(baseDate, input.dateOffsetDays)
        : sourceSession
          ? shiftIsoDate(sourceSession.date, 7)
          : baseDate)

    const [created] = await tx
      .insert(clubSessions)
      .values({
        title: input.title ?? sourceSession?.title ?? '',
        date: computedDate,
        startTime: input.startTime ?? sourceSession?.startTime ?? settings.defaultStartTime,
        endTime: input.endTime ?? sourceSession?.endTime ?? settings.defaultEndTime,
        venueName: input.venueName ?? sourceSession?.venueName ?? settings.defaultVenueName,
        status: input.status ?? 'draft',
        signupCutoffAt: input.signupCutoffAt !== undefined ? input.signupCutoffAt : null,
        maxPlayers:
          input.maxPlayers !== undefined
            ? input.maxPlayers
            : (sourceSession?.maxPlayers ?? null),
        extraCourtForRemainder:
          input.extraCourtForRemainder ?? sourceSession?.extraCourtForRemainder ?? false,
        costPerCourtCents:
          input.costPerCourtCents ??
          sourceSession?.costPerCourtCents ??
          settings.defaultCostPerCourtCents,
        extraCostCents: input.extraCostCents ?? 0,
        extraCostNote: input.extraCostNote ?? '',
        roundingMode:
          input.roundingMode ?? sourceSession?.roundingMode ?? settings.defaultRoundingMode,
        allowGuests:
          input.allowGuests ?? sourceSession?.allowGuests ?? settings.defaultAllowGuests,
        maxGuestsPerMember:
          input.maxGuestsPerMember ??
          sourceSession?.maxGuestsPerMember ??
          settings.defaultMaxGuestsPerMember
      })
      .returning()

    let copiedSignups: ClubSignupRow[] = []
    if (sourceSignups.length > 0) {
      const now = new Date()
      copiedSignups = await tx
        .insert(clubSignups)
        .values(
          sourceSignups.map((s) => ({
            sessionId: created!.id,
            memberId: s.memberId,
            displayName: s.displayName,
            guestCount: s.guestCount,
            sharesOverride: s.sharesOverride,
            state: 'confirmed' as const,
            isOrganizer: s.isOrganizer,
            paid: s.isOrganizer,
            paidAt: s.isOrganizer ? now : null
          }))
        )
        .returning()
    }

    return {
      session: created!,
      signups: copiedSignups,
      currency: settings.defaultCurrency
    }
  })

  setResponseStatus(event, 201)
  return projectSessionForOrganizer(result.session, result.signups, result.currency)
})
