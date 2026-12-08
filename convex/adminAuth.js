import { v } from 'convex/values'
import { archiveRecord } from './archiveHelpers'
import { action, internalMutation, internalQuery, mutation, query } from './_generated/server'
import { internal } from './_generated/api'
import { requireStudentOwnership, requireProfileEditable } from './studentProfileAuth'
import { requireAdmin } from './billing'
import { studentAccountView } from './studentAccountRules'
import { hashPassword, verifyPassword } from './passwords'
import { isValidPhilippinePhoneNumber, normalizePhilippinePhoneNumber } from './phoneNumbers'

async function logActivity(ctx, log) {
  await ctx.db.insert('activityLogs', {
    actorRole: 'system',
    ...log,
    createdAt: Date.now(),
  })
}

function normalizePhoneNumber(phoneNumber) {
  return normalizePhilippinePhoneNumber(phoneNumber)
}

function isValidPhoneNumber(phoneNumber) {
  return isValidPhilippinePhoneNumber(phoneNumber)
}

function meetsRecoveryPasswordRules(password) {
  return password.length >= 8 && /[A-Za-z]/.test(password) && /\d/.test(password) && /[^A-Za-z0-9\s]/.test(password)
}

function generateOtp() {
  const value = crypto.getRandomValues(new Uint32Array(1))[0] % 900000
  return String(value + 100000)
}

async function hashOtp(otp) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(otp)))
  return Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('')
}

async function loginThrottleKey(identifier) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(identifier)))
  return Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('')
}

async function isLoginThrottled(ctx, key) {
  const entry = await ctx.db.query('loginThrottles').withIndex('by_key', q => q.eq('key', key)).first()
  return Boolean(entry?.blockedUntil && entry.blockedUntil > Date.now())
}

async function recordFailedLogin(ctx, key) {
  const now = Date.now()
  const entry = await ctx.db.query('loginThrottles').withIndex('by_key', q => q.eq('key', key)).first()
  if (!entry || now - entry.windowStartedAt >= 15 * 60 * 1000) {
    const values = { key, attempts: 1, windowStartedAt: now, blockedUntil: undefined }
    if (entry) await ctx.db.patch(entry._id, values)
    else await ctx.db.insert('loginThrottles', values)
    return
  }
  const attempts = entry.attempts + 1
  await ctx.db.patch(entry._id, { attempts, blockedUntil: attempts >= 8 ? now + 15 * 60 * 1000 : undefined })
}

export const listStudentAccounts = query({
  args: { sessionToken: v.string() },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.sessionToken)
    const admins = await ctx.db
      .query('admins')
      .withIndex('by_role', (queryBuilder) => queryBuilder.eq('role', 'student'))
      .collect()

    return Promise.all(admins.map(async account => {
      const studentId = account.schoolId?.trim()
      if (!studentId) return studentAccountView(account)
      const [records, applicants] = await Promise.all([
        ctx.db.query('allinfo').withIndex('by_student_id', q => q.eq('studentId', studentId)).collect(),
        ctx.db.query('applicants').withIndex('by_student_id_application_year', q => q.eq('studentId', studentId)).collect(),
      ])
      return studentAccountView(account, records, applicants)
    }))
  },
})

export const updateStudentAccount = mutation({
  args: {
    sessionToken: v.string(),
    id: v.id('admins'),
    email: v.string(),
    phoneNumber: v.string(),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.sessionToken)
    const account = await ctx.db.get(args.id)
    const email = args.email.trim().toLowerCase()
    const phoneNumber = normalizePhoneNumber(args.phoneNumber)

    if (!account || account.role !== 'student') {
      return { success: false, message: 'Student account not found.' }
    }

    if (!/^\S+@\S+\.\S+$/.test(email)) {
      return { success: false, message: 'Please enter a valid email address.' }
    }

    if (!isValidPhoneNumber(phoneNumber)) {
      return {
        success: false,
        message: 'Please enter a valid phone number. Example: 09123456789 or +639123456789.',
      }
    }

    const matchingEmail = await ctx.db
      .query('admins')
      .withIndex('by_email', (queryBuilder) => queryBuilder.eq('email', email))
      .first()

    if (matchingEmail && matchingEmail._id !== args.id) {
      return { success: false, message: 'Another account already uses this email address.' }
    }

    await ctx.db.patch(args.id, { email, phoneNumber, updatedAt: Date.now() })
    await logActivity(ctx, {
      action: 'student_account_updated',
      actorRole: 'admin',
      targetType: 'admins',
      targetId: String(args.id),
      targetLabel: account.schoolId ?? email,
      summary: `Admin updated the account for ${account.schoolId ?? email}.`,
    })

    return { success: true, message: 'User account updated successfully.' }
  },
})

