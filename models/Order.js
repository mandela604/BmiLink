const mongoose = require('mongoose');
const { v4: uuidv4 } = require('uuid');

const OrderItemSchema = new mongoose.Schema({
  productId: { type: String, default: '' },
  name:      { type: String, default: '' },
  price:     { type: Number, default: 0 },
  qty:       { type: Number, default: 1 },
  emoji:     { type: String, default: '📦' },
}, { _id: false });

const OrderSchema = new mongoose.Schema({
  id:        { type: String, default: () => uuidv4(), unique: true },
  orderId:   { type: String, unique: true },
  storeId:   { type: String, ref: 'Store' },
  items:     [OrderItemSchema],
  total:     { type: Number, default: 0 },
  buyerName: { type: String, default: '' },
  buyerWa:   { type: String, default: '' },
  note:      { type: String, default: '' },
  status:    { type: String, enum: ['pending', 'confirmed', 'delivered', 'cancelled'], default: 'pending' },
}, { timestamps: true, versionKey: false });

OrderSchema.index({ storeId: 1, createdAt: -1 });

module.exports = mongoose.model('Order', OrderSchema);
