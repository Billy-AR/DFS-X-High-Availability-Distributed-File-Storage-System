#!/bin/bash

# Test script for downloading a file from the distributed file storage system

# Configuration
MASTER_URL="http://localhost:3000"  # Change this to the actual master node URL
FILE_ID=1  # Change this to the actual file ID you want to download

# Function to download a file
download_file() {
    echo "Requesting download for file ID: $FILE_ID"
    response=$(curl -s -o downloaded_file.mp4 -w "%{http_code}" "$MASTER_URL/files/$FILE_ID/download")

    if [ "$response" -eq 200 ]; then
        echo "File downloaded successfully: downloaded_file.mp4"
    else
        echo "Failed to download file. HTTP status code: $response"
    fi
}

# Execute the download function
download_file