export const deleteStudentAccount = mutation({
  args: { id: v.id('admins'), sessionToken: v.string() },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.sessionToken)
    const account = await ctx.db.get(args.id)

    if (!account || account.role !== 'student') {
      return { success: false, message: 'Student account not found.' }
    }

    await archiveRecord(ctx, {
      record: account,
      sourceLabel: account.schoolId ?? account.email,
      sourceTable: 'admins',
    })
    await ctx.db.delete(args.id)
    await logActivity(ctx, {
      action: 'student_account_deleted',
      actorRole: 'admin',
      targetType: 'admins',
      targetId: String(args.id),
      targetLabel: account.schoolId ?? account.email,
      summary: `Admin deleted the account for ${account.schoolId ?? account.email}.`,
    })

    return { success: true, message: 'User account deleted successfully.' }
  },
})

export const authorizeDriveFileDownload = internalQuery({
  args: { sessionToken: v.string(), fileId: v.string() },
  handler: async (ctx, { sessionToken, fileId }) => {
    await requireAdmin(ctx, sessionToken)
    if (!/^[A-Za-z0-9_-]{10,128}$/.test(fileId)) return false
    const [records, applicants] = await Promise.all([
      ctx.db.query('allinfo').collect(),
      ctx.db.query('applicants').collect(),
    ])
    const urls = [
      ...records.map(record => record.frontIdUrl),
      ...applicants.flatMap(applicant => [applicant.psaFileUrl, applicant.schoolIdFileUrl, applicant.corFileUrl, applicant.pwdIdFileUrl, applicant.fourPsFileUrl]),
    ]
    return urls.some(value => {
      const match = String(value ?? '').match(/\/file\/d\/([^/?#]+)/i)
      return match?.[1] === fileId
    })
  },
})

async function findRecoveryAccount(ctx, args) {
  const email = args.email?.trim().toLowerCase() ?? ''
  const schoolId = args.schoolId?.trim() ?? ''

  if (email && schoolId) {
    return {
      error: 'Use either email address or School ID, not both.',
    }
  }

  if (!email && !schoolId) {
    return {
      error: 'Email address or School ID is required.',
    }
  }

  if (email) {
    const admin = await ctx.db
      .query('admins')
      .withIndex('by_email', (queryBuilder) => queryBuilder.eq('email', email))
      .first()

    return { admin }
  }

  const admin = await ctx.db
    .query('admins')
    .withIndex('by_school_id', (queryBuilder) => queryBuilder.eq('schoolId', schoolId))
    .first()

  return { admin }
}

export const login = mutation({
  args: {
    email: v.optional(v.string()),
    schoolId: v.optional(v.string()),
    password: v.string(),
  },
  handler: async (ctx, args) => {
    const email = args.email?.trim().toLowerCase() ?? ''
    const schoolId = args.schoolId?.trim() ?? ''
    const password = args.password

    if ((!email && !schoolId) || !password) {
      return {
        success: false,
        message: 'Email or School ID and password are required.',
      }
    }
    if (email && (email.length > 254 || !/^\S+@\S+\.\S{2,}$/.test(email))) {
      return { success: false, message: 'Enter a valid registered email address.' }
    }
    if (schoolId && !/^[A-Za-z0-9-]{4,30}$/.test(schoolId)) {
      return { success: false, message: 'Enter a valid School ID.' }
    }
    if (password.length > 256) return { success: false, message: 'Password is too long.' }

    const throttleKey = await loginThrottleKey(email ? `email:${email}` : `school:${schoolId.toLowerCase()}`)
    if (await isLoginThrottled(ctx, throttleKey)) {
      return { success: false, message: 'Too many unsuccessful sign-in attempts. Please wait 15 minutes and try again.' }
    }

    const admin = email
      ? await ctx.db
          .query('admins')
          .withIndex('by_email', (queryBuilder) => queryBuilder.eq('email', email))
          .first()
      : await ctx.db
          .query('admins')
          .withIndex('by_school_id', (queryBuilder) => queryBuilder.eq('schoolId', schoolId))
          .first()

    if (!admin && schoolId) {
      const eligibleStudent = await ctx.db
        .query('allinfo')
        .withIndex('by_student_id', (queryBuilder) => queryBuilder.eq('studentId', schoolId))
        .first()

      if (!eligibleStudent) {
        await recordFailedLogin(ctx, throttleKey)
        return {
          success: false,
          code: 'STUDENT_ID_NOT_ELIGIBLE',
          message: 'This School ID was not found in the official student records. You are not eligible to use this web-based portal. Please contact the IBACMI Scholarship Office.',
        }
      }

      await recordFailedLogin(ctx, throttleKey)
      return {
        success: false,
        code: 'STUDENT_ACCOUNT_NOT_REGISTERED',
        message: 'You do not have an account yet. Please create an account to continue.',
      }
    }

    if (admin?.role === 'admin' && admin.email === 'admin@ibacmi.edu.ph' && !admin.password.startsWith('pbkdf2-sha256-v1$')) {
      await ctx.db.patch(admin._id, { status: 'disabled', updatedAt: Date.now() })
      await recordFailedLogin(ctx, throttleKey)
      return {
        success: false,
        message: 'This administrator account must be securely reset before it can be used. Contact the system administrator.',
      }
    }

    const passwordCheck = admin ? await verifyPassword(password, admin.password) : { matches: false }
    if (!admin || !passwordCheck.matches || admin.status !== 'active') {
      if (admin) await recordFailedLogin(ctx, throttleKey)
      return {
        success: false,
        message: 'Invalid email or School ID and password. Please check your details and try again.',
      }
    }

    if (passwordCheck.needsUpgrade) {
      await ctx.db.patch(admin._id, { password: await hashPassword(password), updatedAt: Date.now() })
    }
    const throttleEntry = await ctx.db.query('loginThrottles').withIndex('by_key', q => q.eq('key', throttleKey)).first()
    if (throttleEntry) await ctx.db.delete(throttleEntry._id)

    const sessionToken = `${crypto.randomUUID()}${crypto.randomUUID()}`
    const now = Date.now()
    await ctx.db.insert('supportSessions', {
      token: sessionToken,
      adminId: admin._id,
      role: admin.role,
      createdAt: now,
      expiresAt: now + (admin.role === 'admin' ? 8 * 60 * 60 * 1000 : 30 * 24 * 60 * 60 * 1000),
    })

    return {
      success: true,
      admin: {
        id: admin._id,
        email: admin.email,
        schoolId: admin.schoolId ?? '',
        phoneNumber: admin.phoneNumber ?? '',
        currentAddress: admin.currentAddress ?? '',
        facebookProfileUrl: admin.facebookProfileUrl ?? '',
        name: admin.name,
        role: admin.role,
        sessionToken,
      },
    }
  },
})

export const prepareRegistrationOtp = internalMutation({
  args: {
    email: v.string(),
    schoolId: v.string(),
    phoneNumber: v.string(),
  },
  handler: async (ctx, args) => {
    const email = args.email.trim().toLowerCase()
    const schoolId = args.schoolId.trim()
    const phoneNumber = normalizePhoneNumber(args.phoneNumber)

    if (!/^\S+@\S+\.\S{2,}$/.test(email) || email.length > 254 || !/^[A-Za-z0-9-]{4,30}$/.test(schoolId) || args.phoneNumber.length > 20) {
      return { success: false }
    }

    if (!isValidPhoneNumber(phoneNumber)) return { success: false }

    // Perform all identity checks in this mutation so duplicate checks and insertion
    // share a transaction. Never disclose which identity check failed publicly.
    const [matchingStudentRecord, existingEmail, existingSchoolId] = await Promise.all([
      ctx.db
        .query('allinfo')
        .withIndex('by_student_id', (queryBuilder) => queryBuilder.eq('studentId', schoolId))
        .first(),
      ctx.db
        .query('admins')
        .withIndex('by_email', (queryBuilder) => queryBuilder.eq('email', email))
        .first(),
      ctx.db
        .query('admins')
        .withIndex('by_school_id', (queryBuilder) => queryBuilder.eq('schoolId', schoolId))
        .first(),
    ])

    const now = Date.now()
    if (!matchingStudentRecord || existingEmail || existingSchoolId) return { success: false }

    const existingOtp = await ctx.db.query('registrationOtps').withIndex('by_school_id', q => q.eq('schoolId', schoolId)).first()
    if (existingOtp?.lastSentAt && now - existingOtp.lastSentAt < 60000) return { success: false, rateLimited: true }
    const withinHourlyWindow = existingOtp?.windowStartedAt && now - existingOtp.windowStartedAt < 60 * 60 * 1000
    if (withinHourlyWindow && existingOtp.requests >= 5) return { success: false, rateLimited: true }

    const otp = generateOtp()
    const values = {
      schoolId, email, phoneNumber, otpHash: await hashOtp(otp),
      expiresAt: now + 10 * 60 * 1000, attempts: 0, lastSentAt: now,
      windowStartedAt: withinHourlyWindow ? existingOtp.windowStartedAt : now,
      requests: withinHourlyWindow ? existingOtp.requests + 1 : 1, updatedAt: now,
    }
    if (existingOtp) await ctx.db.patch(existingOtp._id, values)
    else await ctx.db.insert('registrationOtps', values)
    return { success: true, email, otp, schoolId }
  },
})

export const clearRegistrationOtp = internalMutation({
  args: { schoolId: v.string() },
  handler: async (ctx, { schoolId }) => {
    const entry = await ctx.db.query('registrationOtps').withIndex('by_school_id', q => q.eq('schoolId', schoolId)).first()
    if (entry) await ctx.db.delete(entry._id)
  },
})

export const requestRegistrationOtp = action({
  args: { email: v.string(), schoolId: v.string(), phoneNumber: v.string() },
  handler: async (ctx, args) => {
    const deliveryUrl = globalThis.process?.env.OTP_DELIVERY_URL
    const deliverySecret = globalThis.process?.env.OTP_DELIVERY_SECRET
    let parsedUrl
    try { parsedUrl = new URL(deliveryUrl) } catch { parsedUrl = null }
    if (!parsedUrl || parsedUrl.protocol !== 'https:' || !deliverySecret) {
      return { success: false, message: 'Email verification is temporarily unavailable. Please contact the IBACMI Scholarship Office.' }
    }
    const prepared = await ctx.runMutation(internal.adminAuth.prepareRegistrationOtp, args)
    if (!prepared.success) {
      return { success: false, rateLimited: prepared.rateLimited, message: prepared.rateLimited ? 'Please wait before requesting another code.' : 'Dili makompleto ang pagrehistro gamit niini nga mga detalye. Palihog i-check ang imong impormasyon, pag-login o gamita ang Forgot Password kung naa na kay account, o kontaka ang Scholarship Office.' }
    }
    try {
      const response = await fetch(parsedUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${deliverySecret}` },
        body: JSON.stringify({
          to: prepared.email,
          subject: 'Your IBACMI Scholarship Office account verification code',
          message: `Your IBACMI Scholarship Office account verification code is ${prepared.otp}. It expires in 10 minutes. If you did not request this code, you can ignore this email.`,
          secret: deliverySecret,
        }),
        signal: AbortSignal.timeout(8000),
      })
      const deliveryResult = await response.json().catch(() => null)
      if (!response.ok || deliveryResult?.success !== true) throw new Error('OTP email delivery failed.')
    } catch {
      await ctx.runMutation(internal.adminAuth.clearRegistrationOtp, { schoolId: prepared.schoolId })
      return { success: false, message: 'Unable to deliver the verification code right now. Please try again later or contact the IBACMI Scholarship Office.' }
    }
    return { success: true, message: 'A verification code was sent to your email. It expires in 10 minutes.' }
  },
})

export const completeRegistrationWithOtp = mutation({
  args: { email: v.string(), schoolId: v.string(), phoneNumber: v.string(), password: v.string(), otp: v.string() },
  handler: async (ctx, args) => {
    const email = args.email.trim().toLowerCase()
    const schoolId = args.schoolId.trim()
    const phoneNumber = normalizePhoneNumber(args.phoneNumber)
    const password = args.password
    const otp = args.otp.trim()
    if (!/^\S+@\S+\.\S{2,}$/.test(email) || email.length > 254 || !/^[A-Za-z0-9-]{4,30}$/.test(schoolId) || args.phoneNumber.length > 20 || password.length > 256 || !/^\d{6}$/.test(otp) || !isValidPhoneNumber(phoneNumber) || !meetsRecoveryPasswordRules(password)) {
      return { success: false, message: 'Check your information and try again.' }
    }

    const otpEntry = await ctx.db.query('registrationOtps').withIndex('by_school_id', q => q.eq('schoolId', schoolId)).first()
    if (!otpEntry || otpEntry.email !== email || otpEntry.phoneNumber !== phoneNumber || otpEntry.expiresAt < Date.now() || otpEntry.attempts >= 5) {
      return { success: false, message: 'Verification code is invalid or expired. Request a new code and try again.' }
    }
    if (await hashOtp(otp) !== otpEntry.otpHash) {
      const attempts = otpEntry.attempts + 1
      if (attempts >= 5) await ctx.db.delete(otpEntry._id)
      else await ctx.db.patch(otpEntry._id, { attempts, updatedAt: Date.now() })
      return { success: false, message: 'Verification code is invalid or expired. Request a new code and try again.' }
    }

    const [matchingStudentRecord, existingEmail, existingSchoolId] = await Promise.all([
      ctx.db.query('allinfo').withIndex('by_student_id', q => q.eq('studentId', schoolId)).first(),
      ctx.db.query('admins').withIndex('by_email', q => q.eq('email', email)).first(),
      ctx.db.query('admins').withIndex('by_school_id', q => q.eq('schoolId', schoolId)).first(),
    ])
    if (!matchingStudentRecord || existingEmail || existingSchoolId) {
      await ctx.db.delete(otpEntry._id)
      return { success: false, message: 'Dili makompleto ang pagrehistro gamit niini nga mga detalye. Palihog i-check ang imong impormasyon, pag-login o gamita ang Forgot Password kung naa na kay account, o kontaka ang Scholarship Office.' }
    }

    const now = Date.now()
    const adminId = await ctx.db.insert('admins', {
      email, schoolId, phoneNumber, password: await hashPassword(password),
      name: email.split('@')[0] || schoolId, role: 'student', status: 'active', createdAt: now, updatedAt: now,
    })
    await ctx.db.delete(otpEntry._id)
    const sessionToken = `${crypto.randomUUID()}${crypto.randomUUID()}`
    await ctx.db.insert('supportSessions', { token: sessionToken, adminId, role: 'student', createdAt: now, expiresAt: now + 30 * 24 * 60 * 60 * 1000 })
    await logActivity(ctx, { action: 'student_registered', actorRole: 'student', actorId: schoolId, actorName: email, targetType: 'admins', targetId: String(adminId), targetLabel: schoolId, summary: `Student account registered for School ID ${schoolId}.` })
    return { success: true, admin: { id: adminId, email, schoolId, phoneNumber, currentAddress: '', facebookProfileUrl: '', name: email.split('@')[0] || schoolId, role: 'student', sessionToken } }
  },
})

export const preparePasswordResetOtp = internalMutation({
  args: {
    email: v.optional(v.string()),
    schoolId: v.optional(v.string()),
    phoneNumber: v.string(),
  },
  handler: async (ctx, args) => {
    const phoneNumber = normalizePhoneNumber(args.phoneNumber)

    if (args.email && args.email.length > 254 || args.schoolId && !/^[A-Za-z0-9-]{4,30}$/.test(args.schoolId.trim()) || args.phoneNumber.length > 20) {
      return { matched: false }
    }

    if (!phoneNumber || !isValidPhoneNumber(phoneNumber)) return { matched: false }

    const { admin, error } = await findRecoveryAccount(ctx, args)

    if (error || !admin || admin.status !== 'active') return { matched: false }
    if (!admin.phoneNumber || normalizePhoneNumber(admin.phoneNumber) !== phoneNumber) return { matched: false }
    const registeredEmail = String(admin.email || '').trim().toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(registeredEmail)) return { matched: false }

    const now = Date.now()
    if (admin.resetPasswordOtpLastSentAt && now - admin.resetPasswordOtpLastSentAt < 60000) {
      return { matched: false, rateLimited: true }
    }
    const withinHourlyWindow = admin.resetPasswordOtpWindowStartedAt && now - admin.resetPasswordOtpWindowStartedAt < 60 * 60 * 1000
    if (withinHourlyWindow && (admin.resetPasswordOtpRequests ?? 0) >= 5) return { matched: false, rateLimited: true }
    const resetRequests = withinHourlyWindow ? (admin.resetPasswordOtpRequests ?? 0) + 1 : 1

    const otp = generateOtp()
    const expiresAt = now + 10 * 60 * 1000

    await ctx.db.patch(admin._id, {
      resetPasswordOtp: undefined,
      resetPasswordOtpHash: await hashOtp(otp),
      resetPasswordOtpExpiresAt: expiresAt,
      resetPasswordOtpLastSentAt: now,
      resetPasswordOtpWindowStartedAt: withinHourlyWindow ? admin.resetPasswordOtpWindowStartedAt : now,
      resetPasswordOtpRequests: resetRequests,
      resetPasswordOtpAttempts: 0,
      updatedAt: now,
    })

    return { matched: true, adminId: admin._id, email: registeredEmail, otp }
  },
})

export const clearPasswordResetOtp = internalMutation({
  args: { adminId: v.id('admins') },
  handler: async (ctx, { adminId }) => {
    const admin = await ctx.db.get(adminId)
    if (admin) await ctx.db.patch(adminId, { resetPasswordOtp: undefined, resetPasswordOtpHash: undefined, resetPasswordOtpExpiresAt: undefined })
  },
})

export const requestPasswordResetOtp = action({
  args: {
    email: v.optional(v.string()),
    schoolId: v.optional(v.string()),
    phoneNumber: v.string(),
  },
  handler: async (ctx, args) => {
    const deliveryUrl = globalThis.process?.env.OTP_DELIVERY_URL
    const deliverySecret = globalThis.process?.env.OTP_DELIVERY_SECRET
    let parsedUrl
    try { parsedUrl = new URL(deliveryUrl) } catch { parsedUrl = null }
    if (!parsedUrl || parsedUrl.protocol !== 'https:' || !deliverySecret) {
      return { success: false, message: 'Password recovery is temporarily unavailable. Please contact the IBACMI Scholarship Office.' }
    }

    const prepared = await ctx.runMutation(internal.adminAuth.preparePasswordResetOtp, args)
    if (prepared.matched) {
      try {
        const response = await fetch(parsedUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${deliverySecret}` },
          body: JSON.stringify({
            to: prepared.email,
            subject: 'Your IBACMI Scholarship Office password reset code',
            message: `Your IBACMI Scholarship Office password reset code is ${prepared.otp}. It expires in 10 minutes. If you did not request this code, you can ignore this email.`,
            secret: deliverySecret,
          }),
          signal: AbortSignal.timeout(8000),
        })
        const deliveryResult = await response.json().catch(() => null)
        if (!response.ok || deliveryResult?.success !== true) throw new Error('OTP email delivery failed.')
      } catch {
        await ctx.runMutation(internal.adminAuth.clearPasswordResetOtp, { adminId: prepared.adminId })
        return { success: false, message: 'Unable to deliver the verification code right now. Please contact the IBACMI Scholarship Office.' }
      }
    }

    return { success: true, message: 'If the account details match, a verification code has been sent to the registered email address. It expires in 10 minutes.' }
  },
})

