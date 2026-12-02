import { useApi, useSocketEvent } from '../api/hooks'
import { useAuth } from '../auth/AuthProvider'

// My orders (active = incl. laundry waiting at the laundry); reloads when the server pushes an update.
export function useMyOrders(status = 'all', limit = 50) {
  const { user } = useAuth()
  const r = useApi('/orders', { status, limit }, { skip: !user, deps: [user?.id] })
  useSocketEvent('order:update', () => { if (user) r.reload() })
  return r
}
