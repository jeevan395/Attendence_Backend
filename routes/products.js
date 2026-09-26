const express = require('express');
const router = express.Router();
const pool = require('../db/pool');
const multer = require('multer');
const cloudinary = require('cloudinary').v2;

const upload = multer({ storage: multer.memoryStorage() });

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET
});

// GET /api/products?shop_id=BSS001   -> list all products for this shop
router.get('/', async (req, res) => {
  try {
    if (!req.query.shop_id) return res.status(400).json({ error: 'shop_id is required' });
    const shopId = req.query.shop_id.trim().toUpperCase();
    const [rows] = await pool.query(
      `SELECT discount_percent, barcode, product_name, units, full_name, purchasing_price, selling_price, product_image, extra_images, category, stage, pot_size, indoor_outdoor, care_notes
       FROM product_info
       WHERE shop_id = ?
       ORDER BY product_name ASC`,
      [shopId]
    );
    rows.forEach(r => {
      r.extra_images = r.extra_images ? JSON.parse(r.extra_images) : [];
    });
    res.json(rows);
  } catch (err) {
    console.error('Error fetching products:', err);
    res.status(500).json({ error: 'Failed to fetch products' });
  }
});
// GET /api/products/search?shop_id=BSS001&q=sahoo  -> search by name OR barcode, case-insensitive
router.get('/search', async (req, res) => {
  try {
    if (!req.query.shop_id) return res.status(400).json({ error: 'shop_id is required' });
    const shopId = req.query.shop_id.trim().toUpperCase();
    const q = (req.query.q || '').trim();
    if (!q) return res.json([]);
    const like = `%${q}%`;
    const [rows] = await pool.query(
      `SELECT discount_percent, barcode, product_name, units, full_name, purchasing_price, selling_price, product_image, extra_images, category
       FROM product_info
       WHERE shop_id = ? AND (LOWER(product_name) LIKE LOWER(?) OR LOWER(full_name) LIKE LOWER(?) OR LOWER(barcode) LIKE LOWER(?))
       ORDER BY product_name ASC
       LIMIT 20`,
      [shopId, like, like, like]
    );
    rows.forEach(r => { r.extra_images = r.extra_images ? JSON.parse(r.extra_images) : []; });
    res.json(rows);
  } catch (err) {
    console.error('Error searching products:', err);
    res.status(500).json({ error: 'Failed to search products' });
  }
});

// POST /api/products/upload-image   -> uploads an image file to Cloudinary, returns URL
router.post('/upload-images', upload.array('images', 5), async (req, res) => {
  try {
    if (!req.files || req.files.length === 0) {
      return res.status(400).json({ error: 'No images provided' });
    }
    if (!req.body.shop_id) return res.status(400).json({ error: 'shop_id is required' });
    const shopId = req.body.shop_id.trim().toUpperCase();
    const barcode = (req.body.barcode || 'product_' + Date.now()).trim();

    const uploads = await Promise.all(req.files.map(file =>
      new Promise((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream(
          { folder: `${shopId}/${barcode}`, invalidate: true },
          (error, result) => error ? reject(error) : resolve(result.secure_url)
        );
        stream.end(file.buffer);
      })
    ));

    res.json({ urls: uploads });
  } catch (err) {
    console.error('Error uploading images:', err);
    res.status(500).json({ error: 'Image upload failed' });
  }
});

router.post('/upload-image', upload.single('image'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No image file provided' });
    }
    const shopId = (req.body.shop_id || '').trim().toUpperCase();
    const barcode = (req.body.barcode || 'product_' + Date.now()).trim();

    const uploadResult = await new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        { folder: shopId, public_id: barcode, overwrite: true, invalidate: true },
        (error, result) => {
          if (error) reject(error);
          else resolve(result);
        }
      );
      stream.end(req.file.buffer);
    });

    res.json({ url: uploadResult.secure_url });
  } catch (err) {
    console.error('Error uploading image:', err);
    res.status(500).json({ error: 'Image upload failed' });
  }
});

// POST /api/products/upload-video -> uploads a video file to Cloudinary, returns URL
router.post('/upload-video', upload.single('video'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No video file provided' });
    }
    const shopId = (req.body.shop_id || '').trim().toUpperCase();
    const barcode = (req.body.barcode || 'product_' + Date.now()).trim();

    const uploadResult = await new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        { folder: shopId, public_id: barcode + '_video', resource_type: 'video', overwrite: true, invalidate: true },
        (error, result) => {
          if (error) reject(error);
          else resolve(result);
        }
      );
      stream.end(req.file.buffer);
    });

    res.json({ url: uploadResult.secure_url });
  } catch (err) {
    console.error('Error uploading video:', err);
    res.status(500).json({ error: 'Video upload failed' });
  }
});

