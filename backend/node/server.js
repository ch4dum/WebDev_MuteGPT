const path = require('path');
const dotenv = require('dotenv');
const express = require('express');
const cors = require('cors');
const { registerGatewayRoutes } = require('./reading-gateway');

dotenv.config({ path: path.join(__dirname, '../python/.env') });
dotenv.config({ path: path.join(__dirname, '.env'), override: true });

const app = express();

app.use(cors());
app.use(express.json());

// Serve static files (HTML, CSS, JS, images)
const frontendPath = path.join(__dirname, '../../frontend');
app.use(express.static(frontendPath, { extensions: ["html"] }));

// Explicitly serve index.html for the root route
app.get('/', (req, res) => {
    res.sendFile(path.join(frontendPath, 'index.html'));
});

const publicConfig = {
    clientId: process.env.GOOGLE_CLIENT_ID,
    supabaseUrl: process.env.SUPABASE_URL,
    supabaseKey: process.env.SUPABASE_ANON_KEY
};

const proxyErrorLabels = {
    '/api/v1/horoscope': 'Python API proxy error:',
    '/api/v1/numerology': 'Python numerology API proxy error:',
    '/api/v1/lucky-color': 'Python lucky color API proxy error:',
    '/api/v1/thai-astrology': 'Python thai astrology API proxy error:',
    '/api/v1/tarot-reading': 'Python tarot reading API proxy error:'
};

registerGatewayRoutes(app, {
    pythonApiUrl: process.env.PYTHON_API_URL || 'http://localhost:8000',
    getPublicConfig: () => publicConfig,
    getProxyErrorLabel: (pathname) => proxyErrorLabels[pathname]
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`Server is running on http://localhost:${PORT}`);
    console.log(`Supabase & Google Config is ready for Frontend.`);
});
