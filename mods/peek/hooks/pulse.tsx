import type { ClientModule } from 'claude-code'

export type PulseProps = { text: string }

type PulseState = { frame: number }

const FRAMES = [
  { dot: '·', isDim: true },
  { dot: '•', isDim: true },
  { dot: '●', isDim: false },
  { dot: '●', isDim: false },
  { dot: '•', isDim: true },
] as const
const FRAME_MS = 180
const STILL = { dot: '●', isDim: false }

const Pulse: ClientModule<PulseProps, PulseState> = (props, surface) => {
  const { Box, Text } = surface.elements

  if (surface.state === undefined) {
    surface.setState({ frame: 0 })
    surface.every(FRAME_MS, () => {
      if (!surface.isWindowFocused || surface.isMotionReduced) return
      surface.setState({ frame: ((surface.state?.frame ?? 0) + 1) % FRAMES.length })
    })
  }

  const frame = surface.isMotionReduced
    ? STILL
    : (FRAMES[(surface.state?.frame ?? 0) % FRAMES.length] ?? STILL)

  return (
    <Box flexDirection="row">
      <Text color="claude" dimColor={frame.isDim}>
        {frame.dot}
      </Text>
      <Text color="claude"> {props.text}</Text>
    </Box>
  )
}

export default Pulse
