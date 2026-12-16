const CHAT_APPS = new Set([
  'chat', 'slack', 'teams', 'microsoft teams', 'ms teams', 'google chat', 'gchat', 'discord',
  'whatsapp', 'imessage', 'messages', 'signal', 'telegram',
])

export function normalizeChannel(value) {
  const v = String(value ?? '').toLowerCase().trim().replace(/\s+/g, ' ')
  if (CHAT_APPS.has(v)) return 'chat'
  return v === 'email' ? 'email' : 'other'
}
