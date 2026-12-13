// server/routes/experience.js
import express from 'express';
import { db, logActivity } from '../db.js';
import { authenticateToken } from '../middleware/auth.js';
import jwt from 'jsonwebtoken';

const router = express.Router();
const JWT_SECRET = process.env.JWT_SECRET;

function formatMonth(value) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(value || '')) return '';
  const [year, month] = value.split('-').map(Number);
  return new Intl.DateTimeFormat('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC'
  }).format(new Date(Date.UTC(year, month - 1, 1)));
}

function buildPeriod(startDate, endDate, isCurrent) {
  const start = formatMonth(startDate);
  if (!start) return '';
  const end = isCurrent ? 'Present' : formatMonth(endDate);
  return end ? `${start} — ${end}` : start;
}

function validateDates(startDate, endDate, isCurrent) {
  if ((startDate && !formatMonth(startDate)) || (endDate && !formatMonth(endDate))) {
    return 'Start and end dates must be valid calendar months.';
  }
  if (isCurrent && !startDate) return 'A start date is required when this experience is marked as current.';
  if (endDate && !startDate) return 'A start date is required when an end date is provided.';
  if (startDate && !endDate && !isCurrent) return 'Provide an end date or mark this experience as current.';
  if (startDate && endDate && endDate < startDate) return 'The end date cannot be before the start date.';
  return '';
}

