const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;

// वीडियो प्रोसेसिंग टाइम लिमिट (env से override भी कर सकते हैं)
const MAX_STATUS_ATTEMPTS = Number(process.env.IG_POLL_MAX_ATTEMPTS || 120); // 120 attempts
const POLL_INTERVAL_MS = Number(process.env.IG_POLL_INTERVAL_MS || 5000);     // 5 sec => ~10 min total

const uploadDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadDir),
  filename: (_req, file, cb) => {
    const safeName = `${Date.now()}-${file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    cb(null, safeName);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 200 * 1024 * 1024 } // 200 MB
});

app.use(express.json());
app.use(express.static(__dirname));
app.use('/uploads', express.static(uploadDir));

async function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForContainerReady(
  apiVersion,
  containerId,
  accessToken,
  maxAttempts = MAX_STATUS_ATTEMPTS,
  intervalMs = POLL_INTERVAL_MS
) {
  for (let i = 0; i < maxAttempts; i++) {
    const statusUrl = `https://graph.facebook.com/${apiVersion}/${encodeURIComponent(containerId)}?fields=status_code&access_token=${encodeURIComponent(accessToken)}`;
    const res = await fetch(statusUrl);
    const data = await res.json();

    if (!res.ok || data.error) {
      throw new Error(data.error?.message || 'Failed to check media container status');
    }

    if (data.status_code === 'FINISHED') return;
    if (data.status_code === 'ERROR') {
      throw new Error('Instagram media processing failed');
    }

    await sleep(intervalMs);
  }
  throw new Error(`Media processing timed out after ${(maxAttempts * intervalMs) / 1000}s`);
}

app.post('/api/upload', upload.single('file'), async (req, res) => {
  const uploadedFile = req.file;
  req.setTimeout(15 * 60 * 1000); // 15 min
  res.setTimeout(15 * 60 * 1000); // 15 min

  try {
    const {
      userId,
      token,
      caption = '',
      shareToFeed = 'true',
      apiVersion = 'v20.0',
      mediaType = 'REELS'
    } = req.body;

    if (!uploadedFile) {
      return res.status(400).json({ error: 'No media file received' });
    }
    if (!userId || !token) {
      return res.status(400).json({ error: 'Instagram User ID and Access Token are required' });
    }

    const baseUrl = process.env.PUBLIC_BASE_URL || `${req.protocol}://${req.get('host')}`;
    const publicMediaUrl = `${baseUrl}/uploads/${encodeURIComponent(uploadedFile.filename)}`;

    const createUrl = `https://graph.facebook.com/${apiVersion}/${encodeURIComponent(userId)}/media`;
    const params = new URLSearchParams();
    params.set('access_token', token);
    if (caption) params.set('caption', caption);

    if (mediaType === 'PHOTO') {
      params.set('image_url', publicMediaUrl);
    } else {
      params.set('media_type', 'REELS');
      params.set('video_url', publicMediaUrl);
      params.set('share_to_feed', String(shareToFeed) === 'true' ? 'true' : 'false');
    }

    const createRes = await fetch(createUrl, {
      method: 'POST',
      body: params
    });
    const createData = await createRes.json();

    if (!createRes.ok || createData.error || !createData.id) {
      return res.status(400).json({
        error: createData.error?.message || 'Failed to create IG media container',
        publicMediaUrl
      });
    }

    if (mediaType !== 'PHOTO') {
      await waitForContainerReady(apiVersion, createData.id, token);
    }

    const publishUrl = `https://graph.facebook.com/${apiVersion}/${encodeURIComponent(userId)}/media_publish`;
    const publishParams = new URLSearchParams();
    publishParams.set('creation_id', createData.id);
    publishParams.set('access_token', token);

    const publishRes = await fetch(publishUrl, {
      method: 'POST',
      body: publishParams
    });
    const publishData = await publishRes.json();

    if (!publishRes.ok || publishData.error || !publishData.id) {
      return res.status(400).json({
        error: publishData.error?.message || 'Failed to publish IG media'
      });
    }

    return res.json({
      id: publishData.id,
      containerId: createData.id,
      uploadedFile: uploadedFile.filename
    });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Server relay error' });
  } finally {
    if (uploadedFile && fs.existsSync(uploadedFile.path)) {
      fs.unlink(uploadedFile.path, () => {});
    }
  }
});

const server = app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});

server.requestTimeout = 15 * 60 * 1000;
server.headersTimeout = 16 * 60 * 1000;
