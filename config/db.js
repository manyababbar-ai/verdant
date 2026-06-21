// config/db.js
// ------------------------------------------------------------
// Centralised MongoDB connection. Fails fast and loud so the app
// never serves traffic in a half-broken state.
// ------------------------------------------------------------
import mongoose from 'mongoose';

export async function connectDB() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('✖  MONGODB_URI is not set. Check your .env file.');
    process.exit(1);
  }
  try {
    mongoose.set('strictQuery', true);
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });
    console.log('✔  MongoDB connected');
  } catch (err) {
    console.error('✖  MongoDB connection error:', err.message);
    process.exit(1);
  }
}
