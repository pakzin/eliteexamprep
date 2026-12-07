import config from '@payload-config'
import { getPayload } from 'payload'

let cached: Awaited<ReturnType<typeof getPayload>> | null = null

/** Server-only Payload instance (Local API) for routes, pages and the seed-adjacent services. */
export async function getPayloadClient() {
  if (cached) return cached
  cached = await getPayload({ config })
  return cached
}
