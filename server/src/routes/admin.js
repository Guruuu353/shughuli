import { Router } from 'express'
import { requireAdmin } from '../middleware/auth.js'
import stats from '../lib/admin/stats.js'
import users from '../lib/admin/users.js'
import orders from '../lib/admin/orders.js'
import content from '../lib/admin/content.js'

// Everything under /api/admin requires the admin role. Implementation is split across lib/admin/*.js.
const r = Router()
r.use(requireAdmin)
r.use(stats)
r.use(users)
r.use(orders)
r.use(content)
export const mount = '/admin'
export default r
