// Who is behind a name: a small profile card, and the list of people who liked or cheered a post.
import React, { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useApi } from '../api/hooks'
import { useAuth } from '../auth/AuthProvider'
import { Avatar, Sheet, Skeleton } from './ui'

export function PersonCard({ id, onClose }) {
  const { user } = useAuth()
  const nav = useNavigate()
  const { data, error } = useApi(`/people/${id}`, undefined, { skip: !user, deps: [id] })
  return (
    <Sheet title="Profile" onClose={onClose}>
      {!user ? <><p className="muted">Sign in to see who’s here.</p><button type="button" className="btn" onClick={() => nav('/login')}>Sign in</button></>
        : error ? <p className="muted">{error.message}</p> : !data ? <Skeleton h={90} /> : (
          <div className="person">
            <Avatar src={data.avatarUrl} emoji="🙂" size={72} />
            <b>{data.name}</b>
            <span className="small muted">On Shughuli since {new Date(data.createdAt).toLocaleDateString('en-KE', { month: 'long', year: 'numeric' })} · follows {data.following}</span>
            {data.business && <Link className="btn full" to={`/p/${data.business.id}`} onClick={onClose}>🏪 Visit {data.business.name}</Link>}
          </div>
        )}
    </Sheet>
  )
}

export function ReactionsSheet({ postId, onClose }) {
  const { user } = useAuth()
  const nav = useNavigate()
  const [tab, setTab] = useState('likes')
  const [who, setWho] = useState(null)
  const { data, error } = useApi(`/posts/${postId}/reactions`, undefined, { skip: !user, deps: [postId] })
  if (who) return <PersonCard id={who} onClose={() => setWho(null)} />
  const rows = data?.[tab] || []
  return (
    <Sheet title="Reactions" onClose={onClose}>
      {!user ? <><p className="muted">Sign in to see who reacted.</p><button type="button" className="btn" onClick={() => nav('/login?next=/feed')}>Sign in</button></> : <>
        <div className="seg full">
          <button type="button" className={tab === 'likes' ? 'on' : ''} onClick={() => setTab('likes')}>❤️ Liked {data ? data.likes.length : ''}</button>
          <button type="button" className={tab === 'cheers' ? 'on' : ''} onClick={() => setTab('cheers')}>👏🏾 Cheered {data ? data.cheers.length : ''}</button>
        </div>
        <div className="cm-list">
          {error && <p className="err small">{error.message}</p>}
          {!data && !error && <Skeleton h={40} n={3} />}
          {data && !rows.length && <p className="muted center pad">{tab === 'likes' ? 'No likes yet. Be the first.' : 'No cheers yet. Tap 👏🏾 on the post.'}</p>}
          {rows.map((p) => <button type="button" key={p.id} className="who" onClick={() => setWho(p.id)}><Avatar src={p.avatarUrl} emoji="🙂" size={40} /><b className="grow">{p.name}</b>{p.n ? <span className="muted small">×{p.n}</span> : <span aria-hidden="true">›</span>}</button>)}
        </div>
      </>}
    </Sheet>
  )
}
