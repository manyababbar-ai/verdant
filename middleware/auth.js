// middleware/auth.js
// ------------------------------------------------------------
// JWT session handling via an httpOnly cookie (not localStorage),
// so the token cannot be read by JavaScript — mitigating XSS theft.
// ------------------------------------------------------------
import jwt from 'jsonwebtoken';

/** Gate that requires a valid session; sets req.userId. */
export function requireAuth(req, res, next) {
  const token = req.cookies?.token;
  if (!token) return res.status(401).json({ error: 'Not authenticated' });
  try {
    req.userId = jwt.verify(token, process.env.JWT_SECRET).sub;
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired session' });
  }
}

/** Issue a signed token and set it as a secure cookie. */
export function issueSession(res, userId) {
  const token = jwt.sign({ sub: userId }, process.env.JWT_SECRET, { expiresIn: '7d' });
  res.cookie('token', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production', // HTTPS-only in prod
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}
