import characterSheet from '../assets/scholarship-guide-character-sheet.png'

// The original 5 × 4 sheet is preserved. CSS displays one pose without its label.
const poses = { wave: 1, welcome: 2, success: 3, attention: 5, guide: 6, upload: 7, information: 8, thinking: 9, search: 10, details: 12, tour: 13, thanks: 14, goodbye: 15, encourage: 16, support: 17 }

export default function GuideAvatar({ pose = 'wave', className = '' }) {
  const frame = (poses[pose] || poses.wave) - 1
  return <span className={`guide-avatar ${className}`} data-pose={pose} aria-hidden="true"><span className="guide-avatar-sprite" style={{ backgroundImage: `url(${characterSheet})`, backgroundPosition: `${(frame % 5) * 25}% ${Math.floor(frame / 5) * (100 / 3)}%` }} /></span>
}
