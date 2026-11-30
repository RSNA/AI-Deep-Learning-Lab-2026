// The strip of the town at the top of the pages around the game.
import { useTheme } from '../lib/theme.ts'

export function TownStrip({ height = 208, children }: { height?: number; children?: React.ReactNode }) {
  const theme = useTheme()
  return (
    <div style={{ position: 'relative', height, flexShrink: 0, overflow: 'hidden', borderBottom: '3px solid var(--line)', display: 'flex', justifyContent: 'center', alignItems: 'flex-end' }}>
      <img className="px" src={`/art/town_${theme === 'dark' ? 'night' : 'day'}.png`} alt=""
        style={{ display: 'block', height: 224, width: 1920, flexShrink: 0, imageRendering: 'pixelated' }} />
      {children}
    </div>
  )
}
