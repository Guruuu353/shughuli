// Central environment parsing. Run with `node --env-file-if-exists=.env` (see package.json scripts).
const env = process.env
const isProd = env.NODE_ENV === 'production'
const list = (v) => (v ? v.split(',').map((s) => s.trim()).filter(Boolean) : [])

if (isProd && (!env.JWT_SECRET || env.JWT_SECRET.length < 24)) {
  console.error('FATAL: set JWT_SECRET (24+ random characters) in production.')
  process.exit(1)
}

export const config = {
  isProd,
  port: Number(env.PORT || 4000),
  databaseUrl: env.DATABASE_URL || 'postgresql://postgres:pw@localhost:54329/shughuli',
  dbSsl: env.DATABASE_SSL === 'true',
  jwtSecret: env.JWT_SECRET || 'dev-only-secret-change-me-please-0123456789',
  jwtDays: Number(env.JWT_DAYS || 30),
  appUrl: env.APP_URL || 'http://localhost:5173',          // the PWA (used in links/notifications)
  publicUrl: env.PUBLIC_URL || `http://localhost:${env.PORT || 4000}`, // this API (used for upload URLs, M-Pesa callback)
  corsOrigins: list(env.CORS_ORIGINS || 'http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173'),
  uploadDir: env.UPLOAD_DIR || new URL('../uploads', import.meta.url).pathname,
  autoMigrate: env.AUTO_MIGRATE !== 'false',
  devOtpEcho: !isProd && env.DEV_OTP_ECHO !== 'false', // return OTP codes in API responses outside production
  admin: { name: env.ADMIN_NAME || 'Admin', phone: env.ADMIN_PHONE || '', password: env.ADMIN_PASSWORD || '', email: env.ADMIN_EMAIL || '' },
  mpesa: {
    mode: env.MPESA_MODE || 'mock', // mock | sandbox | production
    consumerKey: env.MPESA_CONSUMER_KEY || '', consumerSecret: env.MPESA_CONSUMER_SECRET || '',
    shortcode: env.MPESA_SHORTCODE || '174379', passkey: env.MPESA_PASSKEY || '',
    transactionType: env.MPESA_TRANSACTION_TYPE || 'CustomerPayBillOnline', // use CustomerBuyGoodsOnline for a Till
    callbackSecret: env.MPESA_CALLBACK_SECRET || 'dev-callback-secret',
  },
  sms: { username: env.AT_USERNAME || '', apiKey: env.AT_API_KEY || '', sender: env.AT_SENDER || '' },
  vapid: { publicKey: env.VAPID_PUBLIC_KEY || '', privateKey: env.VAPID_PRIVATE_KEY || '', subject: env.VAPID_SUBJECT || 'mailto:hello@shughuli.example' },
}