export const changePasswordWithOtp = mutation({
  args: {
    email: v.optional(v.string()),
    schoolId: v.optional(v.string()),
    phoneNumber: v.string(),
    otp: v.string(),
    newPassword: v.string(),
  },
  handler: async (ctx, args) => {
    const phoneNumber = normalizePhoneNumber(args.phoneNumber)
    const otp = args.otp.trim()
    const newPassword = args.newPassword

    if (!phoneNumber || !/^\d{6}$/.test(otp) || !newPassword || newPassword.length > 256) {
      return {
        success: false,
        message: 'Phone number, OTP, and new password are required.',
      }
    }

    if (!isValidPhoneNumber(phoneNumber)) {
      return {
        success: false,
        message: 'Please enter a valid phone number. Example: 09123456789 or +639123456789.',
      }
    }

    if (!meetsRecoveryPasswordRules(newPassword)) {
      return {
        success: false,
        message: 'Use at least 8 characters, including a letter, a number, and a special character.',
      }
    }

    const { admin, error } = await findRecoveryAccount(ctx, args)

    if (error) {
      return {
        success: false,
        message: error,
      }
    }

    if (!admin || admin.status !== 'active') {
      return {
        success: false,
        message: 'No active account found for the provided information.',
      }
    }

    if (!admin.phoneNumber || normalizePhoneNumber(admin.phoneNumber) !== phoneNumber) {
      return {
        success: false,
        message: 'Phone number does not match the registered account.',
      }
    }

    if ((admin.resetPasswordOtpAttempts ?? 0) >= 5 || !admin.resetPasswordOtpExpiresAt || admin.resetPasswordOtpExpiresAt < Date.now()) {
      return { success: false, message: 'Verification code is invalid or expired. Please request a new code.' }
    }

    const otpMatches = admin.resetPasswordOtpHash
      ? await hashOtp(otp) === admin.resetPasswordOtpHash
      : admin.resetPasswordOtp === otp
    if (!otpMatches) {
      const attempts = (admin.resetPasswordOtpAttempts ?? 0) + 1
      await ctx.db.patch(admin._id, {
        resetPasswordOtpAttempts: attempts,
        ...(attempts >= 5 ? { resetPasswordOtpHash: undefined, resetPasswordOtp: undefined, resetPasswordOtpExpiresAt: undefined } : {}),
      })
      return { success: false, message: 'Verification code is invalid or expired. Please request a new code.' }
    }

    await ctx.db.patch(admin._id, {
      password: await hashPassword(newPassword),
      resetPasswordOtp: undefined,
      resetPasswordOtpHash: undefined,
      resetPasswordOtpExpiresAt: undefined,
      resetPasswordOtpLastSentAt: undefined,
      resetPasswordOtpWindowStartedAt: undefined,
      resetPasswordOtpRequests: undefined,
      resetPasswordOtpAttempts: undefined,
      updatedAt: Date.now(),
    })

    await logActivity(ctx, {
      action: 'password_changed',
      actorRole: admin.role,
      actorId: admin.schoolId ?? admin.email,
      actorName: admin.name,
      targetType: 'admins',
      targetId: String(admin._id),
      targetLabel: admin.schoolId ?? admin.email,
      summary: `Password changed for ${admin.schoolId ?? admin.email}.`,
    })

    return {
      success: true,
      message: 'Password changed successfully. You can now login with your new password.',
    }
  },
})

