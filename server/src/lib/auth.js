import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { config } from '../config.js'

export const hashPassword = (pw) => bcrypt.hash(pw, 10)
export const verifyPassword = (pw, hash) => bcrypt.compare(pw, hash)
export const signToken = (user) => jwt.sign({ sub: user.id }, config.jwtSecret, { expiresIn: `${config.jwtDays}d` })
export const verifyToken = (t) => { try { return jwt.verify(t, config.jwtSecret) } catch { return null } }
