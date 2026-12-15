import type { ClientModule } from 'claude-code'

/** What the row hands the pulse: the words after the dot, e.g. "2 agents here". */
export type PulseProps = { text: string }

type PulseState = { frame: number }

// A dot that swells and fades, in Claude's colour.
const FRAMES = [
  { dot: '·', isDim: true },
  { dot: '•', isDim: true },
  { dot: '●', isDim: false },
  { dot: '●', isDim: false },
  { dot: '•', isDim: true },
] as const
const FRAME_MS = 180
const STILL = { dot: '●', isDim: false }

/**
 * Runs in the terminal itself, so the animation doesn't round-trip through
 * the hooks module on every frame. Rests when motion is reduced or nobody's
 * looking at the window.
 */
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
