import { ABOUT, aboutMailLink, aboutWhatsappLink } from './about'
import { PAY } from './pay'

export interface GuideSection { id: string; title: string; body: string[]; steps?: string[] }

const plans = Object.values(PAY.plans).map(p => `${p.name}: $${p.amount}`).join(', ')

/** The user guide. Plain data so the in-app page and the downloadable file always say the same thing. */
export const GUIDE_SECTIONS: GuideSection[] = [
  { id: 'welcome', title: 'Welcome',
    body: ['DericBI Instructor is a complete learning academy on your computer. It takes you from zero to confident in Excel, SQL, Python, Power BI, statistics, data engineering and business thinking, with an AI tutor beside you.',
      'Everything is stored on your own computer and the app works offline. Lessons, SQL, Excel and core Python need no internet. The AI tutor does, and the first time you use the Python data libraries (pandas, numpy, matplotlib) they download once and are then kept.'] },
  { id: 'activate', title: 'Activate your licence',
    body: [`Each computer needs its own licence. Plans: ${plans}.`],
    steps: ['Open the app. The activation screen shows your activation code.',
      'Press Copy, or use the WhatsApp or email button, to send the code to DericBI.',
      'Pay for the plan you chose (the payment screen in the app shows how) and send the proof.',
      'You receive your personal licence. Paste it into the box and press Activate.'] },
  { id: 'account', title: 'Create an account and sign in',
    body: ['Choose Register, fill in your details, pick your level and goals, and set a security question. Next time just sign in.',
      'Forgot your password? Choose "Forgot password?", enter your email, and answer your security question to set a new one.'] },
  { id: 'move', title: 'Move to a new computer',
    body: ['Your licence belongs to one computer and is not carried in a backup, so activate the new computer first.'],
    steps: ['On the old computer open Settings and use "Move to another computer" to save a move file protected by a passphrase.',
      'On the new computer activate your licence, then on the sign-in screen choose "Restore from a backup".',
      'Select the file and enter the passphrase. Your progress continues where you stopped.'] },
  { id: 'around', title: 'Finding your way around',
    body: ['The left sidebar has everything. Dashboard shows your progress. Your Path is a guided order of study. Search finds any lesson.',
      'Academies hold the lessons. Practice has Simulations, Playground and Datasets. Output has Projects, Portfolio and Achievements. Settings is at the bottom.'] },
  { id: 'lesson', title: 'How a lesson works',
    body: ['A lesson opens with a short Hook and a Predict question to think about, then explains the idea in Plain words with examples. Try the examples, then take the quiz. The pass mark is 80%. When you are ready press Mark Complete. You can write private notes on any lesson, and Search finds lessons by what they teach.'] },
  { id: 'practice', title: 'Practice and exercises',
    body: ['Write your answer in the editor and press Run. The output appears when you run. Use Hint if you are stuck, Reset to start again, and compare your result with the expected one.',
      'After a couple of wrong attempts the AI tutor opens by itself. You can also open it any time from the AI tutor button.'] },
  { id: 'path', title: 'Your Path',
    body: ['Your Path puts the courses in a sensible order, with gates so that each step prepares you for the next. Follow it if you are not sure what to study next.'] },
  { id: 'tutor', title: 'The AI tutor',
    body: ['The tutor explains, hints and reviews your work. To use it, open Settings, choose an AI provider (for example Groq, OpenAI or OpenRouter) and paste your own API key. Your key is stored encrypted on your computer.',
      'The tutor opens beside your work and never covers it: the page narrows to make room. Drag the divider between them to make the tutor wider or narrower (your choice is remembered, and double-click resets it). Close it with the X or the Escape key.'] },
  { id: 'layout', title: 'Themes and screen layout',
    body: ['Settings, Appearance offers three themes: Dark, Light and Clean. The palette button at the top also cycles them.',
      'Many screens are split into panels. Press Alt+[ or Alt+] to hide the left or right panel under your pointer, and press again to bring it back. You can also drag the divider to the edge, and double-click it to reset.'] },
  { id: 'backup', title: 'Back up your progress',
    body: ['In Settings use "Save my progress to a file" regularly and keep the file somewhere safe. "Restore from a file" brings it back. The app also reminds you to back up.'] },
  { id: 'celebrate', title: 'Achievements and celebrations',
    body: ['Finish every lesson in a course and the app celebrates with balloons and flowers, once per course. Achievements collect on the Achievements page.'] },
  { id: 'trouble', title: 'Troubleshooting',
    body: ['My licence has ended: the app becomes view-only. You can still sign in, read lessons and export your own data. Send your activation code again after payment to get a renewal.',
      'The AI tutor does not answer: check the internet connection and that your API key is saved in Settings.',
      'A panel has disappeared: press the same Alt+[ or Alt+] again, or double-click the divider.',
      'Anything else: contact DericBI using the details below.'] },
  { id: 'support', title: 'Support',
    body: [`WhatsApp +${ABOUT.whatsapp} or email ${ABOUT.email}.`] },
]

export const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')

/** A standalone, print-friendly page (opens in any browser; Print → Save as PDF). */
export function guideHtml(version: string | null): string {
  const toc = GUIDE_SECTIONS.map(s => `<li><a href="#${esc(s.id)}">${esc(s.title)}</a></li>`).join('')
  const secs = GUIDE_SECTIONS.map(s =>
    `<section id="${esc(s.id)}"><h2>${esc(s.title)}</h2>${s.body.map(p => `<p>${esc(p)}</p>`).join('')}` +
    (s.steps ? `<ol>${s.steps.map(t => `<li>${esc(t)}</li>`).join('')}</ol>` : '') + '</section>').join('')
  const offers = ABOUT.offers.map(o => `<li><strong>${esc(o.title)}.</strong> ${esc(o.text)}</li>`).join('')
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>DericBI Instructor user guide</title><style>
body{font:16px/1.65 system-ui,Segoe UI,Arial,sans-serif;color:#1a2233;max-width:780px;margin:0 auto;padding:32px 20px}
h1{margin:0 0 4px}h2{margin-top:32px;border-bottom:1px solid #dde3ee;padding-bottom:6px}a{color:#2456c9}
.sub{color:#5a6785;margin:0 0 24px}.card{background:#f4f7fc;border-radius:10px;padding:16px 20px;margin-top:32px}
@media print{a{color:inherit}section{break-inside:avoid}}</style></head><body>
<h1>DericBI Instructor</h1><p class="sub">User guide${version ? ` · version ${esc(version)}` : ''}</p>
<ol>${toc}</ol>${secs}
<div class="card"><h2 style="margin-top:0;border:0">About ${esc(ABOUT.company)}</h2>
<p><strong>${esc(ABOUT.name)}</strong>, ${esc(ABOUT.role)}</p><p>${esc(ABOUT.tagline)}</p><p>${esc(ABOUT.story)}</p>
<ul>${offers}</ul>
<p>Serving: ${ABOUT.serves.map(esc).join(', ')} in ${esc(ABOUT.region)}.</p>
<p>WhatsApp: <a href="${esc(aboutWhatsappLink())}">+${esc(ABOUT.whatsapp)}</a> · Email: <a href="${esc(aboutMailLink())}">${esc(ABOUT.email)}</a></p></div>
</body></html>`
}
