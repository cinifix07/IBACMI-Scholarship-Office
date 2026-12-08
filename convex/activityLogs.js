import { internalMutation, mutation, query } from './_generated/server'
import { v } from 'convex/values'
import { archiveRecord } from './archiveHelpers'
import { requireAdmin } from './billing'

export const list = query({
  args: { sessionToken: v.string() },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.sessionToken)
    return await ctx.db.query('activityLogs').withIndex('by_createdAt').order('desc').take(200)
  },
})

export const clearAll = mutation({
  args: { sessionToken: v.string() },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.sessionToken)
    const logs = await ctx.db.query('activityLogs').collect()

    for (const log of logs) {
      await archiveRecord(ctx, {
        record: log,
        sourceLabel: log.targetLabel ?? log.action,
        sourceTable: 'activityLogs',
      })
      await ctx.db.delete(log._id)
    }

    return {
      deletedCount: logs.length,
    }
  },
})

export const createSystemLog = internalMutation({
  args: {
    action: v.string(),
    summary: v.string(),
    targetLabel: v.optional(v.string()),
    targetType: v.string(),
  },
  handler: async (ctx, args) => {
    await ctx.db.insert('activityLogs', {
      action: args.action,
      actorRole: 'system',
      summary: args.summary,
      targetLabel: args.targetLabel,
      targetType: args.targetType,
      createdAt: Date.now(),
    })
  },
})
