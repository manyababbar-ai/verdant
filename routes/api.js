// routes/api.js
// ------------------------------------------------------------
// Authenticated application API:
//   GET    /api/factors        public factor snapshot (single source of truth)
//   POST   /api/calculate      validate -> compute -> save a report
//   POST   /api/chat           ask the assistant
//   GET    /api/reports        this user's reports, newest first
//   DELETE /api/reports/:id    delete one report (DB-synced)
//
// Read paths use .lean() (plain objects, no Mongoose hydration)
// for speed, and we avoid redundant User.findById round-trips —
// the userId from the JWT is enough to scope every query.
// ------------------------------------------------------------
import { Router } from 'express';
import mongoose from 'mongoose';
import { requireAuth } from '../middleware/auth.js';
import { calculateCarbon, getFactors } from '../services/carbon.js';
import { getAdvice } from '../services/assistant.js';
import { validateCalculation, validateChat } from '../services/validate.js';
import Report from '../models/Report.js';

const router = Router();

// Factors are static per deploy, so allow brief client caching.
router.get('/factors', (req, res) => {
  res.set('Cache-Control', 'public, max-age=3600');
  res.json(getFactors());
});

// Calculate + persist. No User lookup needed — we scope by req.userId.
router.post('/calculate', requireAuth, async (req, res) => {
  const v = validateCalculation(req.body);
  if (!v.ok) return res.status(400).json({ error: v.error });

  try {
    const result = calculateCarbon(v.value);
    const report = await Report.create({
      userId: req.userId,
      score: result.score,
      region: result.region,
      breakdown: result.breakdown,
      inputs: v.value,
    });
    res.json({ ...result, report: serialize(report) });
  } catch (e) {
    console.error('calculate error:', e.message);
    res.status(500).json({ error: 'Calculation failed.' });
  }
});

router.post('/chat', requireAuth, async (req, res) => {
  const v = validateChat(req.body);
  if (!v.ok) return res.status(400).json({ error: v.error });

  try {
    // Use the context the client just calculated; else the latest saved report.
    let ctx = v.value.context;
    if (!ctx || typeof ctx.score !== 'number') {
      const last = await Report.findOne({ userId: req.userId }).sort({ createdAt: -1 }).lean();
      ctx = last
        ? { score: last.score, breakdown: last.breakdown, inputs: last.inputs, region: last.region }
        : { score: 0, breakdown: {}, inputs: {}, region: 'GLOBAL' };
    }
    res.json({ reply: await getAdvice(ctx, v.value.message) });
  } catch (e) {
    console.error('chat error:', e.message);
    res.status(500).json({ error: 'Assistant is unavailable right now.' });
  }
});

// Newest-first, served from the { userId, createdAt } index. Capped at 50.
router.get('/reports', requireAuth, async (req, res) => {
  const reports = await Report.find({ userId: req.userId })
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();
  res.json({ reports: reports.map(serialize) });
});

// Delete one report — DB-synced. Scoped to the owner so users
// can never delete someone else's data.
router.delete('/reports/:id', requireAuth, async (req, res) => {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id))
    return res.status(400).json({ error: 'Invalid report id.' });

  const deleted = await Report.findOneAndDelete({ _id: id, userId: req.userId });
  if (!deleted) return res.status(404).json({ error: 'Report not found.' });
  res.json({ ok: true, id });
});

/** Shape a report document for the client. */
function serialize(r) {
  return {
    id: r._id,
    score: r.score,
    region: r.region,
    breakdown: r.breakdown,
    inputs: r.inputs,
    createdAt: r.createdAt,
  };
}

export default router;
