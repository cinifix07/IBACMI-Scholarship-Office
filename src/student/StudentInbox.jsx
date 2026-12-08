import '../admin/student-support.css'

const MESSENGER_URL = 'https://m.me/ibacmi'

export default function StudentInbox({ studentSession }) {
  if (!studentSession?.sessionToken) return null

  return <a
    className="student-chat-launcher"
    href={MESSENGER_URL}
    target="_blank"
    rel="noopener noreferrer"
    aria-label="Chat with IBACMI Scholarship Support on Facebook Messenger (opens in a new tab)"
    title="Chat with IBACMI Scholarship Support on Messenger"
  >
    <svg className="student-chat-launcher__icon" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="currentColor" d="M12 2C6.48 2 2 6.16 2 11.29c0 2.92 1.46 5.53 3.74 7.23V22l3.41-1.87c.91.25 1.87.39 2.85.39 5.52 0 10-4.16 10-9.29S17.52 2 12 2Zm1.03 12.5-2.55-2.72-4.98 2.72 5.48-5.82 2.61 2.72 4.92-2.72-5.48 5.82Z" />
    </svg>
    <span className="student-chat-tooltip" role="tooltip">Chat with us on Messenger</span>
  </a>
}
