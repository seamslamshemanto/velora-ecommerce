const express = require('express');
const Stripe = require('stripe');
const { db } = require('../db');
const { requireAdmin } = require('../middleware/auth');
const { sendOrderConfirmationEmail } = require('../services/email');

const router = express.Router();

const PROMO_RATES = {
  VELORA10: 0.10,
  WELCOME20: 0.20
};
const FREE_SHIPPING_THRESHOLD = 150;
const STANDARD_SHIPPING_FEE = 15;

function getStripeClient() {
  const key = process.env.STRIPE_SECRET_KEY;
  return key && key.trim() ? new Stripe(key.trim()) : null;
}

function mapOrderRow(row) {
  return {
    id: row.id,
    date: row.created_at,
    customer: {
      fullName: row.customer_name,
      email: row.customer_email,
      phone: row.customer_phone,
      ...JSON.parse(row.shipping_address_json || '{}')
    },
    paymentMethod: row.payment_method,
    paymentStatus: row.payment_status,
    promoCode: row.promo_code,
    discount: row.discount,
    shippingFee: row.shipping_fee,
    total: row.total,
    status: row.status,
    items: JSON.parse(row.items_json || '[]')
  };
}

// Public: payment/email capability flags
router.get('/config', (_req, res) => {
  res.json({
    stripeEnabled: Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_SECRET_KEY.trim()),
    smtpEnabled: Boolean(process.env.SMTP_HOST && process.env.SMTP_USER)
  });
});

