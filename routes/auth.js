// routes/auth.js
// ------------------------------------------------------------
// signup / login / google / logout / me / config
// ------------------------------------------------------------
import { Router } from 'express';
import { OAuth2Client } from 'google-auth-library';
import User from '../models/User.js';
import { issueSession, requireAuth } from '../middleware/auth.js';

const router = Router();
const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validateSignup({ name, email, password }) {
  if (!name || name.trim().length < 2) return 'Name must be at least 2 characters.';
  if (!email || !EMAIL_RE.test(email)) return 'Please enter a valid email.';
  if (!password || password.length < 8) return 'Password must be at least 8 characters.';
  if (!/[a-zA-Z]/.test(password) || !/[0-9]/.test(password))
    return 'Password must contain at least one letter and one number.';
  return null;
}

// Public client ID only — the secret never leaves the server.
router.get('/config', (req, res) => {
  res.json({ googleClientId: process.env.GOOGLE_CLIENT_ID || '' });
});

router.post('/signup', async (req, res) => {
  try {
    const { name, email, password } = req.body || {};
    const err = validateSignup({ name, email, password });
    if (err) return res.status(400).json({ error: err });

    if (await User.exists({ email: email.toLowerCase() }))
      return res.status(409).json({ error: 'An account with that email already exists.' });

    const user = new User({ name: name.trim(), email, provider: 'local' });
    await user.setPassword(password);
    await user.save();
    issueSession(res, user._id.toString());
    res.status(201).json({ user: user.toSafeJSON() });
  } catch (e) {
    console.error('signup error:', e.message);
    res.status(500).json({ error: 'Could not create account.' });
  }
});

router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password)
      return res.status(400).json({ error: 'Email and password are required.' });

    const user = await User.findOne({ email: email.toLowerCase() }).select('+passwordHash');
    const invalid = () => res.status(401).json({ error: 'Invalid email or password.' });
    if (!user || !(await user.verifyPassword(password))) return invalid();

    issueSession(res, user._id.toString());
    res.json({ user: user.toSafeJSON() });
  } catch (e) {
    console.error('login error:', e.message);
    res.status(500).json({ error: 'Could not log in.' });
  }
});

router.post('/google', async (req, res) => {
  try {
    const { credential } = req.body || {};
    if (!credential) return res.status(400).json({ error: 'Missing Google credential.' });

    const ticket = await googleClient.verifyIdToken({
      idToken: credential,
      audience: process.env.GOOGLE_CLIENT_ID,
    });
    const { sub: googleId, email, name, picture } = ticket.getPayload();

    // Link by googleId, then merge by email, else create.
    let user = await User.findOne({ googleId });
    if (!user) {
      user = await User.findOne({ email: email.toLowerCase() });
      if (user) {
        user.googleId = googleId;
        if (!user.avatar) user.avatar = picture;
      } else {
        user = new User({
          name: name || email.split('@')[0],
          email,
          googleId,
          avatar: picture,
          provider: 'google',
        });
      }
      await user.save();
    }
    issueSession(res, user._id.toString());
    res.json({ user: user.toSafeJSON() });
  } catch (e) {
    console.error('google auth error:', e.message);
    res.status(401).json({ error: 'Google sign-in failed.' });
  }
});

router.post('/logout', (req, res) => {
  res.clearCookie('token');
  res.json({ ok: true });
});

router.get('/me', requireAuth, async (req, res) => {
  const user = await User.findById(req.userId).lean();
  if (!user) return res.status(404).json({ error: 'User not found.' });
  res.json({ user: { id: user._id, name: user.name, email: user.email, avatar: user.avatar, provider: user.provider } });
});

export default router;