export const updateStudentPhoneNumber = mutation({
  args: {
    sessionToken: v.string(),
    schoolId: v.string(),
    phoneNumber: v.string(),
  },
  handler: async (ctx, args) => {
    const studentAccount = await requireStudentOwnership(ctx, args.sessionToken, args.schoolId)
    await requireProfileEditable(ctx, studentAccount)
    const schoolId = args.schoolId.trim()
    const phoneNumber = normalizePhoneNumber(args.phoneNumber)

    if (!schoolId || !phoneNumber) {
      return {
        success: false,
        message: 'School ID and phone number are required.',
      }
    }

    if (!isValidPhoneNumber(phoneNumber)) {
      return {
        success: false,
        message: 'Please enter a valid phone number. Example: 09123456789 or +639123456789.',
      }
    }

    const admin = await ctx.db
      .query('admins')
      .withIndex('by_school_id', (queryBuilder) => queryBuilder.eq('schoolId', schoolId))
      .first()

    if (!admin || admin.role !== 'student' || admin.status !== 'active') {
      return {
        success: false,
        message: 'No active student account found for this School ID.',
      }
    }

    await ctx.db.patch(admin._id, {
      phoneNumber,
      updatedAt: Date.now(),
    })

    await logActivity(ctx, {
      action: 'student_phone_updated',
      actorRole: 'student',
      actorId: admin.schoolId ?? schoolId,
      actorName: admin.name,
      targetType: 'admins',
      targetId: String(admin._id),
      targetLabel: admin.schoolId ?? schoolId,
      summary: `Student updated phone number for ${admin.schoolId ?? schoolId}.`,
    })

    return {
      success: true,
      admin: {
        id: admin._id,
        email: admin.email,
        schoolId: admin.schoolId ?? '',
        phoneNumber,
        currentAddress: admin.currentAddress ?? '',
        facebookProfileUrl: admin.facebookProfileUrl ?? '',
        name: admin.name,
        role: admin.role,
      },
      message: 'Phone number updated successfully.',
    }
  },
})

