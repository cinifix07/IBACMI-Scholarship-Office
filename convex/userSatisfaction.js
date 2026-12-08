import { paginationOptsValidator } from 'convex/server'
import { v } from 'convex/values'
import { mutation, query } from './_generated/server'
import { requireAdmin } from './billing'

const CONFIG_KEY = 'global'
const DEFAULT_VERSION = 'v1'
const session = { sessionToken: v.string() }
const ADMIN_MODULE_OPTIONS = [
  'Dashboard', 'Grantee Records', 'UniFAST Portal', 'Billing Management', 'Form 2 List',
  'Student Support', 'User Management', 'Documentation',
]
const STUDENT_MODULE_OPTIONS = [
  'UniFAST Student Portal', 'Student Information', 'School ID Upload', 'Student Support Inbox',
]
const SEMESTERS = ['1st Semester', '2nd Semester']

const answersValidator = v.object({
  overallExperience: v.optional(v.number()),
  navigation: v.optional(v.number()),
  findInformation: v.optional(v.number()),
  systemPerformance: v.optional(v.number()),
  featureUsefulness: v.optional(v.number()),
  accessibility: v.optional(v.number()),
  frequentlyUsedModules: v.array(v.string()),
  otherModule: v.optional(v.string()),
  mostHelpfulFeature: v.optional(v.string()),
  encounteredIssues: v.optional(v.boolean()),
  issueDescription: v.optional(v.string()),
  requestedFeatures: v.optional(v.string()),
  visitedOffice: v.optional(v.boolean()),
  officeVisitPurpose: v.array(v.string()),
  otherVisitPurpose: v.optional(v.string()),
  staffProfessionalismRating: v.optional(v.number()),
  serviceSpeedRating: v.optional(v.number()),
  informationClarityRating: v.optional(v.number()),
  overallOfficeRating: v.optional(v.number()),
  officeSuggestions: v.optional(v.string()),
  overallSatisfaction: v.optional(v.number()),
  recommendation: v.optional(v.string()),
  likedFeatures: v.optional(v.string()),
  experiencedDifficulties: v.optional(v.string()),
  improvementSuggestions: v.optional(v.string()),
})

const questionPreview = [
  { title: 'User information', questions: ['Full name, user ID, role, and survey date are filled from the signed-in account.'] },
  { title: 'System usability and experience', questions: ['Overall experience', 'Ease of navigation', 'Finding information', 'System performance', 'Feature usefulness', 'Device accessibility'] },
  { title: 'Features and functionality', questions: ['Frequently used modules', 'Most helpful feature', 'Errors or technical problems', 'Requested features'] },
  { title: 'Office visit and service', questions: ['Office visit status and purpose', 'Staff professionalism', 'Service speed', 'Information clarity', 'Overall office experience', 'Office service suggestions'] },
  { title: 'Overall feedback', questions: ['Overall satisfaction', 'Recommendation', 'What users like', 'Difficulties experienced', 'Improvement suggestions'] },
]

async function surveyActor(ctx, sessionToken) {
  if (!sessionToken || sessionToken.length > 100) throw new Error('Sign in to complete the survey.')
  const sessionRecord = await ctx.db.query('supportSessions').withIndex('by_token', q => q.eq('token', sessionToken)).first()
  if (!sessionRecord || sessionRecord.expiresAt <= Date.now() || !['admin', 'student'].includes(sessionRecord.role)) throw new Error('Your session has expired. Sign in again.')
  const account = await ctx.db.get(sessionRecord.adminId)
  if (!account || account.status !== 'active' || account.role !== sessionRecord.role) throw new Error('An active account is required to use the survey.')
  return account
}

async function surveyConfig(ctx) {
  const config = await ctx.db.query('userSatisfactionConfig').withIndex('by_key', q => q.eq('key', CONFIG_KEY)).first()
  return config || { key: CONFIG_KEY, surveyVersion: DEFAULT_VERSION, isEnabled: true, updatedAt: 0 }
}

function currentSchoolYear() {
  const philippinesNow = new Date(Date.now() + 8 * 60 * 60 * 1000)
  const year = philippinesNow.getUTCFullYear()
  const startYear = philippinesNow.getUTCMonth() >= 5 ? year : year - 1
  return `${startYear}-${startYear + 1}`
}

