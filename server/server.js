require('dotenv').config();
const path = require('path');
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');

const groupsRouter = require('./routes/groups');
const participantsRouter = require('./routes/participants');
const expensesRouter = require('./routes/expenses');
const settlementsRouter = require('./routes/settlements');

const app = express();
const PORT = process.env.PORT || 3000;
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/spenders';
const TEAM_ACCESS_CODE = process.env.TEAM_ACCESS_CODE || '';

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public')));

app.get('/team-access/status', (_req, res) => {
  res.json({ enabled: Boolean(TEAM_ACCESS_CODE) });
});

app.post('/team-access/verify', (req, res) => {
  if (!TEAM_ACCESS_CODE) return res.json({ ok: true });
  if (req.body?.code === TEAM_ACCESS_CODE) return res.json({ ok: true });
  return res.status(401).json({ error: 'Invalid team access code' });
});

app.use((req, res, next) => {
  if (!TEAM_ACCESS_CODE) return next();
  if (req.path.startsWith('/api/') || req.path.startsWith('/team-access/')) return next();
  if (req.get('x-team-access-code') === TEAM_ACCESS_CODE) return next();
  return res.status(401).json({ error: 'Team access code is required' });
});

app.use('/groups', groupsRouter);
app.use('/participants', participantsRouter);
app.use('/expenses', expensesRouter);
app.use('/settlements', settlementsRouter);

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', db: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected' });
});

async function start() {
  try {
    await mongoose.connect(MONGODB_URI);
    console.log('MongoDB connected');
  } catch (err) {
    console.error('MongoDB connection failed:', err.message);
    console.error('Start MongoDB or set MONGODB_URI in .env');
  }

  app.listen(PORT, () => {
    console.log(`Spenders running at http://localhost:${PORT}`);
  });
}

start();
