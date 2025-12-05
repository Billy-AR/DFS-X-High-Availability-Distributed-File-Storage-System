#!/bin/bash

# Test script for uploading a file to the master node

# Define variables
MASTER_URL="http://localhost:3000"  # Change this to your master node URL
FILENAME="billy.mp4"  # Change this to the file you want to upload
FILESIZE=$(stat -c%s "$FILENAME")

# Step 1: Initialize upload
echo "Initializing upload for $FILENAME..."
UPLOAD_INIT_RESPONSE=$(curl -s -X POST "$MASTER_URL/files/upload-init" -H "Content-Type: application/json" -d "{\"filename\": \"$FILENAME\", \"size\": $FILESIZE}")

# Extract fileId from response
FILE_ID=$(echo $UPLOAD_INIT_RESPONSE | jq -r '.fileId')

if [ "$FILE_ID" == "null" ]; then
    echo "Failed to initialize upload."
    exit 1
fi

echo "Upload initialized. File ID: $FILE_ID"

# Step 2: Upload chunks
CHUNK_SIZE=10485760  # 10 MB
TOTAL_CHUNKS=$(echo $UPLOAD_INIT_RESPONSE | jq -r '.totalChunks')

for ((i=0; i<TOTAL_CHUNKS; i++)); do
    echo "Uploading chunk $i..."
    CHUNK=$(dd if="$FILENAME" bs=$CHUNK_SIZE skip=$i count=1 2>/dev/null | base64)
    UPLOAD_CHUNK_RESPONSE=$(curl -s -X POST "$MASTER_URL/files/upload-chunk" -H "Content-Type: application/json" -d "{\"fileId\": $FILE_ID, \"chunkIndex\": $i, \"chunk\": \"$CHUNK\"}")

    if [[ $UPLOAD_CHUNK_RESPONSE != *"success"* ]]; then
        echo "Failed to upload chunk $i."
        exit 1
    fi
done

echo "All chunks uploaded successfully."