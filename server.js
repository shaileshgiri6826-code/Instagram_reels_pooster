{
  "name": "reel-uploader-server",
  "version": "1.0.0",
  "description": "Node.js upload server with 2-minute timeout and multer disk storage",
  "main": "server.js",
  "scripts": {
    "start": "node server.js"
  },
  "dependencies": {
    "cors": "^2.8.5",
    "express": "^4.21.0",
    "multer": "^1.4.5-lts.1"
  }
}
const express = require("express");
const cors = require("cors");
const multer = require("multer");
const fs = require("fs");
const path = require("path");

const app = express();

// 100-150 MB वीडियो फाइलों के लिए डिस्क स्टोरेज फोल्डर
const UPLOAD_DIR = path.join(__dirname, "uploads");
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

app.use(cors());
app.use(express.json({ limit: "200mb" }));
app.use(express.urlencoded({ extended: true, limit: "200mb" }));

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, UPLOAD_DIR);
  },
  filename: (req, file, cb) => {
    const safeName = `${Date.now()}-${file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
    cb(null, safeName);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: 300 * 1024 * 1024, // 300 MB तक की अनुमति
  },
});

// सर्वर हेल्थ चेक
app.get("/health", (req, res) => {
  res.json({
    ok: true,
    timeoutMs: 120000,
    uploadDir: UPLOAD_DIR,
  });
});

// ID 1 से 9 के लिए वीडियो अपलोड रूट
app.post("/api/upload/:id", upload.single("video"), async (req, res) => {
  const slotId = Number(req.params.id);

  if (!Number.isInteger(slotId) || slotId < 1 || slotId > 9) {
    if (req.file && req.file.path) {
      fs.unlink(req.file.path, () => {});
    }
    return res.status(400).json({
      ok: false,
      error: "ID 1 se 9 ke beech honi chahiye",
    });
  }

  if (!req.file) {
    return res.status(400).json({
      ok: false,
      error: "Video file nahi mili (field name: video)",
    });
  }

  // यहाँ अपना Meta/Instagram container creation और waitForContainerReady लॉजिक जोड़ें
  return res.status(200).json({
    ok: true,
    message: "Video upload ho gaya",
    slotId,
    fileName: req.file.filename,
    filePath: req.file.path,
    sizeMB: Number((req.file.size / (1024 * 1024)).toFixed(2)),
  });
});

// Multer और सामान्य एरर हैंडलर
app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    return res.status(400).json({
      ok: false,
      error: `Upload error: ${err.message}`,
    });
  }
  console.error("Unhandled server error:", err);
  return res.status(500).json({
    ok: false,
    error: "Internal server error",
  });
});

const PORT = process.env.PORT || 3000;
const server = app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});

// 2 मिनट (120,000 ms) टाइमआउट सेटिंग्स
server.timeout = 120000;
server.requestTimeout = 120000;
server.headersTimeout = 125000;
server.keepAliveTimeout = 125000;
