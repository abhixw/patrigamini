const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      maxlength: [50, 'Name cannot exceed 50 characters'],
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true, // unique index: a second account with the same email gets 409
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, 'Email is not valid'],
    },
    // Only the bcrypt hash is stored, never the password. select: false keeps it out of
    // every query unless a query explicitly asks for it (only login does).
    passwordHash: { type: String, required: true, select: false },
    // 'admin' accounts come only from the admin sign-up, which needs the server's
    // ADMIN_INVITE_CODE, or from the seed script. The passenger sign-up always creates 'user'.
    role: { type: String, enum: ['user', 'admin'], default: 'user' },
  },
  { timestamps: true }
);

// Never send the hash to a client, even if it was loaded.
userSchema.set('toJSON', {
  transform: (doc, ret) => {
    delete ret.passwordHash;
    delete ret.__v;
    return ret;
  },
});

module.exports = mongoose.model('User', userSchema);