function accountName(account, granteeRecord) {
  const details = account.studentInformation
  const parts = details
    ? [details.firstName, details.middleInitial, details.lastName]
    : [granteeRecord?.firstName, granteeRecord?.middleName || granteeRecord?.middleInitial, granteeRecord?.lastName]
  const fullName = parts.map(value => String(value ?? '').trim()).filter(Boolean).join(' ')
  return fullName || String(account.name || account.email || 'Registered user').trim()
}

async function surveyIdentity(ctx, account) {
  let granteeRecord
  if (account.role === 'student' && account.schoolId) {
    const records = await ctx.db.query('allinfo').withIndex('by_student_id', q => q.eq('studentId', account.schoolId)).collect()
    granteeRecord = records.sort((a, b) => {
      const yearA = Number(String(a.schoolYear || '').match(/\d{4}/)?.[0] || 0)
      const yearB = Number(String(b.schoolYear || '').match(/\d{4}/)?.[0] || 0)
      return yearB - yearA || (b.uploadedAt || 0) - (a.uploadedAt || 0)
    })[0]
  }
  const name = accountName(account, granteeRecord)
  const userId = String(account.schoolId || account.email || account._id)
  const nameParts = granteeRecord
    ? [granteeRecord.lastName, granteeRecord.firstName, granteeRecord.middleName || granteeRecord.middleInitial]
    : name.split(/\s+/).reverse()
  const normalizedName = name.toLocaleLowerCase().trim()
  const normalizedReverse = nameParts.map(value => String(value ?? '').trim()).filter(Boolean).join(' ').toLocaleLowerCase()
  return {
    userAccountId: account._id,
    userId,
    userName: name,
    userNameSearch: normalizedName,
    userNameReverse: normalizedReverse || normalizedName,
    userRole: account.role,
  }
}

function validateAnswers(answers, complete = false, userRole = 'admin') {
  const ratingFields = [
    'overallExperience', 'navigation', 'findInformation', 'systemPerformance', 'featureUsefulness', 'accessibility', 'overallSatisfaction',
  ]
  const officeRatingFields = ['staffProfessionalismRating', 'serviceSpeedRating', 'informationClarityRating', 'overallOfficeRating']
  for (const field of [...ratingFields, ...officeRatingFields]) {
    const value = answers[field]
    if (value !== undefined && (!Number.isInteger(value) || value < (complete ? 1 : 0) || value > 5)) throw new Error('Ratings must be whole numbers from 1 to 5.')
  }
  const textLimits = {
    otherModule: 100, mostHelpfulFeature: 1000, issueDescription: 2000, requestedFeatures: 2000,
    otherVisitPurpose: 200, officeSuggestions: 2000, likedFeatures: 2000, experiencedDifficulties: 2000, improvementSuggestions: 3000,
  }
  for (const [field, limit] of Object.entries(textLimits)) {
    if (String(answers[field] ?? '').length > limit) throw new Error(`The ${field} answer is too long.`)
  }
  if (answers.frequentlyUsedModules.length > 20 || answers.officeVisitPurpose.length > 10) throw new Error('Choose fewer survey options.')
  const allowedModules = userRole === 'student' ? STUDENT_MODULE_OPTIONS : ADMIN_MODULE_OPTIONS
  if (answers.frequentlyUsedModules.some(module => !allowedModules.includes(module))) throw new Error('Choose only features available to your account.')
  if (answers.recommendation && !['yes', 'no', 'maybe'].includes(answers.recommendation)) throw new Error('Choose a valid recommendation response.')
  if (complete) {
    for (const field of ratingFields) {
      if (!Number.isInteger(answers[field]) || answers[field] < 1 || answers[field] > 5) throw new Error('Complete all system ratings before submitting.')
    }
    if (!answers.frequentlyUsedModules.length && !String(answers.otherModule ?? '').trim()) throw new Error('Choose or describe a feature you use.')
    if (typeof answers.encounteredIssues !== 'boolean') throw new Error('Please answer whether you encountered a technical issue.')
    if (typeof answers.visitedOffice !== 'boolean') throw new Error('Please answer whether you visited the office.')
    if (answers.encounteredIssues && !String(answers.issueDescription ?? '').trim()) throw new Error('Describe the technical issue you encountered.')
    if (answers.visitedOffice) {
      if (!answers.officeVisitPurpose.length && !String(answers.otherVisitPurpose ?? '').trim()) throw new Error('Select or describe the purpose of your office visit.')
      for (const field of officeRatingFields) {
        if (!Number.isInteger(answers[field]) || answers[field] < 1 || answers[field] > 5) throw new Error('Complete all office visit ratings before submitting.')
      }
    }
    if (!['yes', 'no', 'maybe'].includes(answers.recommendation)) throw new Error('Please answer whether you would recommend the system.')
  }
}

