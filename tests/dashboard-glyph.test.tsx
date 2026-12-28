// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { ServerGlyph } from '../src/renderer/src/pages/dashboard-glyph'

afterEach(cleanup)

describe('dashboard server glyph', () => {
  it.each([
    ['stopped', 'idle'],
    ['starting', 'starting'],
    ['running', 'running'],
    ['crashed', 'idle'],
    ['unknown', 'idle'],
  ] as const)('uses %s status as %s appearance', (status, tone) => {
    const { container } = render(<ServerGlyph status={status} />)

    expect(
      container.querySelector('.server-glyph')?.classList.contains(`server-glyph--${tone}`),
    ).toBe(true)
  })
})
