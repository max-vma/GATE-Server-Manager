import type { ServerStatus } from '../../../shared/types'

export function ServerGlyph({ status }: { status: ServerStatus }): React.JSX.Element {
  let tone = 'idle'

  if (status === 'running') tone = 'running'
  if (status === 'starting') tone = 'starting'

  return (
    <div className={`server-glyph server-glyph--${tone}`} aria-hidden="true">
      <div />
      <div />
      <div />
    </div>
  )
}
