import { randomInt } from 'node:crypto'
const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
export const orderCode = () => 'SH' + Array.from({ length: 5 }, () => A[randomInt(A.length)]).join('')
export const handoverCode = () => String(randomInt(1000, 10000))
export const otpCode = () => String(randomInt(100000, 1000000))
