import type { Register } from 'claude-code'

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const result = await next(e)
    $.ui.toast('🫙 Fresh from the jam jar. Happy building!')
    return result
  })
}
