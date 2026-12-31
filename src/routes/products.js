const express = require('express');
const { db, mapProductRow, seedProducts } = require('../db');
const { requireAdmin } = require('../middleware/auth');

const router = express.Router();

// Public: list all products
router.get('/', (_req, res) => {
  const rows = db.prepare('SELECT * FROM products ORDER BY created_at DESC').all();
  res.json(rows.map(mapProductRow));
});

// Admin: add new product
router.post('/', requireAdmin, (req, res) => {
  const { title, category, price, originalPrice, stock, badge, sizes, color, image, description } = req.body || {};
  if (!title || !category || price === undefined || stock === undefined || !image || !description) {
    return res.status(400).json({ error: 'Missing required product fields.' });
  }

  const id = 'vlr-' + Date.now().toString(36);
  const createdAt = Math.floor(Date.now() / 1000);
  const parsedSizes = Array.isArray(sizes) && sizes.length ? sizes : ['One Size'];

  db.prepare(`
    INSERT INTO products (id, title, category, price, original_price, stock, rating, reviews, badge, color, sizes_json, image, description, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    String(title).trim(),
    String(category).trim(),
    Number(price),
    originalPrice ? Number(originalPrice) : null,
    parseInt(stock, 10),
    5.0,
    1,
    badge ? String(badge).trim() : '',
    color ? String(color).trim() : 'Signature Finish',
    JSON.stringify(parsedSizes),
    String(image).trim(),
    String(description).trim(),
    createdAt
  );

  const created = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
  res.status(201).json(mapProductRow(created));
});

// Admin: update existing product
router.put('/:id', requireAdmin, (req, res) => {
  const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(req.params.id);
  if (!existing) {
    return res.status(404).json({ error: 'Product not found.' });
  }

  const { title, category, price, originalPrice, stock, badge, sizes, color, image, description } = req.body || {};
  const parsedSizes = Array.isArray(sizes) && sizes.length ? sizes : JSON.parse(existing.sizes_json || '["One Size"]');

  db.prepare(`
    UPDATE products
    SET title = ?, category = ?, price = ?, original_price = ?, stock = ?, badge = ?, color = ?, sizes_json = ?, image = ?, description = ?
    WHERE id = ?
  `).run(
    title !== undefined ? String(title).trim() : existing.title,
    category !== undefined ? String(category).trim() : existing.category,
    price !== undefined ? Number(price) : existing.price,
    originalPrice === null || originalPrice === '' ? null : Number(originalPrice ?? existing.original_price),
    stock !== undefined ? parseInt(stock, 10) : existing.stock,
    badge !== undefined ? String(badge).trim() : existing.badge,
    color !== undefined ? String(color).trim() : existing.color,
    JSON.stringify(parsedSizes),
    image !== undefined ? String(image).trim() : existing.image,
    description !== undefined ? String(description).trim() : existing.description,
    req.params.id
  );

  const updated = db.prepare('SELECT * FROM products WHERE id = ?').get(req.params.id);
  res.json(mapProductRow(updated));
});

// Admin: delete product
router.delete('/:id', requireAdmin, (req, res) => {
  const result = db.prepare('DELETE FROM products WHERE id = ?').run(req.params.id);
  if (result.changes === 0) {
    return res.status(404).json({ error: 'Product not found.' });
  }
  res.json({ ok: true });
});

// Admin: reset demo catalog
router.post('/reset-demo', requireAdmin, (_req, res) => {
  seedProducts(true);
  const rows = db.prepare('SELECT * FROM products ORDER BY created_at DESC').all();
  res.json(rows.map(mapProductRow));
});

module.exports = router;
