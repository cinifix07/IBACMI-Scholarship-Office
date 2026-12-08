import ibacmiLogo from '../assets/IBACMI.png'

const pageWidth = 210
const pageHeight = 297
const margin = 18

async function logoDataUrl() {
  try {
    const response = await fetch(ibacmiLogo)
    const blob = await response.blob()
    return await new Promise(resolve => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result)
      reader.onerror = () => resolve(null)
      reader.readAsDataURL(blob)
    })
  } catch {
    return null
  }
}

async function createDocument(title) {
  const { jsPDF } = await import('jspdf')
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true })
  const logo = await logoDataUrl()
  const drawHeader = () => {
    if (logo) pdf.addImage(logo, 'PNG', margin, 11, 15, 15)
    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(10)
    pdf.setTextColor(105, 41, 44)
    pdf.text('IBACMI SCHOLARSHIP OFFICE', margin + (logo ? 20 : 0), 17)
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(8)
    pdf.setTextColor(112, 98, 91)
    pdf.text('Official user experience feedback', margin + (logo ? 20 : 0), 22)
    pdf.setDrawColor(231, 196, 171)
    pdf.line(margin, 31, pageWidth - margin, 31)
  }
  const drawFooters = () => {
    const pages = pdf.getNumberOfPages()
    for (let page = 1; page <= pages; page += 1) {
      pdf.setPage(page)
      pdf.setDrawColor(232, 222, 214)
      pdf.line(margin, pageHeight - 13, pageWidth - margin, pageHeight - 13)
      pdf.setFont('helvetica', 'normal')
      pdf.setFontSize(8)
      pdf.setTextColor(125, 112, 103)
      pdf.text('IBACMI Scholarship Office · User Satisfaction', margin, pageHeight - 8)
      pdf.text(`Page ${page} of ${pages}`, pageWidth - margin, pageHeight - 8, { align: 'right' })
    }
  }
  const ensureSpace = (y, needed = 12) => {
    if (y + needed > pageHeight - 19) {
      pdf.addPage()
      drawHeader()
      return 42
    }
    return y
  }
  const sectionHeading = (label, y) => {
    y = ensureSpace(y, 15)
    pdf.setFillColor(255, 246, 237)
    pdf.roundedRect(margin, y - 5, pageWidth - margin * 2, 10, 2, 2, 'F')
    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(10)
    pdf.setTextColor(111, 49, 42)
    pdf.text(label, margin + 4, y + 1.5)
    return y + 13
  }
  pdf.setProperties({ title, subject: 'IBACMI User Satisfaction Survey', author: 'IBACMI Scholarship Office', creator: 'IBACMI Scholarship Office' })
  drawHeader()
  return { pdf, ensureSpace, sectionHeading, drawFooters }
}

function dateLabel(timestamp) {
  return timestamp ? new Date(timestamp).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila' }) : 'Not specified'
}

function writeLongText(document, text, y, { label, ensureSpace } = {}) {
  const { pdf } = document
  y = ensureSpace(y, 13)
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(8.5)
  pdf.setTextColor(72, 57, 48)
  pdf.text(label, margin + 2, y)
  y += 5
  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(8.5)
  pdf.setTextColor(91, 79, 71)
  const lines = pdf.splitTextToSize(String(text || 'No response'), pageWidth - margin * 2 - 5)
  for (const line of lines) {
    y = ensureSpace(y, 5)
    pdf.text(line, margin + 2, y)
    y += 4.2
  }
  return y + 3
}

function ratingChart(pdf, label, counts, x, y, width = 78) {
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(8.5)
  pdf.setTextColor(68, 52, 43)
  pdf.text(label, x, y)
  const max = Math.max(1, ...counts.slice(1))
  for (let rating = 1; rating <= 5; rating += 1) {
    const rowY = y + 7 + (rating - 1) * 7
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(7)
    pdf.setTextColor(105, 93, 84)
    pdf.text(String(rating), x, rowY + 3)
    pdf.setFillColor(246, 237, 229)
    pdf.roundedRect(x + 7, rowY, width - 23, 4, 1.5, 1.5, 'F')
    const barWidth = (width - 23) * ((counts[rating] || 0) / max)
    if (barWidth > 0) {
      pdf.setFillColor(225, 103, 32)
      pdf.roundedRect(x + 7, rowY, barWidth, 4, 1.5, 1.5, 'F')
    }
    pdf.setTextColor(93, 77, 66)
    pdf.text(String(counts[rating] || 0), x + width - 12, rowY + 3)
  }
}

