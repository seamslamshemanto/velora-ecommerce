const path = require('path');
const fs = require('fs');
const { DatabaseSync } = require('node:sqlite');
const bcrypt = require('bcryptjs');

const dataDir = path.join(__dirname, '..', 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const db = new DatabaseSync(path.join(dataDir, 'velora.db'));

// Initialize schema
db.exec(`
  PRAGMA journal_mode = WAL;

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'admin',
    created_at INTEGER NOT NULL DEFAULT (unixepoch())
  );

  CREATE TABLE IF NOT EXISTS products (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    category TEXT NOT NULL,
    price REAL NOT NULL,
    original_price REAL,
    stock INTEGER NOT NULL DEFAULT 0,
    rating REAL NOT NULL DEFAULT 4.8,
    reviews INTEGER NOT NULL DEFAULT 1,
    badge TEXT DEFAULT '',
    color TEXT DEFAULT '',
    sizes_json TEXT NOT NULL DEFAULT '["One Size"]',
    image TEXT NOT NULL,
    description TEXT NOT NULL,
    created_at INTEGER NOT NULL DEFAULT (unixepoch())
  );

  CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY,
    customer_name TEXT NOT NULL,
    customer_email TEXT NOT NULL,
    customer_phone TEXT NOT NULL,
    shipping_address_json TEXT NOT NULL,
    payment_method TEXT NOT NULL,
    payment_status TEXT NOT NULL DEFAULT 'pending',
    stripe_session_id TEXT,
    promo_code TEXT,
    discount REAL NOT NULL DEFAULT 0,
    shipping_fee REAL NOT NULL DEFAULT 0,
    total REAL NOT NULL,
    status TEXT NOT NULL DEFAULT 'Processing',
    items_json TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
`);

const DEFAULT_PRODUCTS = [
  {
    id: 'vlr-01',
    title: 'Cashmere Atelier Overcoat',
    category: 'Fashion',
    price: 890,
    originalPrice: null,
    stock: 14,
    rating: 4.9,
    reviews: 42,
    badge: 'Bestseller',
    color: 'Camel Melange',
    sizes: ['XS', 'S', 'M', 'L', 'XL'],
    image: 'https://images.unsplash.com/photo-1539533018447-63fcce2678e3?auto=format&fit=crop&w=900&q=80',
    description: 'Double-faced Italian cashmere coat tailored with a relaxed architectural lapel, horn buttons, and silk-lined sleeves.',
    createdAt: 1700000012
  },
  {
    id: 'vlr-02',
    title: 'Chronographe Minimaliste 40mm',
    category: 'Accessories',
    price: 640,
    originalPrice: 780,
    stock: 4,
    rating: 4.8,
    reviews: 31,
    badge: 'Sale',
    color: 'Brushed Gold / Obsidian',
    sizes: ['40mm'],
    image: 'https://images.unsplash.com/photo-1524592094714-0f0654e20314?auto=format&fit=crop&w=900&q=80',
    description: 'Swiss quartz movement housed in a 316L brushed stainless case with sapphire crystal and vegetable-tanned calfskin strap.',
    createdAt: 1700000011
  },
  {
    id: 'vlr-03',
    title: 'Aurelia Acoustic Over-Ear',
    category: 'Electronics',
    price: 520,
    originalPrice: null,
    stock: 18,
    rating: 4.9,
    reviews: 64,
    badge: 'New',
    color: 'Warm Titanium',
    sizes: ['One Size'],
    image: 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=900&q=80',
    description: 'Studio-grade active noise-cancelling headphones crafted with anodized aluminum yokes and supple lambskin ear cushions.',
    createdAt: 1700000010
  },
  {
    id: 'vlr-04',
    title: 'Sculptural Travertine Lamp',
    category: 'Home',
    price: 340,
    originalPrice: null,
    stock: 7,
    rating: 4.7,
    reviews: 19,
    badge: 'Limited',
    color: 'Raw Travertine',
    sizes: ['Standard'],
    image: 'https://images.unsplash.com/photo-1507473885765-e6ed057f782c?auto=format&fit=crop&w=900&q=80',
    description: 'Carved from solid Italian travertine stone with a warm 2700K dimmable linen-diffused glow for serene evening spaces.',
    createdAt: 1700000009
  },
  {
    id: 'vlr-05',
    title: 'Palazzo Structured Leather Tote',
    category: 'Accessories',
    price: 720,
    originalPrice: 850,
    stock: 5,
    rating: 4.9,
    reviews: 53,
    badge: 'Sale',
    color: 'Espresso',
    sizes: ['Medium', 'Large'],
    image: 'https://images.unsplash.com/photo-1584917865442-de89df76afd3?auto=format&fit=crop&w=900&q=80',
    description: 'Full-grain Tuscan calfskin tote with hand-painted edges, suede interior compartment, and brushed champagne-gold clasp.',
    createdAt: 1700000008
  },
  {
    id: 'vlr-06',
    title: 'Silk Charmeuse Evening Slip',
    category: 'Fashion',
    price: 460,
    originalPrice: null,
    stock: 11,
    rating: 4.8,
    reviews: 27,
    badge: 'New',
    color: 'Champagne Ivory',
    sizes: ['XS', 'S', 'M', 'L'],
    image: 'https://images.unsplash.com/photo-1595777457583-95e059d581b8?auto=format&fit=crop&w=900&q=80',
    description: 'Bias-cut 22-momme mulberry silk dress with delicate French seams and fluid drape that moves effortlessly.',
    createdAt: 1700000007
  },
  {
    id: 'vlr-07',
    title: 'Monolith Wireless Speaker',
    category: 'Electronics',
    price: 410,
    originalPrice: null,
    stock: 3,
    rating: 4.6,
    reviews: 22,
    badge: '',
    color: 'Matte Obsidian',
    sizes: ['One Size'],
    image: 'https://images.unsplash.com/photo-1545454675-3531b543be5d?auto=format&fit=crop&w=900&q=80',
    description: 'Omnidirectional 360-degree acoustic sculpture wrapped in acoustic wool fabric with 24-hour battery endurance.',
    createdAt: 1700000006
  },
  {
    id: 'vlr-08',
    title: 'Artisan Ceramic Vase Trio',
    category: 'Home',
    price: 185,
    originalPrice: 230,
    stock: 16,
    rating: 4.8,
    reviews: 38,
    badge: 'Sale',
    color: 'Alabaster Matte',
    sizes: ['Set of 3'],
    image: 'https://images.unsplash.com/photo-1612196808214-b8e1d6145a8c?auto=format&fit=crop&w=900&q=80',
    description: 'Wheel-thrown stoneware vessels finished in a chalky mineral glaze, designed to display dried botanicals or stand alone.',
    createdAt: 1700000005
  },
  {
    id: 'vlr-09',
    title: 'Riviera Acetate Sunglasses',
    category: 'Accessories',
    price: 265,
    originalPrice: null,
    stock: 21,
    rating: 4.7,
    reviews: 29,
    badge: 'Bestseller',
    color: 'Tortoiseshell / Gold',
    sizes: ['One Size'],
    image: 'https://images.unsplash.com/photo-1511499767150-a48a237f0083?auto=format&fit=crop&w=900&q=80',
    description: 'Hand-polished Japanese cellulose acetate frames fitted with anti-reflective Carl Zeiss polarized lenses.',
    createdAt: 1700000004
  },
  {
    id: 'vlr-10',
    title: 'Merino Ribbed Knit Cardigan',
    category: 'Fashion',
    price: 310,
    originalPrice: null,
    stock: 9,
    rating: 4.8,
    reviews: 17,
    badge: '',
    color: 'Oatmeal',
    sizes: ['S', 'M', 'L'],
    image: 'https://images.unsplash.com/photo-1434389677669-e08b4cac3105?auto=format&fit=crop&w=900&q=80',
    description: 'Extra-fine Australian merino wool knitted in a dense fisherman rib with mother-of-pearl closures.',
    createdAt: 1700000003
  },
  {
    id: 'vlr-11',
    title: 'Oud & Bergamot Bougie',
    category: 'Home',
    price: 95,
    originalPrice: null,
    stock: 28,
    rating: 4.9,
    reviews: 74,
    badge: 'Bestseller',
    color: 'Smoked Amber Glass',
    sizes: ['280g'],
    image: 'https://images.unsplash.com/photo-1602874801007-bd458bb1b8b6?auto=format&fit=crop&w=900&q=80',
    description: 'Hand-poured botanical soy and beeswax candle layered with Calabrian bergamot, smoked oud, and white cedar.',
    createdAt: 1700000002
  },
  {
    id: 'vlr-12',
    title: 'Leica-Inspired Compact Camera',
    category: 'Electronics',
    price: 1290,
    originalPrice: null,
    stock: 2,
    rating: 5.0,
    reviews: 15,
    badge: 'Limited',
    color: 'Silver / Black Leatherette',
    sizes: ['Body + 35mm'],
    image: 'https://images.unsplash.com/photo-1516035069371-29a1b244cc32?auto=format&fit=crop&w=900&q=80',
    description: 'Precision milled aluminum rangefinder-style digital camera with a fast f/1.7 prime lens for timeless street editorial.',
    createdAt: 1700000001
  }
];

function mapProductRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    title: row.title,
    category: row.category,
    price: row.price,
    originalPrice: row.original_price,
    stock: row.stock,
    rating: row.rating,
    reviews: row.reviews,
    badge: row.badge || '',
    color: row.color || '',
    sizes: JSON.parse(row.sizes_json || '["One Size"]'),
    image: row.image,
    description: row.description,
    createdAt: row.created_at
  };
}

