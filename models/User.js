// models/User.js
// ------------------------------------------------------------
// Application user. Supports local (email+password) and Google
// accounts on one document. Reports are stored in a SEPARATE
// collection (see Report.js) rather than an ever-growing array,
// which keeps user documents small and queries fast.
// ------------------------------------------------------------
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: {
      type: String,
      required: true,
      unique: true, // unique already builds an index — no need to re-declare
      lowercase: true,
      trim: true,
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Invalid email address'],
    },
    passwordHash: { type: String, select: false }, // never returned by default
    googleId: { type: String, index: true, sparse: true }, // fast Google lookups
    avatar: String,
    provider: { type: String, enum: ['local', 'google'], default: 'local' },
  },
  { timestamps: true }
);

/** Hash and store a plaintext password (bcrypt cost 12). */
userSchema.methods.setPassword = async function (plain) {
  this.passwordHash = await bcrypt.hash(plain, 12);
};

/** Constant-time compare; false if the account has no local password. */
userSchema.methods.verifyPassword = async function (plain) {
  if (!this.passwordHash) return false;
  return bcrypt.compare(plain, this.passwordHash);
};

/** Client-safe projection (never leaks the hash). */
userSchema.methods.toSafeJSON = function () {
  return {
    id: this._id,
    name: this.name,
    email: this.email,
    avatar: this.avatar,
    provider: this.provider,
  };
};

export default mongoose.model('User', userSchema);