export async function downloadSurveyReport(responses, stats, dateRange = {}) {
  const document = await createDocument('User Satisfaction Survey Report')
  const { pdf, ensureSpace, sectionHeading, drawFooters } = document
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(17)
  pdf.setTextColor(52, 38, 31)
  pdf.text('USER SATISFACTION SURVEY REPORT', margin, 43)
  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(8.5)
  pdf.setTextColor(116, 100, 89)
  pdf.text(`Generated ${dateLabel(Date.now())}`, margin, 50)
  pdf.text(dateRange.startDate || dateRange.endDate ? `Reporting period: ${dateRange.startDate || 'All time'} to ${dateRange.endDate || 'Today'}` : 'Reporting period: All submissions', margin, 55)

  let y = sectionHeading('Executive summary', 67)
  const summary = [
    [`Total respondents in report`, String(responses.length)],
    ['All completed surveys', String(stats.completedSurveys)],
    ['Users not yet completed', String(stats.pendingSurveys)],
    ['Average overall satisfaction', stats.averageSatisfaction ? `${stats.averageSatisfaction.toFixed(2)} / 5` : 'No ratings yet'],
    ['Office visitors', String(stats.officeVisitors)],
    ['Average office service rating', stats.averageOfficeSatisfaction ? `${stats.averageOfficeSatisfaction.toFixed(2)} / 5` : 'No office ratings yet'],
  ]
  for (let i = 0; i < summary.length; i += 2) {
    y = ensureSpace(y, 12)
    for (let j = 0; j < 2; j += 1) {
      const item = summary[i + j]
      if (!item) continue
      const x = margin + j * 88
      pdf.setFillColor(255, 250, 245)
      pdf.roundedRect(x, y - 3, 82, 11, 2, 2, 'F')
      pdf.setFont('helvetica', 'normal')
      pdf.setFontSize(7)
      pdf.setTextColor(122, 105, 92)
      pdf.text(item[0], x + 3, y + 1)
      pdf.setFont('helvetica', 'bold')
      pdf.setFontSize(10)
      pdf.setTextColor(82, 47, 39)
      pdf.text(item[1], x + 3, y + 6)
    }
    y += 14
  }

  y = sectionHeading('Rating distributions', y + 2)
  y = ensureSpace(y, 48)
  ratingChart(pdf, 'Overall satisfaction', stats.distributions.overall, margin + 2, y)
  ratingChart(pdf, 'System usability', stats.distributions.usability, margin + 94, y)
  y += 47
  y = ensureSpace(y, 48)
  ratingChart(pdf, 'System performance', stats.distributions.performance, margin + 2, y)
  ratingChart(pdf, 'System accessibility', stats.distributions.accessibility, margin + 94, y)
  y += 47
  y = ensureSpace(y, 48)
  ratingChart(pdf, 'Office service ratings', stats.distributions.officeService, margin + 2, y)
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(8.5)
  pdf.setTextColor(68, 52, 43)
  pdf.text('Survey completion', margin + 94, y)
  const completion = Math.round((stats.completionRate || 0) * 100)
  pdf.setFillColor(246, 237, 229)
  pdf.roundedRect(margin + 101, y + 8, 62, 6, 2, 2, 'F')
  if (completion) { pdf.setFillColor(34, 165, 117); pdf.roundedRect(margin + 101, y + 8, 62 * completion / 100, 6, 2, 2, 'F') }
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(9)
  pdf.setTextColor(39, 117, 85)
  pdf.text(`${completion}%`, margin + 101, y + 22)
  y += 48

  y = sectionHeading('Written feedback', y + 1)
  if (!responses.length) {
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9); pdf.setTextColor(100, 85, 75); pdf.text('No survey responses match the selected filters.', margin + 2, y)
  }
  for (const response of responses) {
    y = ensureSpace(y, 22)
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(9); pdf.setTextColor(81, 46, 39)
    pdf.text(`${response.userName} · ${response.userId} · ${response.userRole === 'admin' ? 'Administrator' : 'Student'}`, margin + 2, y)
    y += 5
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(7.5); pdf.setTextColor(128, 111, 100)
    pdf.text(`Submitted ${dateLabel(response.submittedAt)} · Overall ${response.overallRating}/5 · ${response.visitedOffice ? 'Office visitor' : 'No office visit'}`, margin + 2, y)
    y += 6
    const answers = response.answers
    for (const [label, value] of [
      ['Most helpful feature', answers.mostHelpfulFeature],
      ['Technical issue', answers.issueDescription],
      ['Requested features', answers.requestedFeatures],
      ['Office suggestions', answers.officeSuggestions],
      ['What users like', answers.likedFeatures],
      ['Difficulties', answers.experiencedDifficulties],
      ['Improvement suggestions', answers.improvementSuggestions],
    ]) if (value?.trim()) y = writeLongText(document, value, y, { label, ensureSpace })
    y = ensureSpace(y, 4) + 3
    pdf.setDrawColor(238, 226, 216)
    pdf.line(margin + 2, y, pageWidth - margin - 2, y)
    y += 7
  }

  drawFooters()
  pdf.save(`IBACMI_User_Satisfaction_Report_${new Date().toISOString().slice(0, 10)}.pdf`)
}