// Public: create order (Cash on Delivery, Demo Card, or Live Stripe Checkout)
router.post('/checkout', async (req, res) => {
  const { items, customer, paymentMethod, promoCode } = req.body || {};

  if (!Array.isArray(items) || !items.length) {
    return res.status(400).json({ error: 'Your shopping bag is empty.' });
  }
  if (!customer || !customer.fullName || !customer.email || !customer.address) {
    return res.status(400).json({ error: 'Complete shipping details are required.' });
  }

  // Validate stock and compute authoritative prices from SQLite
  let subtotal = 0;
  const resolvedItems = [];

  for (const item of items) {
    const product = db.prepare('SELECT * FROM products WHERE id = ?').get(item.productId);
    if (!product) {
      return res.status(400).json({ error: `Product ${item.productId} no longer exists.` });
    }
    const qty = Math.max(1, parseInt(item.quantity, 10) || 1);
    if (product.stock < qty) {
      return res.status(400).json({ error: `Insufficient stock for "${product.title}" (${product.stock} left).` });
    }
    subtotal += product.price * qty;
    resolvedItems.push({
      productId: product.id,
      title: product.title,
      size: item.size || 'One Size',
      quantity: qty,
      price: product.price
    });
  }

  const normalizedPromo = promoCode ? String(promoCode).trim().toUpperCase() : null;
  const rate = normalizedPromo && PROMO_RATES[normalizedPromo] ? PROMO_RATES[normalizedPromo] : 0;
  const discount = Number((subtotal * rate).toFixed(2));
  const discountedSubtotal = Math.max(0, subtotal - discount);
  const shippingFee = subtotal >= FREE_SHIPPING_THRESHOLD ? 0 : STANDARD_SHIPPING_FEE;
  const total = Number((discountedSubtotal + shippingFee).toFixed(2));

  const orderId = 'VLR-' + Math.floor(100000 + Math.random() * 900000);
  const createdAt = new Date().toISOString();

  // If Stripe Checkout is requested and configured
  if (paymentMethod === 'stripe') {
    const stripe = getStripeClient();
    if (!stripe) {
      return res.status(400).json({
        error: 'Stripe is not configured on the server yet. Add STRIPE_SECRET_KEY in .env or choose Cash on Delivery.'
      });
    }

    try {
      const baseUrl = process.env.BASE_URL || `http://localhost:${process.env.PORT || 8099}`;
      const session = await stripe.checkout.sessions.create({
        mode: 'payment',
        customer_email: customer.email,
        line_items: [
          {
            price_data: {
              currency: 'usd',
              product_data: {
                name: `VELORA Order ${orderId}`,
                description: resolvedItems.map((i) => `${i.quantity}x ${i.title} (${i.size})`).join(', ')
              },
              unit_amount: Math.round(total * 100)
            },
            quantity: 1
          }
        ],
        metadata: { orderId },
        success_url: `${baseUrl}/?stripe_session_id={CHECKOUT_SESSION_ID}&order_id=${orderId}`,
        cancel_url: `${baseUrl}/?stripe_cancelled=1`
      });

      // Save pending order & deduct stock
      const deduct = db.prepare('UPDATE products SET stock = MAX(0, stock - ?) WHERE id = ?');
      for (const item of resolvedItems) {
        deduct.run(item.quantity, item.productId);
      }

      db.prepare(`
        INSERT INTO orders (id, customer_name, customer_email, customer_phone, shipping_address_json, payment_method, payment_status, stripe_session_id, promo_code, discount, shipping_fee, total, status, items_json, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        orderId,
        customer.fullName,
        customer.email,
        customer.phone || '',
        JSON.stringify({ address: customer.address, city: customer.city, postal: customer.postal, country: customer.country }),
        'stripe',
        'pending',
        session.id,
        normalizedPromo,
        discount,
        shippingFee,
        total,
        'Processing',
        JSON.stringify(resolvedItems),
        createdAt
      );

      return res.json({ checkoutUrl: session.url, orderId });
    } catch (err) {
      return res.status(500).json({ error: `Stripe error: ${err.message}` });
    }
  }

  // Standard Cash on Delivery (or Demo Card)
  const deduct = db.prepare('UPDATE products SET stock = MAX(0, stock - ?) WHERE id = ?');
  for (const item of resolvedItems) {
    deduct.run(item.quantity, item.productId);
  }

  const paymentStatus = paymentMethod === 'card' ? 'paid_demo' : 'pending_cod';
  db.prepare(`
    INSERT INTO orders (id, customer_name, customer_email, customer_phone, shipping_address_json, payment_method, payment_status, stripe_session_id, promo_code, discount, shipping_fee, total, status, items_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    orderId,
    customer.fullName,
    customer.email,
    customer.phone || '',
    JSON.stringify({ address: customer.address, city: customer.city, postal: customer.postal, country: customer.country }),
    paymentMethod || 'cod',
    paymentStatus,
    null,
    normalizedPromo,
    discount,
    shippingFee,
    total,
    'Processing',
    JSON.stringify(resolvedItems),
    createdAt
  );

  const row = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
  const order = mapOrderRow(row);
  await sendOrderConfirmationEmail(order);

  res.status(201).json({ order });
});

// Verify Stripe return redirect
router.get('/stripe-verify', async (req, res) => {
  const { session_id: sessionId, order_id: orderId } = req.query;
  const stripe = getStripeClient();
  if (!stripe || !sessionId || !orderId) {
    return res.status(400).json({ error: 'Invalid verification request.' });
  }
  try {
    const session = await stripe.checkout.sessions.retrieve(String(sessionId));
    if (session.payment_status === 'paid') {
      db.prepare('UPDATE orders SET payment_status = ? WHERE id = ? AND stripe_session_id = ?').run('paid', String(orderId), String(sessionId));
      const row = db.prepare('SELECT * FROM orders WHERE id = ?').get(String(orderId));
      if (row) {
        const order = mapOrderRow(row);
        await sendOrderConfirmationEmail(order);
        return res.json({ order });
      }
    }
    return res.status(400).json({ error: 'Payment not completed.' });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// Admin: list all orders
router.get('/', requireAdmin, (_req, res) => {
  const rows = db.prepare('SELECT * FROM orders ORDER BY created_at DESC').all();
  res.json(rows.map(mapOrderRow));
});

// Admin: update order status
router.patch('/:id/status', requireAdmin, (req, res) => {
  const { status } = req.body || {};
  const allowed = ['Processing', 'Shipped', 'Delivered'];
  if (!allowed.includes(status)) {
    return res.status(400).json({ error: 'Invalid order status.' });
  }
  const result = db.prepare('UPDATE orders SET status = ? WHERE id = ?').run(status, req.params.id);
  if (result.changes === 0) {
    return res.status(404).json({ error: 'Order not found.' });
  }
  const updated = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id);
  res.json(mapOrderRow(updated));
});

module.exports = router;
