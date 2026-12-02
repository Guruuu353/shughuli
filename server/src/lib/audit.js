import { exec, one } from '../db.js'

// Record who did what. Attaches the actor's last *consented* location (if fresh, <15 min) so admins can see it on a map.
// audit(req, 'provider.approve', 'provider', id, { reason })   or   audit(null, 'system.cleanup', ..., {}, { actor })
export async function audit(req, action, entity = null, entityId = null, meta = {}, opts = {}) {
  try {
    const u = opts.actor || req?.user || null
    let lat = null, lng = null
    if (u?.locationConsent && u.lastLocationAt && Date.now() - new Date(u.lastLocationAt).getTime() < 15 * 60 * 1000) {
      lat = u.lastLat; lng = u.lastLng
    }
    await exec(
      `insert into audit_logs(actor_id, actor_name, actor_role, action, entity, entity_id, meta, ip, user_agent, lat, lng)
       values ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10,$11)`,
      [u?.id || null, u?.name || null, u?.roles?.includes('admin') ? 'admin' : u?.roles?.[0] || null, action, entity, entityId == null ? null : String(entityId),
        JSON.stringify(meta || {}), req?.ip || null, (req?.headers?.['user-agent'] || '').slice(0, 200) || null, lat, lng]
    )
  } catch (e) { console.error('[audit]', e.message) }
}
export { one as _one }
