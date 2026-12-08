import { query } from './_generated/server'
import { v } from 'convex/values'

// Never trust a role read from browser storage. No private profile is returned.
export const identity = query({
  args: { sessionToken: v.optional(v.string()) },
  handler: async (ctx, { sessionToken }) => {
    const visitor = { role: 'visitor', accountId: null, expiresAt: null }
    if (!sessionToken || sessionToken.length > 100) return visitor
    const session = await ctx.db.query('supportSessions').withIndex('by_token', q => q.eq('token', sessionToken)).first()
    if (!session || session.expiresAt <= Date.now() || !['student', 'admin'].includes(session.role)) return visitor
    const account = await ctx.db.get(session.adminId)
    if (!account || account.role !== session.role || account.status !== 'active') return visitor
    return { role: account.role, accountId: String(account._id), expiresAt: session.expiresAt }
  },
})
