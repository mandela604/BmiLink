// models/ReferralCode.js
const mongoose = require('mongoose');
const { v4: uuidv4 } = require('uuid');

const ReferralUseSchema = new mongoose.Schema({
  userId: { type: String, required: true },
  at:     { type: Date, default: Date.now },
}, { _id: false });

const ReferralCodeSchema = new mongoose.Schema({
  id:        { type: String, default: () => uuidv4(), unique: true },
  code:      { type: String, required: true, unique: true, uppercase: true, trim: true, maxlength: 20 },
  ownerId:   { type: String, required: true, ref: 'User', index: true },
  ownerName: { type: String, default: '' },

  // Reward for the owner when someone uses the code
  rewardDays: { type: Number, default: 7, min: 1, max: 365 },

  maxUses:  { type: Number, default: null, min: 1 }, // null = unlimited
  used:     { type: Number, default: 0, min: 0 },
  active:   { type: Boolean, default: true },
  expiresAt: { type: Date, default: null },

  createdBy: { type: String, default: 'self' }, // admin id or 'self'
  uses: [ReferralUseSchema],
}, { timestamps: true, versionKey: false });

ReferralCodeSchema.index({ ownerId: 1 });

module.exports = mongoose.model('ReferralCode', ReferralCodeSchema);
