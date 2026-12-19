import { SUPPORT_WHATSAPP, whatsappLink } from './contact'
import { PAY } from './pay'

/**
 * Everything the "About DericBI" page says about the owner. Edit this one file to change the wording;
 * contact details come from contact.ts and pay.ts so there is a single source for them.
 */
export const ABOUT = {
  name: 'Deric Marangu',
  role: 'Founder, DericBI',
  company: 'DericBI',
  tagline: 'Data intelligence and decision support: turning scattered organisational data into decisions people can act on.',
  story:
    'DericBI helps organisations stop guessing. Most teams already hold the answers in spreadsheets, registers, ' +
    'ledgers and systems that never talk to each other. DericBI joins that data up, cleans it, and presents it so ' +
    'managers and boards can decide quickly and with confidence.',
  background: ['Microsoft Excel', 'Power BI', 'SQL', 'Python', 'Healthcare reporting'],
  serves: ['Healthcare', 'NGOs', 'SACCOs', 'Schools', 'Small and medium businesses'],
  region: 'Kenya',
  offers: [
    { title: 'Reporting and dashboards', text: 'Clear Excel and Power BI reports that replace manual monthly reporting.' },
    { title: 'Data clean-up and integration', text: 'Fragmented files and systems brought into one trusted source.' },
    { title: 'Decision support', text: 'Analysis that ends in a recommendation, not just a chart.' },
    { title: 'Training', text: 'DericBI Instructor teaches Excel, SQL, Python, Power BI, statistics and business thinking from zero.' },
  ],
  whatsapp: SUPPORT_WHATSAPP,
  email: PAY.email,
} as const

export const aboutWhatsappLink = (): string =>
  whatsappLink(ABOUT.whatsapp, 'Hello DericBI, I found you through DericBI Instructor and would like to talk.')

export const aboutMailLink = (): string =>
  `mailto:${ABOUT.email}?subject=${encodeURIComponent('DericBI enquiry')}`