function profile(record) {
  return {
    _id: record._id,
    userName: record.userName,
    userId: record.userId,
    userRole: record.userRole,
    surveyVersion: record.surveyVersion,
    completionStatus: record.completionStatus,
    overallRating: record.overallRating,
    visitedOffice: record.visitedOffice,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    submittedAt: record.submittedAt,
    progressStep: record.progressStep ?? 0,
    answers: record.answers,
  }
}

export const myStatus = query({
  args: session,
  handler: async (ctx, args) => {
    const account = await surveyActor(ctx, args.sessionToken)
    const config = await surveyConfig(ctx)
    const identity = await surveyIdentity(ctx, account)
    const survey = await ctx.db.query('userSatisfactionSurveys')
      .withIndex('by_user_version', q => q.eq('userAccountId', account._id).eq('surveyVersion', config.surveyVersion))
      .first()
    return {
      identity: { userName: identity.userName, userId: identity.userId, userRole: identity.userRole },
      surveyVersion: config.surveyVersion,
      isEnabled: config.isEnabled,
      survey: survey ? profile(survey) : null,
    }
  },
})

export const saveProgress = mutation({
  args: { ...session, answers: answersValidator, progressStep: v.number() },
  handler: async (ctx, args) => {
    const account = await surveyActor(ctx, args.sessionToken)
    validateAnswers(args.answers, false, account.role)
    if (!Number.isInteger(args.progressStep) || args.progressStep < 0 || args.progressStep > 4) throw new Error('Invalid survey progress step.')
    const config = await surveyConfig(ctx)
    const existing = await ctx.db.query('userSatisfactionSurveys')
      .withIndex('by_user_version', q => q.eq('userAccountId', account._id).eq('surveyVersion', config.surveyVersion))
      .first()
    if (existing?.completionStatus === 'completed') return { completed: true }
    const identity = await surveyIdentity(ctx, account)
    const now = Date.now()
    if (existing) await ctx.db.patch(existing._id, { ...identity, answers: args.answers, progressStep: args.progressStep, updatedAt: now })
    else await ctx.db.insert('userSatisfactionSurveys', {
      ...identity, surveyVersion: config.surveyVersion, completionStatus: 'draft', answers: args.answers, progressStep: args.progressStep,
      createdAt: now, updatedAt: now,
    })
    return { completed: false, savedAt: now }
  },
})

export const submit = mutation({
  args: { ...session, answers: answersValidator },
  handler: async (ctx, args) => {
    const account = await surveyActor(ctx, args.sessionToken)
    const config = await surveyConfig(ctx)
    if (!config.isEnabled) throw new Error('The survey is currently closed.')
    validateAnswers(args.answers, true, account.role)
    const existing = await ctx.db.query('userSatisfactionSurveys')
      .withIndex('by_user_version', q => q.eq('userAccountId', account._id).eq('surveyVersion', config.surveyVersion))
      .first()
    if (existing?.completionStatus === 'completed') return { success: true, alreadySubmitted: true }
    const identity = await surveyIdentity(ctx, account)
    const now = Date.now()
    const values = {
      ...identity, surveyVersion: config.surveyVersion, completionStatus: 'completed', answers: args.answers,
      overallRating: args.answers.overallSatisfaction, visitedOffice: args.answers.visitedOffice,
      submittedAt: now, updatedAt: now,
    }
    if (existing) await ctx.db.patch(existing._id, values)
    else await ctx.db.insert('userSatisfactionSurveys', { ...values, createdAt: now })
    return { success: true, submittedAt: now }
  },
})

export const getConfiguration = query({
  args: session,
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.sessionToken)
    const config = await surveyConfig(ctx)
    return {
      surveyVersion: config.surveyVersion,
      schoolYear: config.schoolYear,
      semester: config.semester,
      currentSchoolYear: currentSchoolYear(),
      isEnabled: config.isEnabled,
      updatedAt: config.updatedAt,
      sections: questionPreview,
    }
  },
})

