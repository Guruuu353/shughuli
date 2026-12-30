import { Router } from 'express'
import { requireAdmin } from '../middleware/auth.js'
import stats from '../lib/admin/stats.js'
import users from '../lib/admin/users.js'
import orders from '../lib/admin/orders.js'
import payments from '../lib/admin/payments.js'
import content from '../lib/admin/content.js'
import marketing from '../lib/admin/marketing.js'
import ops from '../lib/admin/ops.js'
import points from '../lib/admin/points.js'

// Everything under /api/admin requires the admin role. Implementation is split across lib/admin/*.js.
const r = Router()
r.use(requireAdmin)
r.use(payments)
r.use(stats)
r.use(users)
r.use(orders)
r.use(content)
r.use(marketing)
r.use(ops)
r.use(points)
export const mount = '/admin'
export default r
