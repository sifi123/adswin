// server.js
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { body, validationResult } = require('express-validator');
const { JSONFile, Low } = require('lowdb');
const { nanoid } = require('nanoid');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 4000;
const JWT_SECRET = process.env.JWT_SECRET || 'dev_secret';
const TOKEN_EXPIRES_IN = process.env.TOKEN_EXPIRES_IN || '7d';

// lowdb setup
const file = path.join(__dirname, 'db.json');
const adapter = new JSONFile(file);
const db = new Low(adapter);

async function initDB() {
  await db.read();
  db.data ||= { users: [], withdrawals: [], ads: [], settings: {} };

  // seed ads if empty
  if (!db.data.ads || db.data.ads.length === 0) {
    db.data.ads = [
      { id: 1, title: 'Product Launch Ad', duration: 30, reward: 50, icon: '🎯' },
      { id: 2, title: 'Mobile App Promo', duration: 30, reward: 50, icon: '📱' },
      { id: 3, title: 'E-commerce Sale', duration: 30, reward: 50, icon: '🛒' },
      { id: 4, title: 'Travel Package', duration: 30, reward: 50, icon: '✈️' },
      { id: 5, title: 'Online Course', duration: 30, reward: 50, icon: '📚' },
      { id: 6, title: 'Fitness Program', duration: 30, reward: 50, icon: '💪' },
      { id: 7, title: 'Streaming Service', duration: 30, reward: 50, icon: '🎬' },
      { id: 8, title: 'Food Delivery', duration: 30, reward: 50, icon: '🍔' }
    ];
    await db.write();
  }
}
initDB();

// middleware
app.use(cors());
app.use(express.json());

// helpers
function createToken(user) {
  return jwt.sign({ id: user.id, email: user.email }, JWT_SECRET, { expiresIn: TOKEN_EXPIRES_IN });
}
async function findUserByEmail(email) {
  await db.read();
  return db.data.users.find(u => u.email === email.toLowerCase());
}
async function findUserById(id) {
  await db.read();
  return db.data.users.find(u => u.id === id);
}
function authMiddleware(req, res, next) {
  const auth = req.headers.authorization;
  if (!auth) return res.status(401).json({ error: 'Unauthorized' });
  const token = auth.split(' ')[1];
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    req.user = payload;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid token' });
  }
}

// ROUTES

// Health
app.get('/api/health', (req, res) => res.json({ ok: true }));

/**
 * Signup
 * body: { name, email, password, referralCode (optional) }
 */
app.post('/api/signup',
  body('name').trim().notEmpty(),
  body('email').isEmail(),
  body('password').isLength({ min: 6 }),
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    await db.read();
    const { name, email, password, referralCode } = req.body;
    const existing = await findUserByEmail(email);
    if (existing) return res.status(400).json({ error: 'Email already registered' });

    const hashed = await bcrypt.hash(password, 10);
    const id = nanoid();
    const newUser = {
      id,
      name,
      email: email.toLowerCase(),
      password: hashed,
      coins: 0,
      balance: 0,
      referralCode: nanoid(8).toUpperCase(),
      referrals: 0,
      referralEarnings: 0,
      adsWatched: 0,
      lastBonusClaim: null,
      createdAt: new Date().toISOString()
    };

    // apply referral bonus if code provided
    if (referralCode) {
      const ref = db.data.users.find(u => u.referralCode === referralCode);
      if (ref) {
        newUser.coins += 50;
        newUser.balance += 0.5;
        ref.referrals = (ref.referrals || 0) + 1;
        ref.referralEarnings = (ref.referralEarnings || 0) + 100;
        ref.coins = (ref.coins || 0) + 100;
        ref.balance = (ref.balance || 0) + 1.0;
      }
    }

    db.data.users.push(newUser);
    await db.write();

    const token = createToken(newUser);
    res.json({ user: { id: newUser.id, name: newUser.name, email: newUser.email, coins: newUser.coins, balance: newUser.balance, referralCode: newUser.referralCode }, token });
  });

/**
 * Login
 * body: { email, password }
 */
app.post('/api/login',
  body('email').isEmail(),
  body('password').exists(),
  async (req, res) => {
    const { email, password } = req.body;
    const user = await findUserByEmail(email);
    if (!user) return res.status(400).json({ error: 'Invalid credentials' });
    const match = await bcrypt.compare(password, user.password);
    if (!match) return res.status(400).json({ error: 'Invalid credentials' });

    const token = createToken(user);
    res.json({ user: { id: user.id, name: user.name, email: user.email, coins: user.coins, balance: user.balance, referralCode: user.referralCode, referrals: user.referrals || 0, referralEarnings: user.referralEarnings || 0, adsWatched: user.adsWatched || 0 }, token });
  });