export const setAvailability = mutation({
  args: { ...session, isEnabled: v.boolean(), semester: v.optional(v.union(v.literal('1st Semester'), v.literal('2nd Semester'))) },
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx, args.sessionToken)
    if (args.isEnabled && !SEMESTERS.includes(args.semester)) throw new Error('Choose the semester for this survey.')
    const existing = await ctx.db.query('userSatisfactionConfig').withIndex('by_key', q => q.eq('key', CONFIG_KEY)).first()
    const now = Date.now()
    const schoolYear = args.isEnabled ? currentSchoolYear() : existing?.schoolYear
    const semester = args.isEnabled ? args.semester : existing?.semester
    const surveyVersion = args.isEnabled ? `${schoolYear}|${semester}` : existing?.surveyVersion || DEFAULT_VERSION
    const configValues = { isEnabled: args.isEnabled, updatedAt: now, updatedBy: admin._id, surveyVersion, schoolYear, semester }
    if (existing) await ctx.db.patch(existing._id, configValues)
    else await ctx.db.insert('userSatisfactionConfig', { key: CONFIG_KEY, ...configValues })
    await ctx.db.insert('activityLogs', {
      action: args.isEnabled ? 'user_satisfaction_enabled' : 'user_satisfaction_disabled', actorRole: 'admin',
      actorId: String(admin._id), actorName: admin.name, targetType: 'userSatisfaction',
      summary: `User satisfaction survey ${args.isEnabled ? `enabled for ${schoolYear}, ${semester}` : 'disabled'}.`, createdAt: now,
    })
    return { isEnabled: args.isEnabled, surveyVersion, schoolYear, semester }
  },
})

export const adminSummary = query({
  args: session,
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.sessionToken)
    const config = await surveyConfig(ctx)
    const [completed, students, admins] = await Promise.all([
      ctx.db.query('userSatisfactionSurveys')
        .withIndex('by_version_status_submitted', q => q.eq('surveyVersion', config.surveyVersion).eq('completionStatus', 'completed'))
        .collect(),
      ctx.db.query('admins').withIndex('by_role', q => q.eq('role', 'student')).collect(),
      ctx.db.query('admins').withIndex('by_role', q => q.eq('role', 'admin')).collect(),
    ])
    const eligibleUsers = [...students, ...admins].filter(user => user.status === 'active').length
    const overall = [0, 0, 0, 0, 0, 0]
    const usability = [0, 0, 0, 0, 0, 0]
    const performance = [0, 0, 0, 0, 0, 0]
    const accessibility = [0, 0, 0, 0, 0, 0]
    const officeService = [0, 0, 0, 0, 0, 0]
    let overallSum = 0
    let officeSum = 0
    let officeRatingCount = 0
    let officeVisitors = 0
    const add = (distribution, value) => { if (Number.isInteger(value) && value >= 1 && value <= 5) distribution[value] += 1 }
    for (const response of completed) {
      const answers = response.answers
      add(overall, answers.overallSatisfaction)
      if (Number.isInteger(answers.overallSatisfaction)) overallSum += answers.overallSatisfaction
      for (const value of [answers.overallExperience, answers.navigation, answers.findInformation, answers.featureUsefulness]) add(usability, value)
      add(performance, answers.systemPerformance)
      add(accessibility, answers.accessibility)
      if (answers.visitedOffice) {
        officeVisitors += 1
        for (const value of [answers.staffProfessionalismRating, answers.serviceSpeedRating, answers.informationClarityRating, answers.overallOfficeRating]) {
          add(officeService, value)
          if (Number.isInteger(value)) { officeSum += value; officeRatingCount += 1 }
        }
      }
    }
    const ratingAverage = (distribution) => {
      const count = distribution.reduce((sum, value) => sum + value, 0)
      return { average: count ? distribution.reduce((sum, value, rating) => sum + value * rating, 0) / count : 0, count }
    }
    const completedCount = completed.length
    return {
      surveyVersion: config.surveyVersion,
      schoolYear: config.schoolYear,
      semester: config.semester,
      isEnabled: config.isEnabled,
      totalRespondents: completedCount,
      completedSurveys: completedCount,
      pendingSurveys: Math.max(0, eligibleUsers - completedCount),
      eligibleUsers,
      completionRate: eligibleUsers ? completedCount / eligibleUsers : 0,
      averageSatisfaction: completedCount ? overallSum / completedCount : 0,
      officeVisitors,
      averageOfficeSatisfaction: officeRatingCount ? officeSum / officeRatingCount : 0,
      distributions: { overall, usability, performance, accessibility, officeService },
      averages: { usability: ratingAverage(usability), performance: ratingAverage(performance), accessibility: ratingAverage(accessibility), officeService: ratingAverage(officeService) },
    }
  },
})

