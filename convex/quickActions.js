import { v } from 'convex/values'
import { mutation, query } from './_generated/server'
import { archiveRecord } from './archiveHelpers'

async function logActivity(ctx, log) {
  await ctx.db.insert('activityLogs', {
    actorRole: 'system',
    ...log,
    createdAt: Date.now(),
  })
}

async function requireAdmin(ctx, token) {
  const session = await ctx.db.query('supportSessions')
    .withIndex('by_token', (q) => q.eq('token', token)).first()
  if (!session || session.role !== 'admin' || session.expiresAt < Date.now()) {
    throw new Error('Please sign in again with an administrator account.')
  }
  const admin = await ctx.db.get(session.adminId)
  if (!admin || admin.role !== 'admin' || admin.status !== 'active') throw new Error('Administrator access is required.')
}

export const list = query({
  args: { sessionToken: v.string() },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.sessionToken)
    return await ctx.db
      .query('quickActions')
      .withIndex('by_submittedAt')
      .order('desc')
      .collect()
  },
})

export const create = mutation({
  args: {
    email: v.string(),
    studentId: v.string(),
    lastName: v.string(),
    firstName: v.string(),
    middleInitial: v.optional(v.string()),
    question: v.string(),
    source: v.string(),
    status: v.string(),
  },
  handler: async (ctx, args) => {
    const email = args.email.trim().toLowerCase()
    const studentId = args.studentId.trim()
    const lastName = args.lastName.trim()
    const firstName = args.firstName.trim()
    const middleInitial = args.middleInitial?.trim() ?? ''
    const question = args.question.replace(/\s+/g, ' ').trim()

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || !studentId || !lastName || !firstName || !question) {
      throw new Error('Email, student identity, and question are required.')
    }

    if (email.length > 254 || studentId.length > 30 || !/^[A-Za-z0-9-]{4,30}$/.test(studentId) || lastName.length > 100 || firstName.length > 100 || middleInitial.length > 10 || question.length > 500) {
      throw new Error('Check the details and keep your question under 500 characters.')
    }

    if (args.source !== 'all-grantee-information-header') throw new Error('Invalid request source.')
    const recentRequest = await ctx.db.query('quickActions')
      .withIndex('by_email_submittedAt', q => q.eq('email', email).gte('submittedAt', Date.now() - 60 * 1000))
      .first()
    if (recentRequest) throw new Error('A request was recently submitted with this email. Please wait one minute and try again.')

    const quickActionId = await ctx.db.insert('quickActions', {
      email,
      studentId,
      lastName,
      firstName,
      middleInitial,
      question,
      source: 'all-grantee-information-header',
      status: 'new',
      submittedAt: Date.now(),
    })

    await logActivity(ctx, {
      action: 'quick_action_created',
      actorRole: 'visitor',
      actorId: studentId,
      actorName: `${firstName} ${lastName}`,
      targetType: 'quickActions',
      targetId: String(quickActionId),
      targetLabel: args.source,
      summary: `Quick Action submitted by ${firstName} ${lastName} (${studentId}).`,
    })

    return quickActionId
  },
})

export const clearAll = mutation({
  args: { sessionToken: v.string() },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.sessionToken)
    const messages = await ctx.db.query('quickActions').collect()

    for (const message of messages) {
      await archiveRecord(ctx, {
        record: message,
        sourceLabel: `${message.studentId ?? message.email} / ${message.source}`,
        sourceTable: 'quickActions',
      })
      await ctx.db.delete(message._id)
    }

    if (messages.length > 0) {
      await logActivity(ctx, {
        action: 'quick_actions_cleared',
        actorRole: 'admin',
        targetType: 'quickActions',
        targetLabel: 'Quick Actions',
        summary: `Cleared all ${messages.length} Quick Action message${messages.length === 1 ? '' : 's'}.`,
      })
    }

    return {
      deletedCount: messages.length,
    }
  },
})