export async function downloadIndividualSurveyPdf(response) {
  const document = await createDocument('Individual User Satisfaction Survey')
  const { pdf, ensureSpace, sectionHeading, drawFooters } = document
  const answers = response.answers
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(16); pdf.setTextColor(52, 38, 31)
  pdf.text('INDIVIDUAL SURVEY RESPONSE', margin, 44)
  pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9); pdf.setTextColor(105, 89, 78)
  pdf.text(`Respondent: ${response.userName}`, margin, 53)
  pdf.text(`User ID: ${response.userId} · ${response.userRole === 'admin' ? 'Administrator' : 'Student'}`, margin, 59)
  pdf.text(`Submitted: ${dateLabel(response.submittedAt)} · Overall: ${response.overallRating}/5`, margin, 65)
  let y = sectionHeading('1. User information', 77)
  pdf.setFontSize(8.5); pdf.setTextColor(85, 71, 62)
  pdf.text(`Survey version: ${response.surveyVersion}`, margin + 2, y)
  y = sectionHeading('2. System usability and experience', y + 9)
  for (const [label, value] of [
    ['Overall experience', answers.overallExperience], ['Ease of navigation', answers.navigation], ['Finding information', answers.findInformation],
    ['System performance', answers.systemPerformance], ['Feature usefulness', answers.featureUsefulness], ['Device accessibility', answers.accessibility],
  ]) { y = ensureSpace(y, 7); pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8.5); pdf.setTextColor(75, 61, 52); pdf.text(`${label}: ${value || '—'}${value ? ' / 5' : ''}`, margin + 2, y); y += 6 }
  y = sectionHeading('3. Features and functionality', y + 2)
  for (const [label, value] of [
    ['Frequently used modules', [...answers.frequentlyUsedModules, answers.otherModule].filter(Boolean).join(', ')],
    ['Most helpful feature', answers.mostHelpfulFeature], ['Technical problems encountered', answers.encounteredIssues ? 'Yes' : 'No'],
    ['Issue description', answers.issueDescription], ['Requested features', answers.requestedFeatures],
  ]) y = writeLongText(document, value, y, { label, ensureSpace })
  y = sectionHeading('4. Office visit and service', y + 2)
  y = writeLongText(document, answers.visitedOffice ? 'Yes' : 'No', y, { label: 'Visited the office', ensureSpace })
  if (answers.visitedOffice) {
    for (const [label, value] of [
      ['Visit purpose', [...answers.officeVisitPurpose, answers.otherVisitPurpose].filter(Boolean).join(', ')],
      ['Staff professionalism', answers.staffProfessionalismRating ? `${answers.staffProfessionalismRating}/5` : '—'],
      ['Service speed', answers.serviceSpeedRating ? `${answers.serviceSpeedRating}/5` : '—'],
      ['Information clarity', answers.informationClarityRating ? `${answers.informationClarityRating}/5` : '—'],
      ['Overall office experience', answers.overallOfficeRating ? `${answers.overallOfficeRating}/5` : '—'],
      ['Office suggestions', answers.officeSuggestions],
    ]) y = writeLongText(document, value, y, { label, ensureSpace })
  }
  y = sectionHeading('5. Overall feedback', y + 2)
  for (const [label, value] of [
    ['Overall system satisfaction', `${answers.overallSatisfaction}/5`], ['Would recommend', answers.recommendation],
    ['What the user likes', answers.likedFeatures], ['Difficulties experienced', answers.experiencedDifficulties],
    ['Improvement suggestions', answers.improvementSuggestions],
  ]) y = writeLongText(document, value, y, { label, ensureSpace })
  drawFooters()
  const safeId = String(response.userId).replace(/[^A-Za-z0-9_-]/g, '_')
  pdf.save(`IBACMI_Survey_Response_${safeId}.pdf`)
}
