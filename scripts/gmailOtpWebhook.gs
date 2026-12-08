/**
 * Gmail OTP delivery endpoint for Convex password recovery.
 * Store OTP_DELIVERY_SECRET in this Apps Script project's Script Properties.
 * Deploy as a Web app that executes as the deploying Gmail account.
 */
function doPost(event) {
  try {
    const payload = JSON.parse(event?.postData?.contents || '{}')
    const expectedSecret = PropertiesService.getScriptProperties().getProperty('OTP_DELIVERY_SECRET')

    if (!expectedSecret || !constantTimeEquals_(String(payload.secret || ''), expectedSecret)) {
      console.warn('OTP_WEBHOOK_AUTH_FAILED')
      return json_({ success: false, code: 'AUTH_FAILED' })
    }

    const recipient = String(payload.to || '').trim()
    const subject = String(payload.subject || '').trim()
    const message = String(payload.message || '').trim()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient) || !subject || !message || message.length > 1000) {
      console.warn('OTP_WEBHOOK_INVALID_PAYLOAD')
      return json_({ success: false, code: 'INVALID_PAYLOAD' })
    }

    if (MailApp.getRemainingDailyQuota() < 1) {
      console.warn('OTP_MAIL_QUOTA_EXHAUSTED')
      return json_({ success: false, code: 'MAIL_QUOTA_EXHAUSTED' })
    }

    try {
      MailApp.sendEmail({
        to: recipient,
        subject,
        body: message,
        name: 'IBACMI Scholarship Office',
      })
    } catch (error) {
      console.error('OTP_MAIL_SEND_FAILED', error?.name || 'Error')
      return json_({ success: false, code: 'MAIL_SEND_FAILED' })
    }

    console.info('OTP_MAIL_ACCEPTED')
    return json_({ success: true, code: 'MAIL_ACCEPTED' })
  } catch (error) {
    console.error('OTP_WEBHOOK_INTERNAL_ERROR', error?.name || 'Error')
    return json_({ success: false, code: 'WEBHOOK_ERROR' })
  }
}

// Run once from the Apps Script editor to approve email sending for this account.
function authorizeGmailSending() {
  MailApp.getRemainingDailyQuota()
}

// Run once from the Apps Script editor or clasp to save the shared server secret.
function configureOtpDeliverySecret(secret) {
  const value = String(secret || '')
  if (value.length < 32 || value.length > 200) throw new Error('OTP delivery secret must be 32–200 characters.')
  PropertiesService.getScriptProperties().setProperty('OTP_DELIVERY_SECRET', value)
  return 'OTP delivery secret configured.'
}

function constantTimeEquals_(provided, expected) {
  if (provided.length !== expected.length) return false
  let difference = 0
  for (let index = 0; index < provided.length; index += 1) {
    difference |= provided.charCodeAt(index) ^ expected.charCodeAt(index)
  }
  return difference === 0
}

function json_(value) {
  return ContentService.createTextOutput(JSON.stringify(value))
    .setMimeType(ContentService.MimeType.JSON)
}
