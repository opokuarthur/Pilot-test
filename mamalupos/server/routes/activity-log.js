const express = require('express');
const { db } = require('../db');

const router = express.Router();

router.get('/', (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 200, 500);
  const rows = db
    .prepare('SELECT * FROM activity_log ORDER BY created_at DESC, id DESC LIMIT ?')
    .all(limit);

  res.json(
    rows.map((r) => ({
      id: r.id,
      userName: r.user_name,
      action: r.action,
      details: r.details ? JSON.parse(r.details) : null,
      createdAt: r.created_at,
    }))
  );
});

module.exports = router;
