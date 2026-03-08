const express = require('express');
const cors = require('cors');
const { S3Client, ListObjectsV2Command, GetObjectCommand } = require('@aws-sdk/client-s3');
const { pipeline } = require('stream/promises');

const app = express();
const port = process.env.PORT || 4000;

app.use(cors());

// Configure MinIO S3 Client
const s3Client = new S3Client({
  endpoint: `http://${process.env.MINIO_ENDPOINT || 'localhost'}:${process.env.MINIO_PORT || 9000}`,
  region: 'us-east-1', // MinIO defaults to us-east-1
  credentials: {
    accessKeyId: process.env.MINIO_ACCESS_KEY || 'admin',
    secretAccessKey: process.env.MINIO_SECRET_KEY || 'password'
  },
  forcePathStyle: true, // Required for MinIO
});

const BUCKET_NAME = 'my-bucket';

// Endpoint 1: List files in bucket
app.get('/api/files', async (req, res) => {
  try {
    const command = new ListObjectsV2Command({
      Bucket: BUCKET_NAME,
    });
    const response = await s3Client.send(command);
    
    if (!response.Contents) {
      return res.json([]);
    }

    const files = response.Contents.map(file => ({
      fileName: file.Key,
      fileSize: file.Size,
      url: `/api/stream?key=${encodeURIComponent(file.Key)}`
    }));

    res.json(files);
  } catch (error) {
    console.error('Error listing objects:', error);
    res.status(500).json({ error: 'Failed to list files' });
  }
});

// Endpoint 2: Proxy stream from MinIO to client
app.get('/api/stream', async (req, res) => {
  const fileKey = req.query.key;
  if (!fileKey) {
    return res.status(400).json({ error: 'Missing key parameter' });
  }

  try {
    const command = new GetObjectCommand({
      Bucket: BUCKET_NAME,
      Key: fileKey,
    });
    const response = await s3Client.send(command);

    // Set headers based on S3 response
    if (response.ContentLength) {
      res.setHeader('Content-Length', response.ContentLength);
    }
    if (response.ContentType) {
      res.setHeader('Content-Type', response.ContentType);
    }

    // Pipe directly to the Express response
    await pipeline(response.Body, res);
  } catch (error) {
    if (error.code === 'ERR_STREAM_PREMATURE_CLOSE') {
      console.log(`Stream aborted for ${fileKey} by client`);
    } else {
      console.error(`Error streaming file ${fileKey}:`, error);
    }
    
    if (!res.headersSent) {
      if (error.name === 'NoSuchKey') {
        res.status(404).json({ error: 'File not found in bucket' });
      } else {
        res.status(500).json({ error: 'Failed to stream file' });
      }
    } else if (!res.writableEnded) {
      res.end();
    }
  }
});

app.listen(port, () => {
  console.log(`Backend server listening at http://localhost:${port}`);
});
