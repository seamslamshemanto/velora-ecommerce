const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { db } = require('../db');
const { COOKIE_NAME, JWT_SECRET, getTokenFromRequest, signAdminToken } = require('../middleware/auth');

const router = express.Router();

router.post('/login', (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }

  const normalizedEmail = String(email).trim().toLowerCase();
  const user = db.prepare('SELECT id, email, password_hash, role FROM users WHERE email = ?').get(normalizedEmail);

  if (!user || !bcrypt.compareSync(String(password), user.password_hash)) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }

  const token = signAdminToken(user);
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 7 * 24 * 60 * 60 * 1000
  });

  res.json({
    user: { id: user.id, email: user.email, role: user.role }
  });
});

router.post('/logout', (_req, res) => {
  res.clearCookie(COOKIE_NAME, { httpOnly: true, sameSite: 'lax' });
  res.json({ ok: true });
});

router.get('/me', (req, res) => {
  const token = getTokenFromRequest(req);
  if (!token) {
    return res.json({ isAdmin: false, user: null });
  }
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    return res.json({
      isAdmin: payload.role === 'admin',
      user: { id: payload.id, email: payload.email, role: payload.role }
    });
  } catch {
    return res.json({ isAdmin: false, user: null });
  }
});

module.exports = router;
