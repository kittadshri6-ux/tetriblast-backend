/**
 * ============================================================================
 * TETRIBLAST // Telegram Mini App Backend (server.js)
 * ============================================================================
 */

require('dotenv').config();
const express = require('express');
const cors = require('cors');
const crypto = require('crypto');
const path = require('path');

const app = express();
app.use(cors());
app.use(express.json());

// Serve static files from the project root
app.use(express.static(path.join(__dirname)));

const BOT_TOKEN = process.env.BOT_TOKEN || '';
const PORT = process.env.PORT || 3000;

// In-memory store for quick testing
const users = new Map();

function verifyTelegramInitData(initData) {
    if (!BOT_TOKEN || !initData) return null;
    try {
        const params = new URLSearchParams(initData);
        const hash = params.get('hash');
        params.delete('hash');

        const dataCheckString = Array.from(params.entries())
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([k, v]) => `${k}=${v}`)
            .join('\n');

        const secretKey = crypto
            .createHmac('sha256', 'WebAppData')
            .update(BOT_TOKEN)
            .digest();

        const computedHash = crypto
            .createHmac('sha256', secretKey)
            .update(dataCheckString)
            .digest('hex');

        if (computedHash !== hash) return null;
        const userRaw = params.get('user');
        return userRaw ? JSON.parse(userRaw) : null;
    } catch (err) {
        console.error('initData verification failed:', err);
        return null;
    }
}

// Explicitly serve index.html on root "/" so Vercel never returns 404
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

// Health check
app.get('/api/health', (req, res) => {
    res.json({ ok: true, botConfigured: Boolean(BOT_TOKEN) });
});

// POST /api/create-stars-invoice
app.post('/api/create-stars-invoice', async (req, res) => {
    try {
        if (!BOT_TOKEN) {
            return res.status(500).json({
                error: 'BOT_TOKEN is not set in environment variables.'
            });
        }

        const apiUrl = `https://api.telegram.org/bot${BOT_TOKEN}/createInvoiceLink`;
        const response = await fetch(apiUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                title: 'TETRIBLAST +5 Rerolls',
                description: 'Instant boost: +5 Free Rerolls for your active game.',
                payload: `rerolls_5_${Date.now()}`,
                currency: 'XTR',
                prices: [{ label: '+5 Rerolls', amount: 10 }]
            })
        });

        const data = await response.json();
        if (!data.ok) {
            return res.status(400).json({ error: data.description || 'Failed to create invoice' });
        }

        return res.json({ invoiceLink: data.result });
    } catch (err) {
        console.error('Stars invoice error:', err);
        return res.status(500).json({ error: 'Server error creating Stars invoice' });
    }
});

// POST /api/create-coffee-invoice (Buy Me a Coffee via Telegram Stars)
app.post('/api/create-coffee-invoice', async (req, res) => {
    try {
        if (!BOT_TOKEN) {
            return res.status(500).json({
                error: 'BOT_TOKEN is not set in environment variables.'
            });
        }

        const apiUrl = `https://api.telegram.org/bot${BOT_TOKEN}/createInvoiceLink`;
        const response = await fetch(apiUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                title: 'Buy Me a Coffee ☕',
                description: 'Support TETRIBLAST development with 25 Telegram Stars!',
                payload: `coffee_25_${Date.now()}`,
                currency: 'XTR',
                prices: [{ label: '1 Coffee', amount: 25 }]
            })
        });

        const data = await response.json();
        if (!data.ok) {
            return res.status(400).json({ error: data.description || 'Failed to create coffee invoice' });
        }

        return res.json({ invoiceLink: data.result });
    } catch (err) {
        console.error('Coffee invoice error:', err);
        return res.status(500).json({ error: 'Server error creating coffee invoice' });
    }
});

// POST /api/deposit
app.post('/api/deposit', (req, res) => {
    const { initData, walletAddress, amountUsd } = req.body || {};
    const verifiedUser = verifyTelegramInitData(initData);
    const amount = Number(amountUsd);

    if (!amount || amount <= 0) {
        return res.status(400).json({ error: 'Please enter a valid deposit amount greater than $0.' });
    }

    const userId = verifiedUser ? verifiedUser.id : 'unverified_demo';
    return res.json({
        ok: true,
        message: `Deposit of $${amount.toFixed(2)} USD recorded for ${walletAddress || 'your account'}.`,
        userId,
        amountUsd: amount
    });
});

// POST /api/withdraw
app.post('/api/withdraw', (req, res) => {
    const { initData, walletAddress, blastBalance, referrals, gasFeeUsd } = req.body || {};
    const verifiedUser = verifyTelegramInitData(initData);

    const minBlast = 100000;
    const minRefs = 5;

    if (!walletAddress) {
        return res.status(400).json({ error: 'Wallet address is required.' });
    }
    if ((Number(blastBalance) || 0) < minBlast) {
        return res.status(400).json({ error: `Minimum ${minBlast.toLocaleString()} BLAST required.` });
    }
    if ((Number(referrals) || 0) < minRefs) {
        return res.status(400).json({ error: `Minimum ${minRefs} referrals required.` });
    }
    if (Number(gasFeeUsd) < 0.68) {
        return res.status(400).json({ error: 'A $0.68 gas fee confirmation is required.' });
    }

    const userId = verifiedUser ? verifiedUser.id : 'unverified_demo';
    users.set(userId, {
        walletAddress,
        blastBalance,
        referrals,
        gasFeeUsd: 0.68,
        requestedAt: new Date().toISOString()
    });

    return res.json({
        ok: true,
        message: 'Withdrawal request recorded for review.',
        userId,
        walletAddress
    });
});

// Export the Express app for Vercel Serverless Functions
module.exports = app;

if (require.main === module) {
    app.listen(PORT, () => {
        console.log(`TETRIBLAST server running on http://localhost:${PORT}`);
    });
}
