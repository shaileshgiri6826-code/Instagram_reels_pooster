const express = require('express');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Static files (public/index.html)
app.use(express.static(path.join(__dirname, 'public')));

// Health check endpoint (optional)
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok' });
});

// Fallback for root / SPA routes
app.get('*', (req, res) => {
  const indexPath = path.join(__dirname, 'public', 'index.html');
  res.sendFile(indexPath, (err) => {
    if (err) {
      res.status(404).send('index.html not found inside public folder.');
    }
  });
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
