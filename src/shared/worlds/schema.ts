import { z } from 'zod'

import { worldId } from '../server/config'

export const worldInfoSchema = z.object({
  id: worldId,
  size: z.number().nonnegative(),
  modifiedAt: z.string().datetime(),
  active: z.boolean(),
})

export type WorldInfo = z.infer<typeof worldInfoSchema>
