const express = require("express");
const cors = require("cors");
const multer = require("multer");
const fs = require("fs");
const path = require("path");

const app = express();

const UPLOAD_DIR = path.join(__dirname, "uploads");
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

app.use(cors());
app.use(express.json({ limit: "200mb" }));
app.use(express.urlencoded({ extended: true, limit: "200mb" }));

// 100-150 MB वीडियो के लिए डिस्क स्टोरेज
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  filename: (req, file, cb) => {
    const safeName = `${Date.now()}-${file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
    cb(null, safeName);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 300 * 1024 * 1024 },
});

app.get("/health", (req, res) => {
  res.json({ ok: true, timeoutMs: 120000 });
});

// अपना पुराना waitForContainerReady / Meta Reel पोस्टिंग लॉजिक यहाँ जोड़ें
async function processSlotVideo(slotId, filePath) {
  return { uploaded: true, slotId, filePath };
}

app.post("/api/upload/:id", upload.single("video"), async (req, res) => {
  const slotId = Number(req.params.id);

  if (!Number.isInteger(slotId) || slotId < 1 || slotId > 9) {
    if (req.file?.path) fs.unlink(req.file.path, () => {});
    return res.status(400).json({ ok: false, error: "ID 1 se 9 ke beech honi chahiye" });
  }

  if (!req.file) {
    return res.status(400).json({ ok: false, error: "Video file nahi mili" });
  }

  try {
    const result = await processSlotVideo(slotId, req.file.path);
    return res.status(200).json({
      ok: true,
      slotId,
      fileName: req.file.filename,
      sizeMB: Number((req.file.size / (1024 * 1024)).toFixed(2)),
      result,
    });
  } catch (err) {
    console.error(`Slot ${slotId} error:`, err);
    return res.status(500).json({ ok: false, error: "Processing failed" });
  }
});

app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    return res.status(400).json({ ok: false, error: err.message });
  }
  console.error("Unhandled error:", err);
  return res.status(500).json({ ok: false, error: "Internal server error" });
});

const PORT = process.env.PORT || 3000;
const server = app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});

// 2 मिनट (120,000 ms) का टाइमआउट
server.timeout = 120000;
server.requestTimeout = 120000;
server.headersTimeout = 125000;
server.keepAliveTimeout = 125000;
