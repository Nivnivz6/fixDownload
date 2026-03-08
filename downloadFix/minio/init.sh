#!/bin/sh

# Wait for MinIO to start
sleep 5
until mc alias set myminio http://minio:9000 admin password; do
  echo '...waiting for minio to be ready...'
  sleep 2
done

# Create bucket
mc mb myminio/my-bucket || true
mc anonymous set download myminio/my-bucket

# Create 1 dummy 20GB file (20480 * 1MB)
echo "Creating 10GB dummy file (this will take a while)..."
dd if=/dev/zero of=/tmp/huge_file.bin bs=1M count=10240

# Upload files to MinIO
echo "Uploading 10GB file..."
mc cp /tmp/huge_file.bin myminio/my-bucket/huge_file.bin

echo "Startup complete!"
