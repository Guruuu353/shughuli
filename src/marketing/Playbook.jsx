import React from 'react'

const Step = ({ n, title, children }) => (
  <li style={{ margin: '0 0 14px', listStyle: 'none', display: 'flex', gap: 12 }}>
    <span aria-hidden style={{ flex: '0 0 32px', height: 32, borderRadius: '50%', background: '#0B6B4B', color: '#fff', display: 'grid', placeItems: 'center', fontWeight: 800 }}>{n}</span>
    <div><b>{title}</b><div style={{ opacity: .85, fontSize: 14, lineHeight: 1.5 }}>{children}</div></div>
  </li>
)

// Plain-language marketing playbook. mode: 'admin' | 'shop'
export default function Playbook({ mode }) {
  const shop = mode === 'shop'
  return (
    <div className="mk-playbook" style={{ display: 'grid', gap: 22, maxWidth: 760 }}>
      <section><h2>1. Stickers and tent cards: your quiet salespeople</h2><ol style={{ padding: 0 }}>
        <Step n="1" title="Make it in the Studio tab">Choose “Square sticker” or “Counter tent card”, check the phone number, press Download.</Step>
        <Step n="2" title="Print it">{shop ? 'Take the PNG to any print shop in town. Ask for gloss sticker paper, 100 mm square. About 50 stickers cost very little.' : 'Print on gloss sticker paper at 100 mm square. Order 500 and share them with partner shops and riders.'}</Step>
        <Step n="3" title="Put it where people already look">{shop ? 'On the counter next to the till, on the shop door at eye level, on every delivery bag and on your receipts.' : 'On partner shop counters and doors, matatu stages, estate gates and notice boards (ask permission first).'}</Step>
        <Step n="4" title="Test the QR yourself">Scan it with your own phone. It must open {shop ? 'your shop page' : 'Shughuli'} in the app. Never print before testing.</Step></ol></section>
      <section><h2>2. Flyers and posters</h2><ol style={{ padding: 0 }}>
        <Step n="1" title="A5 flyer for hands, A4 poster for walls">Hand flyers at the estate gate, church, market and bus stage. Posters go on shop windows and notice boards.</Step>
        <Step n="2" title="One message only">The headline should say one thing. Offer a reason to try now, for example “Free delivery on your first order” (only if you really offer it).</Step>
        <Step n="3" title="Ask people to scan">Most people will scan the QR code instead of typing a link. Keep it big and never cover it.</Step></ol></section>
      <section><h2>3. WhatsApp status: free and powerful</h2><ol style={{ padding: 0 }}>
        <Step n="1" title="Use the “WhatsApp status” design">Press Share (phone) or Download and then add it to your status.</Step>
        <Step n="2" title="Post at the busy times">7-9 am, 12-2 pm and 6-9 pm. Post 3 to 4 times a week, not every hour.</Step>
        <Step n="3" title="Save the numbers of your regulars">People only see your status if they saved your number. Ask each customer to save it.</Step></ol></section>
      <section><h2>4. Referral links</h2><ol style={{ padding: 0 }}>
        <Step n="1" title="Copy your link">Use “Copy link” in the Studio. {shop ? 'Your link ends with ?ref=shop so we can see which customers came from you.' : 'Share the app link with partners and community leaders.'}</Step>
        <Step n="2" title="Send it one-to-one">Send it to a customer with a short note: “Order from us on Shughuli, delivered to your door.” A personal message works far better than a broadcast.</Step>
        <Step n="3" title="Say thanks">Thank customers who order through the link. They come back.</Step></ol></section>
      <section><h2>5. Estate and neighbourhood groups</h2><ol style={{ padding: 0 }}>
        <Step n="1" title="Join, listen, then post">Join the WhatsApp group of your estate or area. Read for a few days. Follow the rules of the group admin.</Step>
        <Step n="2" title="Ask the admin first">Tell the admin what you do and ask when it is fine to post an offer. Most say yes if you are helpful and brief.</Step>
        <Step n="3" title="Post once a week">One clear picture (the social square design), one line, one link. Reply fast to anyone who asks a question.</Step>
        <Step n="4" title="Respect people">Only message people who agreed to hear from you. Do not add people to groups without asking. Customers who say STOP must be left alone.</Step></ol></section>
      {shop && <section><h2>6. Paid promotions</h2><p style={{ fontSize: 14, lineHeight: 1.5 }}>Want more eyes inside the app? Open the Promotions tab, pick where your banner shows (home, explore or feed), upload a clear picture, choose the days and pay from your wallet. We check every request quickly. You can see views and clicks afterwards.</p></section>}
      <section><h2>Quick checklist</h2><ul style={{ fontSize: 14, lineHeight: 1.7 }}>
        <li>Phone number correct on every design</li><li>QR code tested with a real phone</li><li>Same colours and logo everywhere</li><li>Reply to messages within 10 minutes</li><li>Count how many orders come from each place you advertise</li></ul></section>
    </div>
  )
}
