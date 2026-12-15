// One channel vocabulary: chat | email | other. People write in Slack, Teams, WhatsApp and the
// like, but style does not depend on the app, so every chat app collapses to "chat".
const CHAT_APPS = new Set([
  'chat', 'slack', 'teams', 'microsoft teams', 'ms teams', 'google chat', 'gchat', 'discord',
  'whatsapp', 'imessage', 'messages', 'signal', 'telegram',
])

export function normalizeChannel(value) {
  const v = String(value ?? '').toLowerCase().trim().replace(/\s+/g, ' ')
  if (CHAT_APPS.has(v)) return 'chat'
  return v === 'email' ? 'email' : 'other'
}