function seedProducts(forceReset = false) {
  if (forceReset) {
    db.exec('DELETE FROM products');
  }
  const count = db.prepare('SELECT COUNT(*) AS cnt FROM products').get().cnt;
  if (count > 0) return;

  const insert = db.prepare(`
    INSERT INTO products (id, title, category, price, original_price, stock, rating, reviews, badge, color, sizes_json, image, description, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const p of DEFAULT_PRODUCTS) {
    insert.run(
      p.id,
      p.title,
      p.category,
      p.price,
      p.originalPrice,
      p.stock,
      p.rating,
      p.reviews,
      p.badge || '',
      p.color || '',
      JSON.stringify(p.sizes || ['One Size']),
      p.image,
      p.description,
      p.createdAt
    );
  }
}

function seedAdminUser() {
  const adminEmail = (process.env.ADMIN_EMAIL || 'admin@velora.com').trim().toLowerCase();
  const adminPass = process.env.ADMIN_PASSWORD || 'admin123';
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(adminEmail);
  if (!existing) {
    const hash = bcrypt.hashSync(adminPass, 10);
    db.prepare('INSERT INTO users (email, password_hash, role) VALUES (?, ?, ?)').run(adminEmail, hash, 'admin');
  }
}

seedProducts(false);
seedAdminUser();

module.exports = {
  db,
  mapProductRow,
  seedProducts
};