// Helper to format experience row
function formatExperience(row) {
  if (!row) return null;
  let parsedHighlights = [];
  try {
    parsedHighlights = row.highlights ? JSON.parse(row.highlights) : [];
  } catch (e) {
    parsedHighlights = [];
  }

  const isCurrent = Boolean(row.is_current);
  const startDate = row.start_date || '';
  const endDate = row.end_date || '';

  return {
    id: row.id,
    period: buildPeriod(startDate, endDate, isCurrent) || row.period || '',
    startDate,
    endDate,
    isCurrent,
    role: row.role || '',
    company: row.company || '',
    location: row.location || '',
    employmentType: row.employment_type || '',
    description: row.description || '',
    highlights: parsedHighlights,
    logoUrl: row.logo_url || '',
    displayOrder: row.display_order ?? 0,
    isVisible: Boolean(row.is_visible),
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

// GET /api/experience
router.get('/', async (req, res) => {
  try {
    const showAll = req.query.all === 'true';
    let isAdmin = false;

    if (showAll) {
      const authHeader = req.headers['authorization'];
      const token = authHeader && authHeader.split(' ')[1];
      if (token) {
        try {
          jwt.verify(token, JWT_SECRET);
          isAdmin = true;
        } catch (e) {
          isAdmin = false;
        }
      }
    }

    let rows;
    if (showAll && isAdmin) {
      rows = await db.prepare('SELECT * FROM experiences ORDER BY display_order ASC, id ASC').all();
    } else {
      rows = await db.prepare('SELECT * FROM experiences WHERE is_visible = 1 ORDER BY display_order ASC, id ASC').all();
    }

    return res.json({ success: true, data: rows.map(formatExperience) });
  } catch (err) {
    console.error('Fetch experience error:', err);
    return res.status(500).json({ success: false, message: 'Failed to fetch experience' });
  }
});

// POST /api/experience (Protected)
router.post('/', authenticateToken, async (req, res) => {
  try {
    const {
      period,
      startDate = '',
      endDate = '',
      isCurrent = false,
      role,
      company,
      location,
      employmentType = '',
      description,
      highlights,
      logoUrl,
      displayOrder,
      isVisible
    } = req.body;

    if (!role || !company) {
      return res.status(400).json({ success: false, message: 'Role and Company name are required.' });
    }
    const dateError = validateDates(startDate, isCurrent ? '' : endDate, isCurrent === true);
    if (dateError) return res.status(400).json({ success: false, message: dateError });

    let order = displayOrder;
    if (order === undefined || order === null) {
      const maxOrder = (await db.prepare('SELECT MAX(display_order) as "maxOrder" FROM experiences').get())?.maxOrder || 0;
      order = maxOrder + 1;
    }

    const highlightsList = Array.isArray(highlights)
      ? highlights
      : (typeof highlights === 'string' ? highlights.split('\n').map(h => h.trim()).filter(Boolean) : []);

    const stmt = db.prepare(`
      INSERT INTO experiences (
        period, start_date, end_date, is_current, employment_type,
        role, company, location, description, highlights, logo_url, display_order, is_visible
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const result = await stmt.run(
      startDate ? buildPeriod(startDate, isCurrent ? '' : endDate, isCurrent === true) : period || '',
      startDate || '',
      isCurrent ? '' : endDate || '',
      isCurrent === true ? 1 : 0,
      employmentType || '',
      role,
      company,
      location || '',
      description || '',
      JSON.stringify(highlightsList),
      logoUrl || '',
      Number(order),
      isVisible === false ? 0 : 1
    );

    await logActivity('Experience Added', `Added experience "${role} at ${company}"`);

    const created = await db.prepare('SELECT * FROM experiences WHERE id = ?').get(result.lastInsertRowid);
    return res.status(201).json({ success: true, message: 'Experience added successfully', data: formatExperience(created) });
  } catch (err) {
    console.error('Create experience error:', err);
    return res.status(500).json({ success: false, message: 'Failed to add experience' });
  }
});

// PUT /api/experience/:id (Protected)
router.put('/:id', authenticateToken, async (req, res) => {
  try {
    const id = req.params.id;
    const existing = await db.prepare('SELECT * FROM experiences WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Experience not found' });
    }

    const {
      period,
      startDate,
      endDate,
      isCurrent,
      role,
      company,
      location,
      employmentType,
      description,
      highlights,
      logoUrl,
      displayOrder,
      isVisible
    } = req.body;

    if (!role || !company) {
      return res.status(400).json({ success: false, message: 'Role and Company name are required.' });
    }

    const nextStartDate = startDate !== undefined ? startDate : existing.start_date || '';
    const nextIsCurrent = isCurrent !== undefined ? isCurrent === true : Boolean(existing.is_current);
    const nextEndDate = nextIsCurrent ? '' : endDate !== undefined ? endDate : existing.end_date || '';
    const dateError = validateDates(nextStartDate, nextEndDate, nextIsCurrent);
    if (dateError) return res.status(400).json({ success: false, message: dateError });

    const highlightsList = Array.isArray(highlights)
      ? highlights
      : (typeof highlights === 'string' ? highlights.split('\n').map(h => h.trim()).filter(Boolean) : []);

    const stmt = db.prepare(`
      UPDATE experiences SET
        period = ?,
        start_date = ?,
        end_date = ?,
        is_current = ?,
        employment_type = ?,
        role = ?,
        company = ?,
        location = ?,
        description = ?,
        highlights = ?,
        logo_url = ?,
        display_order = ?,
        is_visible = ?,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `);

    await stmt.run(
      nextStartDate ? buildPeriod(nextStartDate, nextEndDate, nextIsCurrent) : period ?? existing.period,
      nextStartDate,
      nextEndDate,
      nextIsCurrent ? 1 : 0,
      employmentType ?? existing.employment_type ?? '',
      role,
      company,
      location ?? existing.location,
      description ?? existing.description,
      JSON.stringify(highlightsList),
      logoUrl ?? existing.logo_url,
      displayOrder !== undefined ? Number(displayOrder) : existing.display_order,
      isVisible !== undefined ? (isVisible ? 1 : 0) : existing.is_visible,
      id
    );

    await logActivity('Experience Updated', `Updated "${role} at ${company}"`);

    const updated = await db.prepare('SELECT * FROM experiences WHERE id = ?').get(id);
    return res.json({ success: true, message: 'Experience updated successfully', data: formatExperience(updated) });
  } catch (err) {
    console.error('Update experience error:', err);
    return res.status(500).json({ success: false, message: 'Failed to update experience' });
  }
});

// PATCH /api/experience/:id/visibility (Protected)
router.patch('/:id/visibility', authenticateToken, async (req, res) => {
  try {
    const id = req.params.id;
    const exp = await db.prepare('SELECT id, company, role, is_visible FROM experiences WHERE id = ?').get(id);
    if (!exp) {
      return res.status(404).json({ success: false, message: 'Experience not found' });
    }

    const newVisibility = req.body.isVisible !== undefined ? (req.body.isVisible ? 1 : 0) : (exp.is_visible ? 0 : 1);
    await db.prepare('UPDATE experiences SET is_visible = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(newVisibility, id);

    const statusText = newVisibility ? 'Visible' : 'Hidden';
    await logActivity('Experience Visibility Changed', `Experience at "${exp.company}" set to ${statusText}`);

    return res.json({
      success: true,
      message: `Experience at "${exp.company}" is now ${statusText.toLowerCase()}.`,
      isVisible: Boolean(newVisibility)
    });
  } catch (err) {
    console.error('Visibility error:', err);
    return res.status(500).json({ success: false, message: 'Failed to update visibility' });
  }
});

// PATCH /api/experience/reorder/batch (Protected)
router.patch('/reorder/batch', authenticateToken, async (req, res) => {
  try {
    const { items } = req.body;
    if (!Array.isArray(items)) {
      return res.status(400).json({ success: false, message: 'Items array is required' });
    }

    const stmt = db.prepare('UPDATE experiences SET display_order = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?');
    for (const item of items) {
      if (item.id && item.displayOrder !== undefined) {
        await stmt.run(Number(item.displayOrder), item.id);
      }
    }

    await logActivity('Experience Reordered', `Updated display order for ${items.length} items`);
    return res.json({ success: true, message: 'Experience order updated successfully.' });
  } catch (err) {
    console.error('Reorder error:', err);
    return res.status(500).json({ success: false, message: 'Failed to reorder experience' });
  }
});

// DELETE /api/experience/:id (Protected)
router.delete('/:id', authenticateToken, async (req, res) => {
  try {
    const id = req.params.id;
    const exp = await db.prepare('SELECT id, company, role FROM experiences WHERE id = ?').get(id);
    if (!exp) {
      return res.status(404).json({ success: false, message: 'Experience not found' });
    }

    await db.prepare('DELETE FROM experiences WHERE id = ?').run(id);
    await logActivity('Experience Deleted', `Deleted "${exp.role} at ${exp.company}"`);

    return res.json({ success: true, message: `Experience at "${exp.company}" deleted successfully.` });
  } catch (err) {
    console.error('Delete experience error:', err);
    return res.status(500).json({ success: false, message: 'Failed to delete experience' });
  }
});

export default router;
