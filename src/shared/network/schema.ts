import { z } from 'zod'

export const networkInfoSchema = z.object({
  addresses: z.array(z.string()),
  gamePort: z.number().int(),
  queryPort: z.number().int(),
  conflicts: z.array(z.number().int()),
  checkedAt: z.string().datetime(),
})

export type NetworkInfo = z.infer<typeof networkInfoSchema>
