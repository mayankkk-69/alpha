const express = require('express');
const pool = require('../db');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();
router.use(requireAuth);

function getTaxRate() {
  const rate = parseFloat(process.env.TAX_RATE);
  return Number.isFinite(rate) && rate >= 0 ? rate : 0.0;
}

function roundMoney(value) {
  return Number(value.toFixed(2));
}

function parsePositiveInt(raw) {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

async function fetchCartSummary(userId) {
  const [items] = await pool.query(
    `SELECT
       c.id,
       c.product_id,
       c.quantity,
       p.name,
       p.price,
       p.stock,
       p.image_url,
       ROUND(c.quantity * p.price, 2) AS line_total
     FROM shopcraft_cart_items c
     INNER JOIN shopcraft_products p ON p.id = c.product_id
     WHERE c.user_id = ?
     ORDER BY c.id DESC`,
    [userId]
  );

  const taxRate = getTaxRate();
  const subtotal = roundMoney(items.reduce((sum, item) => sum + Number(item.price) * item.quantity, 0));
  const taxAmount = roundMoney(subtotal * taxRate);
  const totalAmount = roundMoney(subtotal + taxAmount);

  return {
    items,
    currency: 'INR',
    subtotal,
    tax_rate: taxRate,
    tax_amount: taxAmount,
    total_amount: totalAmount
  };
}

// GET /api/cart
router.get('/', async (req, res) => {
  try {
    const summary = await fetchCartSummary(req.user.id);
    res.json(summary);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/cart { product_id, quantity }
router.post('/', async (req, res) => {
  try {
    const productId = parsePositiveInt(req.body.product_id);
    const quantity = req.body.quantity !== undefined ? parsePositiveInt(req.body.quantity) : 1;

    if (!productId || !quantity) {
      return res.status(400).json({ error: 'Valid product_id and positive integer quantity are required' });
    }

    const [products] = await pool.query('SELECT id, stock FROM shopcraft_products WHERE id = ?', [productId]);
    if (products.length === 0) {
      return res.status(404).json({ error: 'Product not found' });
    }

    const [existing] = await pool.query(
      'SELECT quantity FROM shopcraft_cart_items WHERE user_id = ? AND product_id = ?',
      [req.user.id, productId]
    );
    const newQty = (existing.length > 0 ? existing[0].quantity : 0) + quantity;

    if (newQty > products[0].stock) {
      return res.status(400).json({
        error: `Requested quantity (${newQty}) exceeds available stock (${products[0].stock})`
      });
    }

    await pool.query(
      `INSERT INTO shopcraft_cart_items (user_id, product_id, quantity)
       VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE quantity = ?`,
      [req.user.id, productId, newQty, newQty]
    );

    const summary = await fetchCartSummary(req.user.id);
    res.status(201).json(summary);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/cart/:productId { quantity }
router.put('/:productId', async (req, res) => {
  try {
    const productId = parsePositiveInt(req.params.productId);
    const quantity = parsePositiveInt(req.body.quantity);

    if (!productId || !quantity) {
      return res.status(400).json({ error: 'Valid productId and positive integer quantity are required' });
    }

    const [products] = await pool.query('SELECT stock FROM shopcraft_products WHERE id = ?', [productId]);
    if (products.length === 0) {
      return res.status(404).json({ error: 'Product not found' });
    }
    if (quantity > products[0].stock) {
      return res.status(400).json({
        error: `Requested quantity (${quantity}) exceeds available stock (${products[0].stock})`
      });
    }

    const [result] = await pool.query(
      'UPDATE shopcraft_cart_items SET quantity = ? WHERE user_id = ? AND product_id = ?',
      [quantity, req.user.id, productId]
    );
    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Item not found in cart' });
    }

    const summary = await fetchCartSummary(req.user.id);
    res.json(summary);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/cart/:productId
router.delete('/:productId', async (req, res) => {
  try {
    const productId = parsePositiveInt(req.params.productId);
    if (!productId) return res.status(400).json({ error: 'Invalid productId' });

    const [result] = await pool.query(
      'DELETE FROM shopcraft_cart_items WHERE user_id = ? AND product_id = ?',
      [req.user.id, productId]
    );
    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Item not found in cart' });
    }

    const summary = await fetchCartSummary(req.user.id);
    res.json(summary);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/cart (clear entire cart)
router.delete('/', async (req, res) => {
  try {
    await pool.query('DELETE FROM shopcraft_cart_items WHERE user_id = ?', [req.user.id]);
    const summary = await fetchCartSummary(req.user.id);
    res.json(summary);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
