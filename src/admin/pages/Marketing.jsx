import React, { useState } from 'react'
import { Card, Page, Tabs } from '../ui'
import Studio from '../../marketing/Studio'
import Playbook from '../../marketing/Playbook'

export default function MarketingPage() {
  const [tab, setTab] = useState('studio')
  return (
    <Page title="Marketing studio" sub="Posters, flyers, stickers, cards and status images for Shughuli itself, in English and Kiswahili">
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'studio', label: 'Studio' }, { id: 'playbook', label: 'Playbook' }]} />
      <Card>{tab === 'studio' ? <Studio mode="admin" /> : <Playbook mode="admin" />}</Card>
    </Page>
  )
}
