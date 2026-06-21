// models/Report.js
// ------------------------------------------------------------
// A saved carbon calculation ("report"). Kept in its own
// collection keyed by userId so:
//   - user documents stay small and cheap to load
//   - history can be paginated and sorted efficiently
//   - a single report can be deleted by _id with one DB call
//
// The compound index { userId, createdAt } makes "this user's
// reports, newest first" an indexed query rather than a scan —
// exactly the access pattern the dashboard uses.
// ------------------------------------------------------------
import mongoose from 'mongoose';

const reportSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    score: { type: Number, required: true },
    region: { type: String, required: true },
    breakdown: {
      transport: Number,
      energy: Number,
      diet: Number,
      cooking: Number,
    },
    inputs: {
      region: String,
      distanceKm: Number,
      vehicleType: String,
      electricityKwh: Number,
      diet: String,
      cookingFuel: String,
      cookingHours: Number,
    },
  },
  { timestamps: true }
);

// Newest-first history per user, served straight from the index.
reportSchema.index({ userId: 1, createdAt: -1 });

export default mongoose.model('Report', reportSchema);
