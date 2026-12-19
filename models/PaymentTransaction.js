// models/PaymentTransaction.js
// One record per checkout attempt; the payment reference maps webhooks back
// to the user and plan (Bachs webhooks only carry the reference).
const mongoose = require('mongoose');
const { v4: uuidv4 } = require('uuid');

const PaymentTransactionSchema = new mongoose.Schema({
  id:        { type: String, default: () => uuidv4(), unique: true },
  reference: { type: String, required: true, unique: true },
  userId:    { type: String, required: true, ref: 'User', index: true },
  plan:      { type: String, required: true, enum: ['pro', 'business'] },
  amount:    { type: Number, required: true }, // NGN, major units
  currency:  { type: String, default: 'NGN' },
  provider:  { type: String, required: true, enum: ['bachs', 'paystack', 'flutterwave'] },
  status:    { type: String, enum: ['pending', 'success', 'failed', 'abandoned'], default: 'pending', index: true },
  providerRef: { type: String, default: '' },
  fulfilledAt: { type: Date, default: null },
}, { timestamps: true, versionKey: false });

module.exports = mongoose.model('PaymentTransaction', PaymentTransactionSchema);