export const updateStudentCurrentAddress = mutation({
  args: {
    sessionToken: v.string(),
    schoolId: v.string(),
    currentAddress: v.string(),
  },
  handler: async (ctx, args) => {
    const studentAccount = await requireStudentOwnership(ctx, args.sessionToken, args.schoolId)
    await requireProfileEditable(ctx, studentAccount)
    const schoolId = args.schoolId.trim()
    const currentAddress = args.currentAddress.trim()

    if (!schoolId || !currentAddress) {
      return {
        success: false,
        message: 'School ID and current address are required.',
      }
    }

    if (currentAddress.length < 8) {
      return {
        success: false,
        message: 'Current address must be at least 8 characters.',
      }
    }

    const admin = await ctx.db
      .query('admins')
      .withIndex('by_school_id', (queryBuilder) => queryBuilder.eq('schoolId', schoolId))
      .first()

    if (!admin || admin.role !== 'student' || admin.status !== 'active') {
      return {
        success: false,
        message: 'No active student account found for this School ID.',
      }
    }

    await ctx.db.patch(admin._id, {
      currentAddress,
      updatedAt: Date.now(),
    })

    await logActivity(ctx, {
      action: 'student_address_updated',
      actorRole: 'student',
      actorId: admin.schoolId ?? schoolId,
      actorName: admin.name,
      targetType: 'admins',
      targetId: String(admin._id),
      targetLabel: admin.schoolId ?? schoolId,
      summary: `Student updated current address for ${admin.schoolId ?? schoolId}.`,
    })

    return {
      success: true,
      admin: {
        id: admin._id,
        email: admin.email,
        schoolId: admin.schoolId ?? '',
        phoneNumber: admin.phoneNumber ?? '',
        currentAddress,
        facebookProfileUrl: admin.facebookProfileUrl ?? '',
        name: admin.name,
        role: admin.role,
      },
      message: 'Current address updated successfully.',
    }
  },
})

