const express = require('express');
const cors = require('cors');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
require('dotenv').config();
const pool = require('./db');
const { requireAuth, requireRole } = require('./middleware/auth');
const authRoutes = require('./routes/auth');
const cartRoutes = require('./routes/cart');
const orderRoutes = require('./routes/orders');

const app = express();
const uploadsDir = path.join(__dirname, 'uploads');
fs.mkdirSync(uploadsDir, { recursive: true });

app.use(cors());
app.use(express.json());
app.use('/uploads', express.static(uploadsDir));

const TAX_RATE = Number.isFinite(parseFloat(process.env.TAX_RATE))
  ? parseFloat(process.env.TAX_RATE)
  : 0.0;

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp'
]);

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadsDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || '.jpg';
    const uniqueName = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    cb(null, `${uniqueName}${ext}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB max
  fileFilter: (req, file, cb) => {
    if (ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(null, true);
    } else {
      const err = new Error('Only JPEG, PNG, and WebP images are allowed');
      err.status = 400;
      cb(err, false);
    }
  }
});

function removeFileIfExists(imageUrl) {
  if (!imageUrl || !imageUrl.startsWith('/uploads/')) return;
  const filename = path.basename(imageUrl);
  const fullPath = path.join(uploadsDir, filename);
  fs.unlink(fullPath, () => {});
}

function parsePositiveId(raw) {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function parsePrice(raw) {
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? Number(value.toFixed(2)) : null;
}

function parseStock(raw) {
  const value = Number(raw);
  return Number.isInteger(value) && value >= 0 ? value : null;
}

// Health & public config (Android can read tax rate + currency)
app.get('/', (req, res) => {
  res.json({
    status: 'ok',
    message: 'ShopCraft API is running',
    currency: 'INR',
    tax_rate: TAX_RATE
  });
});

// Phase 2 routes
app.use('/api/auth', authRoutes);
app.use('/api/cart', cartRoutes);
app.use('/api/orders', orderRoutes);

// GET all products (optional ?q= search by name or description)
app.get('/api/products', async (req, res) => {
  try {
    const q = (req.query.q || '').trim();
    if (q) {
      const like = `%${q}%`;
      const [rows] = await pool.query(
        'SELECT * FROM shopcraft_products WHERE name LIKE ? OR description LIKE ? ORDER BY id DESC',
        [like, like]
      );
      return res.json(rows);
    }
    const [rows] = await pool.query('SELECT * FROM shopcraft_products ORDER BY id DESC');
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET single product
app.get('/api/products/:id', async (req, res) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid product id' });

    const [rows] = await pool.query('SELECT * FROM shopcraft_products WHERE id = ?', [id]);
    if (rows.length === 0) return res.status(404).json({ error: 'Product not found' });
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST register a new product (seller only)
app.post('/api/products', requireAuth, requireRole('seller'), upload.single('image'), async (req, res) => {
  const uploadedUrl = req.file ? `/uploads/${req.file.filename}` : null;
  try {
    const name = (req.body.name || '').trim();
    const description = (req.body.description || '').trim();
    const price = req.body.price !== undefined ? parsePrice(req.body.price) : null;
    const stock = req.body.stock !== undefined && req.body.stock !== '' ? parseStock(req.body.stock) : 0;
    const sellerId = req.user.id;

    if (!name || price === null) {
      removeFileIfExists(uploadedUrl);
      return res.status(400).json({ error: 'Valid name and non-negative price are required' });
    }
    if (stock === null) {
      removeFileIfExists(uploadedUrl);
      return res.status(400).json({ error: 'Stock must be a non-negative integer' });
    }

    const [result] = await pool.query(
      'INSERT INTO shopcraft_products (seller_id, name, description, price, stock, image_url) VALUES (?, ?, ?, ?, ?, ?)',
      [sellerId, name, description, price, stock, uploadedUrl]
    );

    const [newProduct] = await pool.query('SELECT * FROM shopcraft_products WHERE id = ?', [result.insertId]);
    res.status(201).json(newProduct[0]);
  } catch (err) {
    removeFileIfExists(uploadedUrl);
    res.status(500).json({ error: err.message });
  }
});

// PUT update a product (owning seller only)
app.put('/api/products/:id', requireAuth, requireRole('seller'), upload.single('image'), async (req, res) => {
  const uploadedUrl = req.file ? `/uploads/${req.file.filename}` : null;
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) {
      removeFileIfExists(uploadedUrl);
      return res.status(400).json({ error: 'Invalid product id' });
    }

    const [existingRows] = await pool.query('SELECT * FROM shopcraft_products WHERE id = ?', [id]);
    if (existingRows.length === 0) {
      removeFileIfExists(uploadedUrl);
      return res.status(404).json({ error: 'Product not found' });
    }
    const existing = existingRows[0];

    if (existing.seller_id !== null && existing.seller_id !== req.user.id) {
      removeFileIfExists(uploadedUrl);
      return res.status(403).json({ error: 'You can only edit your own products' });
    }

    const name = req.body.name !== undefined ? req.body.name.trim() : existing.name;
    const description = req.body.description !== undefined ? req.body.description.trim() : existing.description;
    const price = req.body.price !== undefined ? parsePrice(req.body.price) : existing.price;
    const stock = req.body.stock !== undefined ? parseStock(req.body.stock) : existing.stock;

    if (!name || price === null) {
      removeFileIfExists(uploadedUrl);
      return res.status(400).json({ error: 'Valid name and non-negative price are required' });
    }
    if (stock === null) {
      removeFileIfExists(uploadedUrl);
      return res.status(400).json({ error: 'Stock must be a non-negative integer' });
    }

    const nextImageUrl = uploadedUrl ?? existing.image_url;

    await pool.query(
      'UPDATE shopcraft_products SET name = ?, description = ?, price = ?, stock = ?, image_url = ? WHERE id = ?',
      [name, description, price, stock, nextImageUrl, id]
    );

    if (uploadedUrl && existing.image_url) {
      removeFileIfExists(existing.image_url);
    }

    const [updated] = await pool.query('SELECT * FROM shopcraft_products WHERE id = ?', [id]);
    res.json(updated[0]);
  } catch (err) {
    removeFileIfExists(uploadedUrl);
    res.status(500).json({ error: err.message });
  }
});

// DELETE a product (owning seller only)
app.delete('/api/products/:id', requireAuth, requireRole('seller'), async (req, res) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid product id' });

    const [existingRows] = await pool.query(
      'SELECT seller_id, image_url FROM shopcraft_products WHERE id = ?',
      [id]
    );
    if (existingRows.length === 0) return res.status(404).json({ error: 'Product not found' });
    if (existingRows[0].seller_id !== null && existingRows[0].seller_id !== req.user.id) {
      return res.status(403).json({ error: 'You can only delete your own products' });
    }

    await pool.query('DELETE FROM shopcraft_products WHERE id = ?', [id]);
    removeFileIfExists(existingRows[0].image_url);

    res.json({ message: 'Product deleted' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Centralized error handler (e.g. multer file size/type errors)
app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    return res.status(400).json({ error: err.message });
  }
  if (err) {
    return res.status(err.status || 500).json({ error: err.message || 'Internal server error' });
  }
  next();
});

const PORT = Number(process.env.PORT || 5000);
app.listen(PORT, '0.0.0.0', () => {
  console.log(`ShopCraft API running at http://localhost:${PORT} (DB: ${process.env.DB_NAME}, TAX_RATE: ${TAX_RATE})`);
});
