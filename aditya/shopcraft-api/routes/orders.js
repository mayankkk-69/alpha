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

// POST /api/orders (transactional checkout from current user's cart)
router.post('/', async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // Lock cart rows & referenced product rows to prevent concurrent overselling
    const [cartItems] = await conn.query(
      `SELECT
         c.product_id,
         c.quantity,
         p.name,
         p.price,
         p.stock
       FROM shopcraft_cart_items c
       INNER JOIN shopcraft_products p ON p.id = c.product_id
       WHERE c.user_id = ?
       FOR UPDATE`,
      [req.user.id]
    );

    if (cartItems.length === 0) {
      await conn.rollback();
      return res.status(400).json({ error: 'Cart is empty' });
    }

    for (const item of cartItems) {
      if (item.quantity > item.stock) {
        await conn.rollback();
        return res.status(400).json({
          error: `Insufficient stock for "${item.name}". Requested ${item.quantity}, available ${item.stock}.`
        });
      }
    }

    const taxRate = getTaxRate();
    const subtotal = roundMoney(cartItems.reduce((sum, item) => sum + Number(item.price) * item.quantity, 0));
    const taxAmount = roundMoney(subtotal * taxRate);
    const totalAmount = roundMoney(subtotal + taxAmount);

    const [orderResult] = await conn.query(
      `INSERT INTO shopcraft_orders (user_id, subtotal, tax_amount, total_amount, status)
       VALUES (?, ?, ?, ?, 'confirmed')`,
      [req.user.id, subtotal, taxAmount, totalAmount]
    );
    const orderId = orderResult.insertId;

    for (const item of cartItems) {
      await conn.query(
        `INSERT INTO shopcraft_order_items (order_id, product_id, quantity, unit_price)
         VALUES (?, ?, ?, ?)`,
        [orderId, item.product_id, item.quantity, item.price]
      );

      await conn.query(
        'UPDATE shopcraft_products SET stock = stock - ? WHERE id = ?',
        [item.quantity, item.product_id]
      );
    }

    await conn.query('DELETE FROM shopcraft_cart_items WHERE user_id = ?', [req.user.id]);
    await conn.commit();

    res.status(201).json({
      id: orderId,
      user_id: req.user.id,
      currency: 'INR',
      subtotal,
      tax_rate: taxRate,
      tax_amount: taxAmount,
      total_amount: totalAmount,
      status: 'confirmed',
      items: cartItems.map((item) => ({
        product_id: item.product_id,
        name: item.name,
        quantity: item.quantity,
        unit_price: Number(item.price),
        line_total: roundMoney(Number(item.price) * item.quantity)
      }))
    });
  } catch (err) {
    await conn.rollback();
    res.status(500).json({ error: err.message });
  } finally {
    conn.release();
  }
});

// GET /api/orders (current user's order history)
router.get('/', async (req, res) => {
  try {
    const [orders] = await pool.query(
      'SELECT * FROM shopcraft_orders WHERE user_id = ? ORDER BY id DESC',
      [req.user.id]
    );
    if (orders.length === 0) return res.json([]);

    const orderIds = orders.map((o) => o.id);
    const [items] = await pool.query(
      `SELECT
         oi.order_id,
         oi.product_id,
         p.name,
         p.image_url,
         oi.quantity,
         oi.unit_price
       FROM shopcraft_order_items oi
       INNER JOIN shopcraft_products p ON p.id = oi.product_id
       WHERE oi.order_id IN (?)`,
      [orderIds]
    );

    const itemsByOrder = new Map();
    for (const item of items) {
      if (!itemsByOrder.has(item.order_id)) itemsByOrder.set(item.order_id, []);
      itemsByOrder.get(item.order_id).push(item);
    }

    res.json(
      orders.map((order) => ({
        ...order,
        currency: 'INR',
        items: itemsByOrder.get(order.id) || []
      }))
    );
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/orders/:id
router.get('/:id', async (req, res) => {
  try {
    const orderId = parsePositiveInt(req.params.id);
    if (!orderId) return res.status(400).json({ error: 'Invalid order id' });

    const [orders] = await pool.query(
      'SELECT * FROM shopcraft_orders WHERE id = ? AND user_id = ?',
      [orderId, req.user.id]
    );
    if (orders.length === 0) return res.status(404).json({ error: 'Order not found' });

    const [items] = await pool.query(
      `SELECT
         oi.product_id,
         p.name,
         p.image_url,
         oi.quantity,
         oi.unit_price
       FROM shopcraft_order_items oi
       INNER JOIN shopcraft_products p ON p.id = oi.product_id
       WHERE oi.order_id = ?`,
      [orderId]
    );

    res.json({
      ...orders[0],
      currency: 'INR',
      items
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