export const updateStudentFacebookProfile = mutation({
  args: {
    sessionToken: v.string(),
    schoolId: v.string(),
    facebookProfileUrl: v.string(),
  },
  handler: async (ctx, args) => {
    const studentAccount = await requireStudentOwnership(ctx, args.sessionToken, args.schoolId)
    await requireProfileEditable(ctx, studentAccount)
    const schoolId = args.schoolId.trim()
    const facebookProfileUrl = args.facebookProfileUrl.trim()

    if (!schoolId || !facebookProfileUrl) {
      return { success: false, message: 'School ID and Facebook profile link are required.' }
    }

    let profileUrl
    try {
      profileUrl = new URL(facebookProfileUrl)
    } catch {
      return { success: false, message: 'Enter a valid Facebook profile link.' }
    }

    const hostname = profileUrl.hostname.toLowerCase()
    if (
      profileUrl.protocol !== 'https:' ||
      !(hostname === 'facebook.com' || hostname.endsWith('.facebook.com') || hostname === 'fb.com' || hostname.endsWith('.fb.com'))
    ) {
      return { success: false, message: 'Use a valid https://facebook.com profile link.' }
    }

    const admin = await ctx.db
      .query('admins')
      .withIndex('by_school_id', (queryBuilder) => queryBuilder.eq('schoolId', schoolId))
      .first()

    if (!admin || admin.role !== 'student' || admin.status !== 'active') {
      return { success: false, message: 'No active student account found for this School ID.' }
    }

    await ctx.db.patch(admin._id, { facebookProfileUrl, updatedAt: Date.now() })

    await logActivity(ctx, {
      action: 'student_facebook_profile_updated',
      actorRole: 'student',
      actorId: admin.schoolId ?? schoolId,
      actorName: admin.name,
      targetType: 'admins',
      targetId: String(admin._id),
      targetLabel: admin.schoolId ?? schoolId,
      summary: `Student updated Facebook profile link for ${admin.schoolId ?? schoolId}.`,
    })

    return {
      success: true,
      admin: {
        id: admin._id,
        email: admin.email,
        schoolId: admin.schoolId ?? '',
        phoneNumber: admin.phoneNumber ?? '',
        currentAddress: admin.currentAddress ?? '',
        facebookProfileUrl,
        name: admin.name,
        role: admin.role,
      },
      message: 'Facebook profile link updated successfully.',
    }
  },
})