export const completionStatus = query({
  args: session,
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.sessionToken)
    const config = await surveyConfig(ctx)
    const [completed, students, admins] = await Promise.all([
      ctx.db.query('userSatisfactionSurveys')
        .withIndex('by_version_status_submitted', q => q.eq('surveyVersion', config.surveyVersion).eq('completionStatus', 'completed'))
        .collect(),
      ctx.db.query('admins').withIndex('by_role', q => q.eq('role', 'student')).collect(),
      ctx.db.query('admins').withIndex('by_role', q => q.eq('role', 'admin')).collect(),
    ])
    const eligibleUsers = [...students, ...admins].filter(user => user.status === 'active').length
    return { completed: completed.length, pending: Math.max(0, eligibleUsers - completed.length), eligibleUsers, surveyVersion: config.surveyVersion }
  },
})

export const responses = query({
  args: {
    ...session,
    paginationOpts: paginationOptsValidator,
    search: v.string(),
    userRole: v.union(v.literal('all'), v.literal('student'), v.literal('admin')),
    rating: v.number(),
    startDate: v.string(),
    endDate: v.string(),
    sort: v.union(v.literal('newest'), v.literal('oldest')),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.sessionToken)
    const config = await surveyConfig(ctx)
    const search = args.search.trim().toLocaleLowerCase()
    if (search.length > 100) throw new Error('Name search must be 100 characters or fewer.')
    if (args.rating && (!Number.isInteger(args.rating) || args.rating < 1 || args.rating > 5)) throw new Error('Choose a valid rating filter.')
    const parseDate = (value, endOfDay = false) => {
      if (!value) return undefined
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('Choose a valid survey date filter.')
      const timestamp = Date.parse(`${value}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}Z`)
      if (!Number.isFinite(timestamp)) throw new Error('Choose a valid survey date filter.')
      return timestamp
    }
    const start = parseDate(args.startDate)
    const end = parseDate(args.endDate, true)
    if (start !== undefined && end !== undefined && start > end) throw new Error('Start date must be before the end date.')
    const dateRange = (field, value) => q => {
      let indexRange = q.eq('surveyVersion', config.surveyVersion).eq(field, value)
      if (start !== undefined) indexRange = indexRange.gte('submittedAt', start)
      if (end !== undefined) indexRange = indexRange.lte('submittedAt', end)
      return indexRange
    }
    let request
    if (args.userRole !== 'all') {
      request = ctx.db.query('userSatisfactionSurveys').withIndex('by_version_role_submitted', dateRange('userRole', args.userRole))
    } else if (args.rating) {
      request = ctx.db.query('userSatisfactionSurveys').withIndex('by_version_rating_submitted', dateRange('overallRating', args.rating))
    } else {
      request = ctx.db.query('userSatisfactionSurveys').withIndex('by_version_status_submitted', dateRange('completionStatus', 'completed'))
    }
    request = request.order(args.sort === 'oldest' ? 'asc' : 'desc').filter(q => {
      const predicates = [q.eq(q.field('completionStatus'), 'completed')]
      if (args.userRole !== 'all' && args.rating) predicates.push(q.eq(q.field('overallRating'), args.rating))
      if (search) {
        const upperBound = `${search}\uffff`
        predicates.push(q.or(
          q.and(q.gte(q.field('userNameSearch'), search), q.lt(q.field('userNameSearch'), upperBound)),
          q.and(q.gte(q.field('userNameReverse'), search), q.lt(q.field('userNameReverse'), upperBound)),
        ))
      }
      return q.and(...predicates)
    })
    const page = await request.paginate(args.paginationOpts)
    return { ...page, page: page.page.map(profile) }
  },
})

export const responseById = query({
  args: { ...session, id: v.id('userSatisfactionSurveys') },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.sessionToken)
    const response = await ctx.db.get(args.id)
    if (!response || response.completionStatus !== 'completed') return null
    return profile(response)
  },
})