// POST /api/products   -> add or update a product (same logic as VBA PushProductToTiDB)
router.post('/', async (req, res) => {
  const conn = await pool.getConnection();
  try {
    if (!req.body.shop_id) return res.status(400).json({ error: 'shop_id is required' });
    const shopId = req.body.shop_id.trim().toUpperCase();
        const {
      barcode, product_name, units, full_name,
      purchasing_price, selling_price, product_image, extra_images, product_video,
      stage, pot_size, indoor_outdoor, care_notes
    } = req.body;
    const category = (req.body.category || '').trim() || null;
    const discountPercent = Math.min(100, Math.max(0, parseFloat(req.body.discount_percent) || 0));

    if (!barcode || !product_name) {
      conn.release();
      return res.status(400).json({ error: 'Barcode and product name are required' });
    }

    const [existingRows] = await conn.query(
      `SELECT product_name, units, full_name, purchasing_price, selling_price, product_image
       FROM product_info WHERE barcode = ? AND shop_id = ?`,
      [barcode, shopId]
    );

    const recordExists = existingRows.length > 0;
    const old = recordExists ? existingRows[0] : null;

        await conn.query(
      `INSERT INTO product_info
        (barcode, product_name, units, full_name, purchasing_price, selling_price, product_image, extra_images, category, discount_percent, shop_id, product_video, stage, pot_size, indoor_outdoor, care_notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
        product_name=VALUES(product_name),
        units=VALUES(units),
        full_name=VALUES(full_name),
        purchasing_price=VALUES(purchasing_price),
        selling_price=VALUES(selling_price),
        product_image=VALUES(product_image),
        extra_images=VALUES(extra_images),
        category=VALUES(category),
        discount_percent=VALUES(discount_percent),
        shop_id=VALUES(shop_id),
        product_video=VALUES(product_video),
        stage=VALUES(stage),
        pot_size=VALUES(pot_size),
        indoor_outdoor=VALUES(indoor_outdoor),
        care_notes=VALUES(care_notes)`,
      [barcode, product_name, units || '', full_name || '', purchasing_price || 0, selling_price || 0, product_image || '', JSON.stringify(extra_images || []), category, discountPercent, shopId, product_video || '', stage || null, pot_size || null, indoor_outdoor || null, care_notes || '']
    );
    await conn.query(
      `UPDATE stock_live_status SET category = ?, discount_percent = ? WHERE barcode = ? AND shop_id = ?`,
      [category, discountPercent, barcode, shopId]
    );
    await conn.query(
      `UPDATE stock_live_status SET product_name = ?, Product_Image = ? WHERE barcode = ? AND shop_id = ?`,
      [product_name, product_image ? JSON.stringify(product_image) : null, barcode, shopId]
    );
    if (Number(selling_price) > 0) {
      await conn.query(
        `UPDATE stock_entries se
         JOIN stock_live_status sls
           ON sls.barcode = se.barcode AND sls.batch_info = se.batch_no AND sls.shop_id = se.shop_id
         SET se.selling_price = ?, sls.selling_price = ?
         WHERE se.barcode = ? AND se.shop_id = ? AND sls.batch_status = 'ACTIVE'`,
        [selling_price, selling_price, barcode, shopId]
      );
    }
    await conn.query(
      `INSERT INTO product_info_audit
        (action_type, old_barcode, new_barcode, old_product_name, new_product_name,
         old_units, new_units, old_full_name, new_full_name,
         old_purchasing_price, new_purchasing_price, old_selling_price, new_selling_price, shop_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        recordExists ? 'UPDATE' : 'INSERT',
        recordExists ? barcode : null,
        barcode,
        recordExists ? old.product_name : null,
        product_name,
        recordExists ? old.units : null,
        units || '',
        recordExists ? old.full_name : null,
        full_name || '',
        recordExists ? old.purchasing_price : null,
        purchasing_price || 0,
        recordExists ? old.selling_price : null,
        selling_price || 0,
        shopId
      ]
    );

    conn.release();
    res.json({ success: true, action: recordExists ? 'updated' : 'added' });
  } catch (err) {
    conn.release();
    console.error('Error saving product:', err);
    res.status(500).json({ error: 'Failed to save product' });
  }
});

// DELETE /api/products/:barcode?shop_id=BSS001
router.delete('/:barcode', async (req, res) => {
  const conn = await pool.getConnection();
  try {
    if (!req.query.shop_id) return res.status(400).json({ error: 'shop_id is required' });
    const shopId = req.query.shop_id.trim().toUpperCase();
    const barcode = req.params.barcode;

    const [existingRows] = await conn.query(
      `SELECT product_name, units, full_name, purchasing_price, selling_price
       FROM product_info WHERE barcode = ? AND shop_id = ?`,
      [barcode, shopId]
    );

    if (existingRows.length === 0) {
      conn.release();
      return res.status(404).json({ error: 'Product not found' });
    }
    const old = existingRows[0];

    await conn.query(
      `DELETE FROM product_info WHERE barcode = ? AND shop_id = ?`,
      [barcode, shopId]
    );

    await conn.query(
      `INSERT INTO product_info_audit
        (action_type, old_barcode, new_barcode, old_product_name, new_product_name,
         old_units, new_units, old_full_name, new_full_name,
         old_purchasing_price, new_purchasing_price, old_selling_price, new_selling_price, shop_id)
       VALUES ('DELETE', ?, NULL, ?, NULL, ?, NULL, ?, NULL, ?, NULL, ?, NULL, ?)`,
      [barcode, old.product_name, old.units, old.full_name, old.purchasing_price, old.selling_price, shopId]
    );

    conn.release();
    res.json({ success: true });
  } catch (err) {
    conn.release();
    console.error('Error deleting product:', err);
    res.status(500).json({ error: 'Failed to delete product' });
  }
});

// GET /api/products/:barcode?shop_id=BSS001  -> look up ONE product by barcode (case-insensitive)
// Used by the Stock Entries page to auto-fill product details when a barcode is typed
router.get('/:barcode', async (req, res) => {
  try {
    if (!req.query.shop_id) return res.status(400).json({ error: 'shop_id is required' });
    const shopId = req.query.shop_id.trim().toUpperCase();
    const barcode = req.params.barcode.trim();

    const [rows] = await pool.query(
      `SELECT discount_percent, barcode, product_name, units, full_name, purchasing_price, selling_price, product_image, extra_images, category, stage, pot_size, indoor_outdoor, care_notes
       FROM product_info
       WHERE LOWER(barcode) = LOWER(?) AND shop_id = ?`,
      [barcode, shopId]
    );

    if (rows.length === 0) {
      return res.status(404).json({ found: false, error: 'Product not found in Product Info' });
    }
    const product = rows[0];
    product.extra_images = product.extra_images ? JSON.parse(product.extra_images) : [];
    res.json({ found: true, product });
  } catch (err) {
    console.error('Error looking up product:', err);
    res.status(500).json({ error: 'Failed to look up product' });
  }
});

// POST /api/products/clothing-batch -> creates one product_info row per size+color variant
router.post('/clothing-batch', async (req, res) => {
  const conn = await pool.getConnection();
  try {
    if (!req.body.shop_id) { conn.release(); return res.status(400).json({ error: 'shop_id is required' }); }
    const shopId = req.body.shop_id.trim().toUpperCase();
    const { product_name, full_name, category, gender, clothing_type, fit, fabric,
            purchasing_price, selling_price, discount_percent, sizes, colors } = req.body;

    if (!product_name || !category || !gender || !clothing_type || !Array.isArray(sizes) || sizes.length === 0 || !Array.isArray(colors) || colors.length === 0) {
      conn.release();
      return res.status(400).json({ error: 'Missing required clothing fields' });
    }

    const groupName = `${product_name}__${Date.now()}`;
    const discountPercent = Math.min(100, Math.max(0, parseFloat(discount_percent) || 0));

    async function generateUniqueBarcode() {
      for (let i = 0; i < 20; i++) {
        const digits = Math.floor(1000 + Math.random() * 9000).toString();
        const [rows] = await conn.query(
          'SELECT 1 FROM product_info WHERE barcode = ? AND shop_id = ?', [digits, shopId]
        );
        if (rows.length === 0) return digits;
      }
      throw new Error('Could not generate a unique barcode, try again');
    }

    const createdVariants = [];

    for (const size of sizes) {
      for (const color of colors) {
        const barcode = await generateUniqueBarcode();
        const variantFullName = `${full_name || product_name} - ${color.name} - ${size}`;
        const image = color.image || '';

        await conn.query(
          `INSERT INTO product_info
            (barcode, product_name, units, full_name, purchasing_price, selling_price, product_image, extra_images, category, discount_percent, shop_id,
             group_name, gender, clothing_type, size, color, fit, fabric)
           VALUES (?, ?, '', ?, ?, ?, ?, '[]', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [barcode, product_name, variantFullName, purchasing_price || 0, selling_price || 0, image, category, discountPercent, shopId,
           groupName, gender, clothing_type, size, color.name, fit || null, fabric || null]
        );

        createdVariants.push({ barcode, size, color: color.name });
      }
    }

    conn.release();
    res.json({ success: true, count: createdVariants.length, group_name: groupName, variants: createdVariants });
  } catch (err) {
    conn.release();
    console.error('Error saving clothing batch:', err);
    res.status(500).json({ error: err.message || 'Failed to save clothing product' });
  }
});

module.exports = router;
