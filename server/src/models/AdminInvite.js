const mongoose = require('mongoose');

// A one-time invite for one email to become an admin. Only a hash of the link's token is
// stored (like a password), so someone who reads the database can't use a pending invite.
const adminInviteSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: [true, 'Email is required'],
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, 'Email is not valid'],
    },
    tokenHash: { type: String, required: true, unique: true, select: false },
    invitedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    expiresAt: { type: Date, required: true },
    usedAt: { type: Date, default: null },
    usedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    revokedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

adminInviteSchema.index({ email: 1, createdAt: -1 });

adminInviteSchema.set('toJSON', {
  transform: (doc, ret) => {
    delete ret.tokenHash;
    delete ret.__v;
    return ret;
  },
});

module.exports = mongoose.model('AdminInvite', adminInviteSchema);