/**
 * Get current user
 */
app.get('/api/me', authMiddleware, async (req, res) => {
  const user = await findUserById(req.user.id);
  if (!user) return res.status(404).json({ error: 'User not found' });
  const safe = { id: user.id, name: user.name, email: user.email, coins: user.coins, balance: user.balance, referralCode: user.referralCode, referrals: user.referrals, referralEarnings: user.referralEarnings, adsWatched: user.adsWatched, lastBonusClaim: user.lastBonusClaim };
  res.json({ user: safe });
});

/**
 * Get ads list
 */
app.get('/api/ads', async (req, res) => {
  await db.read();
  res.json({ ads: db.data.ads || [] });
});

/**
 * Claim ad reward (user watched ad)
 * body: { adId }
 */
app.post('/api/ads/claim', authMiddleware, body('adId').isInt(), async (req, res) => {
  const { adId } = req.body;
  await db.read();
  const ad = db.data.ads.find(a => a.id === Number(adId));
  if (!ad) return res.status(400).json({ error: 'Ad not found' });

  const user = db.data.users.find(u => u.id === req.user.id);
  if (!user) return res.status(404).json({ error: 'User not found' });

  user.coins = (user.coins || 0) + ad.reward;
  user.balance = (user.balance || 0) + ad.reward * 0.01;
  user.adsWatched = (user.adsWatched || 0) + 1;

  await db.write();
  res.json({ message: `You earned ${ad.reward} coins`, user: { coins: user.coins, balance: user.balance, adsWatched: user.adsWatched } });
});

/**
 * Daily bonus
 */
app.post('/api/daily-bonus', authMiddleware, async (req, res) => {
  await db.read();
  const user = db.data.users.find(u => u.id === req.user.id);
  if (!user) return res.status(404).json({ error: 'User not found' });

  const now = new Date();
  if (user.lastBonusClaim) {
    const last = new Date(user.lastBonusClaim);
    const diff = now - last;
    if (diff < 24 * 60 * 60 * 1000) {
      return res.status(400).json({ error: 'Daily bonus not yet available' });
    }
  }

  const bonus = 100;
  user.coins = (user.coins || 0) + bonus;
  user.balance = (user.balance || 0) + bonus * 0.01;
  user.lastBonusClaim = now.toISOString();
  await db.write();

  res.json({ message: 'Daily bonus claimed', bonus, user: { coins: user.coins, balance: user.balance, lastBonusClaim: user.lastBonusClaim } });
});

/**
 * Withdraw request
 * body: { amount, method, account }
 */
app.post('/api/withdraw', authMiddleware,
  body('amount').isInt({ min: 1 }),
  body('method').isString().notEmpty(),
  body('account').isString().notEmpty(),
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    const { amount, method, account } = req.body;
    await db.read();
    const user = db.data.users.find(u => u.id === req.user.id);
    if (!user) return res.status(404).json({ error: 'User not found' });

    if (amount > (user.coins || 0)) return res.status(400).json({ error: 'Insufficient coins' });

    const withdrawal = {
      id: nanoid(),
      userId: user.id,
      amount,
      method,
      account,
      status: 'pending',
      createdAt: new Date().toISOString()
    };
    db.data.withdrawals.push(withdrawal);
    user.coins -= amount;
    user.balance -= amount * 0.01;
    await db.write();

    res.json({ message: 'Withdrawal request submitted', withdrawal });
  });

/**
 * Get withdrawal history (for current user)
 */
app.get('/api/withdrawals', authMiddleware, async (req, res) => {
  await db.read();
  const list = (db.data.withdrawals || []).filter(w => w.userId === req.user.id);
  res.json({ withdrawals: list });
});

/**
 * Referral info (simple)
 */
app.get('/api/referral', authMiddleware, async (req, res) => {
  await db.read();
  const user = db.data.users.find(u => u.id === req.user.id);
  if (!user) return res.status(404).json({ error: 'User not found' });

  res.json({ referralCode: user.referralCode, referrals: user.referrals || 0, referralEarnings: user.referralEarnings || 0 });
});

/**
 * Contact form (just store in DB)
 */
app.post('/api/contact', body('name').notEmpty(), body('email').isEmail(), body('message').notEmpty(), async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  await db.read();
  db.data.messages ||= [];
  const msg = { id: nanoid(), ...req.body, createdAt: new Date().toISOString() };
  db.data.messages.push(msg);
  await db.write();
  res.json({ message: 'Message received' });
});

// static (optional) - serve frontend build or index
app.use('/static', express.static(path.join(__dirname, 'public')));

// start server
app.listen(PORT, () => {
  console.log(`Server started on http://localhost:${PORT}`);
});
